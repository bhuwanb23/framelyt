import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@onesource/database";
import {
  elementLabel,
  generatedDiagramOutputSchema,
  generatedOutputToProseMirrorDocString,
  getCanvasConversion,
  parseProseMirrorDoc,
  validateBlockIds,
  type ConvertCanvasApplyRequestInput,
  type ConvertCanvasPreviewDto,
  type ConvertCanvasPreviewRequestInput,
  type DocumentDto,
  type FromArtifactPreviewDto,
  type FromArtifactPreviewRequestInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { GENERATE_SHAPE } from "./canvas-ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { DocumentsService } from "../documents/documents.service.js";
import {
  assembleGeneratedDiagram,
  currentCanvasDocument,
  loadCanvasRow,
  loadProjectWrite,
  parseStoredJson,
} from "./canvas-ai-mapper.js";
import { assertValidDocument, writeAudit } from "./canvas-mapper.js";
import { validateDiagram } from "@onesource/shared";

/**
 * 3.6.13/3.6.14 conversions. Canvas → document drafts reuse the
 * document-generation assembly (model returns sections; server
 * builds validated ProseMirror) and persist only on confirm through
 * DocumentsService, with provenance (source canvas artifact + source
 * element ids) stamped on the new Document row. Document → canvas
 * mirrors 3.6.8 generation with per-edge provenance so explicitly
 * recorded, inferred, and missing relationships stay distinguishable.
 */

const CONVERT_MARKER = "CANVAS_CONVERT_JSON_REQUEST";
const FROM_ARTIFACT_MARKER = "CANVAS_FROM_ARTIFACT_JSON_REQUEST";
const MAX_CONTENT_CHARS = 256_000;
const MAX_SOURCE_CHARS = 12_000;

const convertOutputSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(1).max(500),
        level: z.number().int().min(1).max(6).optional(),
        paragraphs: z.array(z.string().trim().min(1).max(10000)).min(1).max(50),
      }),
    )
    .min(1)
    .max(50),
  assumptions: z.array(z.string().trim().max(1000)).max(50).default([]),
});

/**
 * Explicit output shape for canvas->document conversion (Ollama validation
 * Phase 3): sections items are objects {heading, level, paragraphs[]};
 * models left to guess emit bare strings that the schema rejects.
 */
const CONVERT_SHAPE = [
  "Required JSON shape (exact field names, no extra fields):",
  '{"title":"short document title","sections":[{"heading":"Section heading","level":2,"paragraphs":["paragraph text","another paragraph"]}],"assumptions":["..."]}',
  "Rules: sections items are OBJECTS with heading and a paragraphs array of plain strings — never bare strings in sections. " +
    "1-6 sections, 1-3 short paragraphs each, grounded only in the source elements. No other fields anywhere.",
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

const SYSTEM_CONTRACT = [
  "You convert between product canvases and documents as JSON.",
  "Return ONLY the requested JSON shape.",
  "Never invent metrics, customer quotations, or approval dates.",
  "When information is missing, put it in assumptions instead of guessing.",
  "Ground every statement in the supplied source material.",
].join(" ");

@Injectable()
export class CanvasConversionService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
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
      // Audit is best-effort; the created artifact is the record.
    }
  }

  // --- 3.6.13 canvas → document -----------------------------------------------

  async convertPreview(
    userId: string,
    canvasId: string,
    input: ConvertCanvasPreviewRequestInput,
  ): Promise<ConvertCanvasPreviewDto> {
    const { canvas, artifact, workspaceId } = await loadCanvasRow(
      this.authz,
      userId,
      canvasId,
      true,
    );
    const definition = getCanvasConversion(input.conversionKind);
    if (!definition) {
      throw new BadRequestException(`Unknown conversion "${input.conversionKind}".`);
    }
    const document = await currentCanvasDocument(artifact);
    if (
      definition.sourceCanvasTypes.length > 0 &&
      !definition.sourceCanvasTypes.includes(canvas.canvasType as never)
    ) {
      throw new BadRequestException(
        `"${definition.title}" cannot be created from a ${canvas.canvasType} canvas.`,
      );
    }

    let sourceElements = document.elements;
    if (input.elementIds && input.elementIds.length > 0) {
      const byId = new Map(document.elements.map((el) => [el.id, el] as const));
      const unknown = input.elementIds.find((id) => !byId.has(id));
      if (unknown) throw new BadRequestException(`Unknown element "${unknown}".`);
      sourceElements = input.elementIds.map((id) => byId.get(id)!).filter(Boolean);
    }
    const sourceText = sourceElements
      .map((el) => `- [${el.type}] ${elementLabel(el)}`)
      .join("\n")
      .slice(0, MAX_SOURCE_CHARS);

    const context = await this.context.buildContext(userId, artifact.projectId, {
      prompt: `Convert canvas "${artifact.title}" (${canvas.canvasType}) into ${definition.title}.`,
      tokenBudget: 3000,
    });
    const baseMessages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: [
          context.userPrompt,
          `Conversion: ${definition.title}. ${definition.guidance}`,
          `Source elements:\n${sourceText}`,
          CONVERT_SHAPE,
          CONVERT_MARKER,
        ].join("\n"),
      },
    ];
    // Bounded repair rounds (Ollama validation Phase 3).
    let parsed: ReturnType<typeof convertOutputSchema.safeParse> | null = null;
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3 && !parsed?.success; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[canvas-convert] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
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
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      parsed = convertOutputSchema.safeParse(result.data);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
      }
    }
    if (!parsed?.success) {
      throw new BadRequestException("AI conversion returned an invalid draft. Nothing was saved.");
    }
    const output = parsed.data;
    const content = generatedOutputToProseMirrorDocString(
      output.sections.map((s) => ({
        heading: s.heading,
        level: s.level ?? 2,
        paragraphs: s.paragraphs,
      })),
      randomUUID,
    );
    if (content.length > MAX_CONTENT_CHARS) {
      throw new BadRequestException("Converted document exceeds the maximum content size.");
    }
    const pmDoc = parseProseMirrorDoc(content);
    if (!pmDoc || validateBlockIds(pmDoc).length > 0) {
      throw new BadRequestException("Converted document failed structural validation.");
    }

    await this.audit(userId, canvasId, workspaceId, "canvas.convert_preview", {
      conversionKind: input.conversionKind,
      sourceElementCount: sourceElements.length,
    });

    return {
      title: input.title ?? output.title ?? definition.title,
      conversionKind: input.conversionKind,
      documentType: definition.documentType,
      content,
      sourceElementIds: sourceElements.map((el) => el.id),
      assumptions: output.assumptions,
    };
  }

  async convertApply(
    userId: string,
    canvasId: string,
    input: ConvertCanvasApplyRequestInput,
  ): Promise<DocumentDto> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const document = await currentCanvasDocument(artifact);
    const known = new Set(document.elements.map((el) => el.id));
    const unknown = input.sourceElementIds.find((id) => !known.has(id));
    if (unknown) throw new BadRequestException(`Unknown source element "${unknown}".`);

    const created = await this.documents.createDocument(userId, artifact.projectId, {
      title: input.title,
      documentType: input.documentType,
      content: input.content,
    });
    await prisma.document.update({
      where: { artifactId: created.artifactId },
      data: {
        sourceArtifactId: artifact.id,
        sourceElementIdsJson: JSON.stringify(input.sourceElementIds),
      },
    });
    await this.audit(userId, canvasId, workspaceId, "canvas.convert_applied", {
      conversionKind: input.conversionKind,
      documentArtifactId: created.artifactId,
      sourceElementCount: input.sourceElementIds.length,
    });
    return created;
  }

  // --- 3.6.14 document → canvas -----------------------------------------------

  async fromArtifactPreview(
    userId: string,
    projectId: string,
    input: FromArtifactPreviewRequestInput,
  ): Promise<FromArtifactPreviewDto> {
    const { workspaceId } = await loadProjectWrite(this.authz, userId, projectId);
    const artifact = await prisma.artifact.findUnique({
      where: { id: input.sourceArtifactId },
    });
    if (!artifact || artifact.projectId !== projectId || artifact.type !== "DOCUMENT") {
      throw new NotFoundException("Document not found");
    }
    const revision = await prisma.artifactRevision.findUnique({
      where: {
        artifactId_version: { artifactId: artifact.id, version: artifact.currentVersion },
      },
    });
    if (!revision) throw new NotFoundException("Current revision not found");

    const sourceText = extractProseMirrorText(parseStoredJson(revision.content)).slice(
      0,
      MAX_SOURCE_CHARS,
    );
    const context = await this.context.buildContext(userId, projectId, {
      prompt: `Convert document "${artifact.title}" into a diagram.`,
      tokenBudget: 3000,
    });
    const baseMessages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: [
          context.userPrompt,
          `Requested diagram type: ${input.canvasType ?? "infer from the document"}.`,
          "For each edge set provenance: EXPLICIT when the document states the relationship, INFERRED when you derive it, MISSING when a needed relationship is absent from the document (still emit the edge, labelled as missing). " +
            "Edge objects may only contain fromKey, toKey, label, provenance and sourceBlockId — never a 'sourceReference' key on an edge (document references belong only in the top-level sourceReferences array).",
          `Document text:\n${sourceText}`,
          GENERATE_SHAPE,
          FROM_ARTIFACT_MARKER,
        ].join("\n"),
      },
    ];
    // Bounded repair rounds (Ollama validation Phase 3).
    let parsed: ReturnType<typeof generatedDiagramOutputSchema.safeParse> | null = null;
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3 && !parsed?.success; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[canvas-from-artifact] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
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
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      parsed = generatedDiagramOutputSchema.safeParse(result.data);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
      }
    }
    if (!parsed?.success) {
      throw new BadRequestException(
        "AI conversion returned an invalid diagram. Nothing was saved.",
      );
    }
    const output = parsed.data;
    const canvasType = (input.canvasType ?? output.canvasType ?? "DEPENDENCY_GRAPH") as string;
    const assembled = assembleGeneratedDiagram(output, canvasType, {
      defaultProvenance: "INFERRED",
    });
    const document = {
      ...assembled,
      elements: assembled.elements.map((el) => ({ ...el, sourceArtifactId: artifact.id })),
    };
    assertValidDocument(document);

    await this.audit(userId, artifact.id, workspaceId, "canvas.from_artifact_preview", {
      sourceArtifactId: artifact.id,
      canvasType,
      nodeCount: output.nodes.length,
      edgeCount: output.edges.length,
    });

    return {
      title: input.title ?? `${artifact.title} diagram`.slice(0, 300),
      canvasType: canvasType as FromArtifactPreviewDto["canvasType"],
      rendererType: "STRUCTURED_SVG",
      document,
      assumptions: output.assumptions,
      sourceReferences: output.sourceReferences,
      warnings: validateDiagram(document, canvasType),
      sourceArtifactId: artifact.id,
    };
  }
}

/** Flatten a ProseMirror JSON tree to readable lines (headings kept inline). */
function extractProseMirrorText(root: Record<string, unknown>): string {
  const lines: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (record["type"] === "text" && typeof record["text"] === "string") {
      lines.push(record["text"]);
      return;
    }
    const children = record["content"];
    if (Array.isArray(children)) {
      const isBlock = ["heading", "paragraph", "listItem", "blockquote"].includes(
        String(record["type"] ?? ""),
      );
      for (const child of children) walk(child);
      if (isBlock) lines.push("\n");
    }
  };
  walk(root);
  return lines
    .join(" ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n/g, "\n\n")
    .trim();
}
