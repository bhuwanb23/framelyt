import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  aiEditOutputSchema,
  applyVisualOperations,
  buildSelectionContext,
  CanvasOperationError,
  defaultRendererForCanvasType,
  generatedDiagramOutputSchema,
  summarizeDocumentForAi,
  validateDiagram,
  type AiEditPreviewDto,
  type AiEditPreviewRequestInput,
  type AiRefreshPreviewRequestInput,
  type CanvasDto,
  type GenerateDiagramPreviewDto,
  type GenerateDiagramRequestInput,
  type VisualOperationBatch,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { CanvasService } from "./canvas.service.js";
import {
  assembleGeneratedDiagram,
  currentCanvasDocument,
  loadCanvasRow,
  loadProjectWrite,
} from "./canvas-ai-mapper.js";
import { assertValidDocument, writeAudit } from "./canvas-mapper.js";

/**
 * 3.6.8–3.6.10 + 3.6.12: canvas AI over the shared gateway.
 *
 * Safety model (blueprint §12–§14, document-studio precedent):
 * generation returns keyed nodes/edges that the server assembles and
 * validates; edits return VisualOperationBatches previewed against a
 * `baseRevision` (409 when stale) and applied only on confirm through
 * the normal revision path. Previews persist nothing. Selection mode
 * (3.6.10) confines the applier to selection ∪ neighbors.
 * Refresh (3.6.12) scopes an edit to stale linked elements with the
 * entity's change record as context.
 */

const GENERATE_MARKER = "CANVAS_GENERATE_JSON_REQUEST";
const EDIT_MARKER = "CANVAS_EDIT_JSON_REQUEST";
const REFRESH_MARKER = "CANVAS_REFRESH_JSON_REQUEST";

const SYSTEM_CONTRACT = [
  "You work on structured canvas diagrams as JSON.",
  "Return ONLY the requested JSON shape.",
  "Generate editable structure (nodes and connections), never an image or prose description of a diagram.",
  "Never invent metrics, customer quotations, or approval dates.",
  "When information is missing, put it in assumptions instead of guessing.",
  "For edits, use only element and connection ids present in the supplied summary, plus new ids you invent for ADD operations.",
].join(" ");

/**
 * Explicit output shape for generation (Ollama validation Phase 3): the
 * contract alone left real models to invent a scene-graph shape (positions,
 * styles, `connections`) that the strict schema rejects. The fake provider
 * knew the shape by marker; real models need it spelled out. Proven against
 * mimo-v2.6:9b (schema-exact reply) before landing here.
 */
export const GENERATE_SHAPE = [
  "Required JSON shape (exact field names, no extra fields):",
  '{"canvasType":"USER_FLOW","nodes":[{"key":"short_id","label":"Node label","nodeKind":"PROCESS"}],"edges":[{"fromKey":"short_id","toKey":"other_id","label":"optional"}],"assumptions":["..."],"sourceReferences":[]}',
  "canvasType must be one of: FREEFORM, FLOWCHART, USER_FLOW, MIND_MAP, USER_JOURNEY, ARCHITECTURE, DEPENDENCY_GRAPH, OPPORTUNITY_TREE, PROCESS_MAP, CUSTOM (pick the closest).",
  "nodeKind must be one of: START, END, PROCESS, DECISION, SUBPROCESS, DOCUMENT, DATABASE, TERMINAL, INPUT_OUTPUT, CUSTOM.",
  "Every edge fromKey/toKey must equal a node key. Keep labels short. 3-8 nodes. No positions, sizes, or styling fields.",
].join("\n");

/**
 * Explicit output shape for edit/refresh operations (Ollama validation
 * Phase 3): aiEditOutputSchema is a strict discriminated union the fake
 * provider knew by marker. Real models need the exact op shapes spelled
 * out (probe: schema-invalid on first pass without this block).
 */
const EDIT_SHAPE = [
  "Required JSON shape (exact field names, no extra fields):",
  '{"operations":[{"kind":"UPDATE_ELEMENT","elementId":"<id from summary>","patch":{"content":{"label":"New label"}}}],"summary":"one sentence describing the edit","assumptions":[]}',
  "Other operation kinds you may use:",
  '{"kind":"ADD_ELEMENT","element":{"id":"new_step","type":"node","position":{"x":300,"y":200},"content":{"label":"New step","nodeKind":"PROCESS"}}}',
  '{"kind":"CONNECT","connection":{"id":"conn_new","fromElementId":"<existing id>","toElementId":"new_step"}}',
  '{"kind":"REMOVE_ELEMENT","elementId":"<id from summary>"}',
  '{"kind":"LINK_ENTITY","elementId":"<id>","productEntityId":"<entity id>","entityType":"REQUIREMENT","linkMode":"LIVE","referencedVersion":3,"lastSyncedVersion":3}',
  "Rules: copy element and connection ids verbatim from the Canvas summary (the id after 'Element'). " +
    'To rename a node use UPDATE_ELEMENT with patch {"content":{"label":"..."}} — never a top-level "label" field. ' +
    'patch must be a non-empty object. ADD_ELEMENT needs element.id (new short snake_case), type "node", ' +
    "position {x,y} numbers, content {label, nodeKind}. nodeKind must be one of: START, END, PROCESS, DECISION, " +
    "SUBPROCESS, DOCUMENT, DATABASE, TERMINAL, INPUT_OUTPUT, CUSTOM. 1-4 operations. No other fields anywhere.",
].join("\n");

/** Error code for transport-level structured failures (invalid JSON etc.). */
function providerErrorCode(error: unknown): string {
  if (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return "AI_PROVIDER_ERROR";
}

@Injectable()
export class CanvasAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(CanvasService) private readonly canvases: CanvasService,
  ) {}

  private async audit(
    userId: string,
    canvasId: string,
    workspaceId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await writeAudit(userId, action, canvasId, workspaceId, metadata);
    } catch {
      // Audit is best-effort; the preview/apply result is the record.
    }
  }

  private invalidOutput(what: string): BadRequestException {
    return new BadRequestException(`AI ${what} returned an invalid structure. Nothing was saved.`);
  }

  // --- 3.6.8 generation ------------------------------------------------------

  async generatePreview(
    userId: string,
    projectId: string,
    input: GenerateDiagramRequestInput,
  ): Promise<GenerateDiagramPreviewDto> {
    const { workspaceId } = await loadProjectWrite(this.authz, userId, projectId);
    const context = await this.context.buildContext(userId, projectId, {
      prompt: input.prompt,
      tokenBudget: 4000,
    });

    const messages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: [
          context.userPrompt,
          `Requested diagram type: ${input.canvasType ?? "infer from the request"}.`,
          GENERATE_SHAPE,
          GENERATE_MARKER,
        ].join("\n"),
      },
    ];
    const result = await this.ai.generateStructured({
      provider: input.provider,
      model: input.model,
      // Cap tokens: an uncapped local model occasionally rambles past the
      // provider timeout (observed in Ollama E2E); diagram JSON is small.
      maxTokens: 4000,
      messages,
    });

    let parsed = generatedDiagramOutputSchema.safeParse(result.data);
    if (!parsed.success) {
      // Ollama validation Phase 3: one bounded repair retry (see document
      // generation service) — local models deviate stochastically.
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")
        .slice(0, 800);
      console.warn(`[canvas-gen] schema mismatch, repairing once: ${issues}`);
      const repaired = await this.ai.generateStructured({
        provider: input.provider,
        model: input.model,
        maxTokens: 4000,
        messages: [
          ...messages,
          {
            role: "user" as const,
            content: `Your previous JSON failed validation (${issues}). Return corrected JSON only, exactly the required shape, no prose.`,
          },
        ],
      });
      parsed = generatedDiagramOutputSchema.safeParse(repaired.data);
    }
    if (!parsed.success) throw this.invalidOutput("generation");
    const output = parsed.data;
    const canvasType = input.canvasType ?? output.canvasType ?? "USER_FLOW";
    const document = assembleGeneratedDiagram(output, canvasType);
    assertValidDocument(document);

    const sourceReferences = [...output.sourceReferences];
    const seen = new Set(sourceReferences);
    for (const source of context.sources) {
      if (source.title && !seen.has(source.title)) {
        sourceReferences.push(source.title);
        seen.add(source.title);
      }
    }

    await this.audit(userId, projectId, workspaceId, "canvas.ai_generate_preview", {
      canvasType,
      nodeCount: output.nodes.length,
      edgeCount: output.edges.length,
      sourceCount: context.sources.length,
    });

    return {
      title: input.title ?? output.nodes[0]?.label ?? "Generated diagram",
      canvasType,
      rendererType: defaultRendererForCanvasType(canvasType),
      document,
      assumptions: output.assumptions,
      sourceReferences,
      warnings: validateDiagram(document, canvasType),
    };
  }

  // --- 3.6.9/3.6.10 editing --------------------------------------------------

  async editPreview(
    userId: string,
    canvasId: string,
    input: AiEditPreviewRequestInput,
  ): Promise<AiEditPreviewDto> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    if (input.baseRevision !== artifact.currentVersion) {
      throw new ConflictException("Canvas changed since you loaded it. Reload and try again.");
    }
    const document = await currentCanvasDocument(artifact);

    let scope: ReturnType<typeof buildSelectionContext> | undefined;
    if (
      input.selection &&
      (input.selection.elementIds.length > 0 || input.selection.connectionIds.length > 0)
    ) {
      const elementIds = new Set(document.elements.map((el) => el.id));
      const connectionIds = new Set(document.connections.map((c) => c.id));
      const unknownEl = input.selection.elementIds.find((id) => !elementIds.has(id));
      const unknownConn = input.selection.connectionIds.find((id) => !connectionIds.has(id));
      if (unknownEl || unknownConn) {
        throw new BadRequestException(
          `Selection references unknown ${unknownEl ? "element" : "connection"} "${unknownEl ?? unknownConn}".`,
        );
      }
      scope = buildSelectionContext(document, input.selection);
    }

    const context = await this.context.buildContext(userId, artifact.projectId, {
      prompt: input.prompt,
      tokenBudget: 3000,
    });
    const summary = summarizeDocumentForAi(document, scope);
    const scopeLine = scope
      ? `Operate only on these elements (selection and their direct neighbors): ${[...scope.allowedTargetIds].join(", ")}.`
      : "Operate on the elements listed below.";

    const baseMessages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: [
          context.userPrompt,
          `Canvas summary:\n${summary}`,
          `Edit request: ${input.prompt}`,
          scopeLine,
          EDIT_SHAPE,
          EDIT_MARKER,
        ].join("\n"),
      },
    ];
    // Bounded repair rounds (Ollama validation Phase 3): transport
    // failures, schema failures, and applier rejections all feed back.
    let parsed: ReturnType<typeof aiEditOutputSchema.safeParse> | null = null;
    let previewDocument: ReturnType<typeof applyVisualOperations> | undefined;
    let feedback: string[] = [];
    let lastApplyError: string | null = null;
    for (let attempt = 0; attempt < 3 && !previewDocument; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[canvas-edit] invalid proposal, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let result: Awaited<ReturnType<typeof this.ai.generateStructured>>;
      try {
        result = await this.ai.generateStructured({
          provider: input.provider,
          model: input.model,
          maxTokens: 6000,
          messages:
            feedback.length > 0
              ? [
                  ...baseMessages,
                  {
                    role: "user" as const,
                    content: `Your previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only, exactly the required shape.`,
                  },
                ]
              : baseMessages,
        });
      } catch (error) {
        if (attempt >= 2) throw this.invalidOutput("editing");
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      parsed = aiEditOutputSchema.safeParse(result.data);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
        continue;
      }
      const batch: VisualOperationBatch = {
        baseRevision: artifact.currentVersion,
        operations: parsed.data.operations,
      };
      try {
        previewDocument = applyVisualOperations(document, batch, {
          allowedTargetIds: scope?.allowedTargetIds ?? null,
        });
        lastApplyError = null;
      } catch (error) {
        if (error instanceof CanvasOperationError) {
          lastApplyError = error.message;
          feedback = [
            `The operations were rejected when applied: ${error.message} Use only ids from the summary and the exact operation shapes.`,
          ];
          parsed = null;
          continue;
        }
        throw error;
      }
    }
    if (!parsed?.success || !previewDocument) {
      if (lastApplyError) {
        throw new BadRequestException(`AI edit rejected: ${lastApplyError} Nothing was saved.`);
      }
      throw this.invalidOutput("editing");
    }
    const output = parsed.data;

    await this.audit(userId, canvasId, workspaceId, "canvas.ai_edit_preview", {
      baseRevision: artifact.currentVersion,
      operationCount: output.operations.length,
      selectionScoped: Boolean(scope),
    });

    return {
      operations: output.operations,
      summary: output.summary,
      assumptions: output.assumptions,
      previewDocument,
      baseRevision: artifact.currentVersion,
    };
  }

  async applyEdit(
    userId: string,
    canvasId: string,
    batch: VisualOperationBatch,
  ): Promise<CanvasDto> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    if (batch.baseRevision !== artifact.currentVersion) {
      throw new ConflictException("Canvas changed since you loaded it. Reload and try again.");
    }
    const document = await currentCanvasDocument(artifact);
    let next;
    try {
      next = applyVisualOperations(document, batch);
    } catch (error) {
      if (error instanceof CanvasOperationError) {
        throw new BadRequestException(`AI edit rejected: ${error.message} Nothing was saved.`);
      }
      throw error;
    }
    assertValidDocument(next);
    const dto = await this.canvases.saveRevision(userId, canvasId, {
      expectedRevision: batch.baseRevision,
      document: next,
      label: "AI edit",
    });
    await this.audit(userId, canvasId, workspaceId, "canvas.ai_edit_applied", {
      baseRevision: batch.baseRevision,
      newRevision: dto.currentRevision,
      operationKinds: batch.operations.map((op) => op.kind),
    });
    return dto;
  }

  // --- 3.6.12 living-canvas refresh -------------------------------------------

  async refreshPreview(
    userId: string,
    canvasId: string,
    input: AiRefreshPreviewRequestInput,
  ): Promise<AiEditPreviewDto> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    if (input.baseRevision !== artifact.currentVersion) {
      throw new ConflictException("Canvas changed since you loaded it. Reload and try again.");
    }
    const document = await currentCanvasDocument(artifact);
    const byId = new Map(document.elements.map((el) => [el.id, el] as const));

    const blocks: string[] = [];
    const entityByElement = new Map<
      string,
      { entityId: string; entityType: string; version: number }
    >();
    for (const elementId of input.elementIds) {
      const el = byId.get(elementId);
      if (!el) throw new BadRequestException(`Unknown element "${elementId}".`);
      if (!el.productEntityId) {
        throw new BadRequestException(
          `Element "${elementId}" is not linked to a Product Brain entity.`,
        );
      }
      const entity = await prisma.productEntity.findUnique({ where: { id: el.productEntityId } });
      if (!entity || entity.projectId !== artifact.projectId) {
        throw new BadRequestException(`Element "${elementId}" links to a missing entity.`);
      }
      entityByElement.set(elementId, {
        entityId: entity.id,
        entityType: entity.type,
        version: entity.version,
      });
      const change = await prisma.changeRecord.findFirst({
        where: { subject: "ENTITY", subjectId: entity.id },
        orderBy: { createdAt: "desc" },
      });
      let fields = "[]";
      try {
        fields = change?.fieldsJson ?? "[]";
      } catch {
        fields = "[]";
      }
      blocks.push(
        [
          `Refresh element: ${el.id}`,
          `Linked entity: ${entity.id} "${entity.title}" current version: ${entity.version} (linked version: ${el.lastSyncedVersion ?? el.referencedVersion ?? "unknown"})`,
          `Entity type: ${entity.type}`,
          `Entity status: ${entity.status}`,
          `Latest change (version ${change?.versionFrom ?? "?"} -> ${change?.versionTo ?? "?"}): ${fields}`,
        ].join("\n"),
      );
    }

    const scope = buildSelectionContext(document, {
      elementIds: input.elementIds,
      connectionIds: [],
    });
    const context = await this.context.buildContext(userId, artifact.projectId, {
      prompt: "Refresh stale linked elements after Product Brain changes.",
      tokenBudget: 3000,
    });
    const baseMessages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: [
          context.userPrompt,
          `Stale linked elements:\n${blocks.join("\n\n")}`,
          `Canvas summary:\n${summarizeDocumentForAi(document, scope)}`,
          'Update each stale element to reflect the latest linked entity state (for node text use UPDATE_ELEMENT with patch {"content":{"label":"..."}}), and include a LINK_ENTITY operation stamping lastSyncedVersion/referencedVersion to the entity\'s current version with entityType equal to the entity type shown.',
          EDIT_SHAPE,
          REFRESH_MARKER,
        ].join("\n"),
      },
    ];
    // Bounded repair rounds (Ollama validation Phase 3), mirroring edit.
    let parsed: ReturnType<typeof aiEditOutputSchema.safeParse> | null = null;
    let previewDocument: ReturnType<typeof applyVisualOperations> | undefined;
    let feedback: string[] = [];
    let lastApplyError: string | null = null;
    for (let attempt = 0; attempt < 3 && !previewDocument; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[canvas-refresh] invalid proposal, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let result: Awaited<ReturnType<typeof this.ai.generateStructured>>;
      try {
        result = await this.ai.generateStructured({
          provider: input.provider,
          model: input.model,
          maxTokens: 6000,
          messages:
            feedback.length > 0
              ? [
                  ...baseMessages,
                  {
                    role: "user" as const,
                    content: `Your previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only, exactly the required shape.`,
                  },
                ]
              : baseMessages,
        });
      } catch (error) {
        if (attempt >= 2) throw this.invalidOutput("refresh");
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      parsed = aiEditOutputSchema.safeParse(result.data);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
        continue;
      }
      const batch: VisualOperationBatch = {
        baseRevision: artifact.currentVersion,
        operations: parsed.data.operations,
      };
      try {
        previewDocument = applyVisualOperations(document, batch, {
          allowedTargetIds: scope.allowedTargetIds,
        });
        lastApplyError = null;
      } catch (error) {
        if (error instanceof CanvasOperationError) {
          lastApplyError = error.message;
          feedback = [
            `The operations were rejected when applied: ${error.message} Use only ids from the summary and the exact operation shapes.`,
          ];
          parsed = null;
          continue;
        }
        throw error;
      }
      // A refresh that omits the LINK_ENTITY version stamp leaves the
      // element stale forever; treat it as invalid and repair (observed
      // stochastic omission on the local model in Ollama E2E).
      const currentParsed = parsed;
      if (previewDocument && currentParsed?.success) {
        const missing = [...entityByElement.entries()].find(([elementId, expected]) => {
          return !currentParsed.data.operations.some(
            (op) =>
              op.kind === "LINK_ENTITY" &&
              op.elementId === elementId &&
              op.productEntityId === expected.entityId &&
              (op.lastSyncedVersion === expected.version ||
                op.referencedVersion === expected.version),
          );
        });
        if (missing) {
          const [elementId, expected] = missing;
          feedback = [
            `Missing LINK_ENTITY stamp for element "${elementId}". Include exactly: {"kind":"LINK_ENTITY","elementId":"${elementId}","productEntityId":"${expected.entityId}","entityType":"${expected.entityType}","linkMode":"LIVE","referencedVersion":${expected.version},"lastSyncedVersion":${expected.version}}.`,
          ];
          previewDocument = undefined;
          parsed = null;
          continue;
        }
      }
    }
    if (!parsed?.success || !previewDocument) {
      if (lastApplyError) {
        throw new BadRequestException(`AI refresh rejected: ${lastApplyError} Nothing was saved.`);
      }
      throw this.invalidOutput("refresh");
    }
    const output = parsed.data;

    await this.audit(userId, canvasId, workspaceId, "canvas.ai_refresh_preview", {
      baseRevision: artifact.currentVersion,
      elementIds: input.elementIds,
      operationCount: output.operations.length,
    });

    return {
      operations: output.operations,
      summary: output.summary,
      assumptions: output.assumptions,
      previewDocument,
      baseRevision: artifact.currentVersion,
    };
  }
}
