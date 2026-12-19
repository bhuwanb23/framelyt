import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  collectReferences,
  generateDocumentOutputSchema,
  generateSectionOutputSchema,
  generatedOutputToProseMirrorDocString,
  parseProseMirrorDoc,
  validateBlockIds,
  type GenerateDocumentPreviewDto,
  type GenerateDocumentRequestInput,
  type GenerateSectionRequestInput,
  type GenerateSectionResultDto,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { ContextService } from "../context/context.service.js";
import { DocumentsService } from "./documents.service.js";
import { TemplatesService } from "./templates.service.js";

const GENERATE_MARKER = "DOCUMENT_GENERATE_JSON_REQUEST";
const MAX_CONTENT_CHARS = 256_000;

// Reliability contract (spec §10): missing information is marked as
// assumptions, claims cite references, and metrics/quotes/dates are
// never invented. Enforced again structurally: the model returns text
// sections only, and the server assembles/validates ProseMirror JSON.
const SYSTEM_CONTRACT = [
  "You generate structured product documents as JSON.",
  "Return ONLY the requested JSON shape.",
  "Never invent metrics, customer quotations, or approval dates.",
  "When information is missing, put it in assumptions instead of guessing.",
  "Attach references for claims grounded in the provided context.",
  "Write concrete, testable product language; mark uncertainty explicitly.",
].join(" ");

/**
 * Explicit output shapes (Ollama validation Phase 3): without them a real
 * model invents its own report structure (no `sections`) that the schema
 * rejects. Proven against mimo-v2.6:9b — schema-exact reply in ~8s vs an
 * 82s invented shape without the block.
 */
const DOCUMENT_SHAPE = [
  "Required JSON shape (exact field names):",
  '{"title":"Document title","sections":[{"heading":"Section heading","level":2,"paragraphs":["First paragraph text."]}],"references":[{"label":"Source title"}],"assumptions":["..."]}',
  "Each section must use paragraphs (array of strings), never a single content string. level is 1, 2, or 3. Keep 2-4 sections, 1-3 short paragraphs each.",
  "Every section is an object {heading, level, paragraphs} and every reference is an object {label} — never plain strings inside those arrays.",
].join("\n");

const SECTION_SHAPE = [
  'Required JSON shape: {"paragraphs":["Paragraph text.","Another paragraph."]}',
  "1-3 short paragraphs as plain strings.",
].join("\n");

/**
 * 3.4.6: AI document generation. Produces a preview DTO only — nothing
 * is persisted until the client saves it through the normal documents
 * API (preview-before-save). Context comes from the existing Stage 3.2
 * context service; full Product Brain retrieval arrives with 3.3/3.4.9.
 */
@Injectable()
export class DocumentGenerationService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(ContextService) private readonly context: ContextService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(TemplatesService) private readonly templates: TemplatesService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private async audit(
    userId: string,
    projectId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { workspaceId: true },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: userId,
          action,
          entity: "project",
          entityId: projectId,
          workspaceId: project?.workspaceId,
          metadata: JSON.stringify(metadata),
        },
      });
    } catch {
      // Audit is best-effort; the generation result is the record.
    }
  }

  private assembleAndValidate(
    sections: Parameters<typeof generatedOutputToProseMirrorDocString>[0],
  ): string {
    const content = generatedOutputToProseMirrorDocString(sections, randomUUID);
    if (content.length > MAX_CONTENT_CHARS) {
      throw new BadRequestException("Generated document exceeds the maximum content size.");
    }
    const doc = parseProseMirrorDoc(content);
    if (!doc || validateBlockIds(doc).length > 0) {
      throw new BadRequestException("Generated document failed structural validation.");
    }
    return content;
  }

  async generatePreview(
    userId: string,
    projectId: string,
    input: GenerateDocumentRequestInput,
  ): Promise<GenerateDocumentPreviewDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "generate documents");
    const template = input.templateId
      ? await this.templates.getTemplate(userId, input.templateId)
      : null;

    const context = await this.context.buildContext(userId, projectId, {
      prompt: input.prompt,
      selectedArtifactId: input.sourceArtifactIds?.[0],
      tokenBudget: 4000,
    });

    const templateInstruction = template
      ? [
          "",
          `Use this template structure (headings in order): ${template.sections
            .map((section) => section.heading)
            .join(" | ")}`,
          `Template guidance: ${template.sections
            .map((section) => section.guidance ?? "")
            .filter(Boolean)
            .join(" ")}`,
        ].join("\n")
      : "";

    const messages = [
      { role: "system" as const, content: `${SYSTEM_CONTRACT}\n\n${context.systemPrompt}` },
      {
        role: "user" as const,
        content: `${context.userPrompt}${templateInstruction}\n${DOCUMENT_SHAPE}\n${GENERATE_MARKER}`,
      },
    ];
    let result = await this.ai.generateStructured({ messages });
    let parsed = generateDocumentOutputSchema.safeParse(result.data);
    // Ollama validation Phase 3: local models deviate stochastically
    // (measured ~50% clean first-try for this prompt on MiMo; failures are
    // type slips like string sections/references). Three bounded repair
    // rounds feed validation issues back; schemas stay strict, nothing
    // persists on final failure.
    for (let attempt = 0; attempt < 3 && !parsed.success; attempt++) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")
        .slice(0, 800);
      console.warn(`[doc-gen] schema mismatch, repair ${attempt + 1}/3: ${issues}`);
      result = await this.ai.generateStructured({
        messages: [
          ...messages,
          {
            role: "user" as const,
            content: `Your previous JSON failed validation (${issues}). Return corrected JSON only, exactly the required shape, no prose. Every section must be an object {"heading","level","paragraphs"} and every reference an object {"label"} — never plain strings.`,
          },
        ],
      });
      parsed = generateDocumentOutputSchema.safeParse(result.data);
    }
    if (!parsed.success) {
      throw new BadRequestException(
        "AI generation returned an invalid document structure. Nothing was saved.",
      );
    }
    const output = parsed.data;
    const content = this.assembleAndValidate(output.sections);

    // Server-attached references from the context actually used, merged
    // with model-returned references (dedupe by label).
    const references = [...output.references];
    const seen = new Set(references.map((ref) => ref.label));
    for (const source of context.sources) {
      const label = source.title;
      if (label && !seen.has(label)) {
        references.push({ label, sourceId: source.refId ?? null });
        seen.add(label);
      }
    }

    await this.audit(userId, projectId, "document.generate_preview", {
      templateId: template?.id ?? null,
      sourceCount: context.sources.length,
      sectionCount: output.sections.length,
    });

    return {
      title: input.title ?? output.title,
      documentType: input.documentType ?? template?.documentType ?? "CUSTOM",
      content,
      references,
      assumptions: output.assumptions,
      templateId: template?.id ?? null,
    };
  }

  async generateSection(
    userId: string,
    artifactId: string,
    input: GenerateSectionRequestInput,
  ): Promise<GenerateSectionResultDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    const { role } = await this.authz.assertProjectAccess(userId, doc.projectId);
    this.authz.assertRole(role, "member", "generate document sections");

    const instruction = input.instruction ?? "Write this section.";

    // 3.4.9: ground generation in the document's referenced entities.
    let referencedContext = "";
    const parsedDoc = parseProseMirrorDoc(doc.content);
    const referencedIds = parsedDoc
      ? [
          ...new Set(
            collectReferences(parsedDoc)
              .map((r) => r.entityId)
              .filter(Boolean),
          ),
        ].slice(0, 20)
      : [];
    if (referencedIds.length > 0) {
      try {
        const ctx = await this.context.buildContext(userId, doc.projectId, {
          prompt: instruction,
          selectedEntityIds: referencedIds,
          tokenBudget: 3000,
        });
        referencedContext = ctx.userPrompt;
      } catch {
        referencedContext = "";
      }
    }

    const result = await this.ai.generateStructured({
      messages: [
        { role: "system", content: SYSTEM_CONTRACT },
        {
          role: "user",
          content: [
            `Document: ${doc.title} (${doc.documentType})`,
            `Section heading: ${input.heading}`,
            `Instruction: ${instruction}`,
            referencedContext ? `Referenced context:\n${referencedContext}` : "",
            SECTION_SHAPE,
            GENERATE_MARKER,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
    });
    const parsed = generateSectionOutputSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException("AI section generation returned invalid output.");
    }
    await this.audit(userId, doc.projectId, "document.generate_section", {
      artifactId,
      heading: input.heading,
    });
    return { heading: input.heading, paragraphs: parsed.data.paragraphs };
  }
}
