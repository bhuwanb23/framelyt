import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  extractDocumentHeadings,
  extractProseMirrorText,
  findUnknownOutlineEvidenceIds,
  presentationOutlineSchema,
  presentationPayloadSchema,
  type ConvertDocumentInput,
  type ConvertDocumentResult,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  toPresentationDto,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { PresentationsService } from "./presentations.service.js";
import { buildDocumentConversionPrompt } from "./presentations-conversion-prompt.js";

/**
 * Stage 3.13.13: document-to-presentation conversion.
 *
 * Loads a Document Studio document (content from its latest
 * ArtifactRevision), generates a grounded narrative outline with
 * the bounded-repair structured pattern, then creates a DRAFT deck
 * through the normal presentations service and stamps
 * `sourceDocumentId` provenance. The outline is returned for
 * review/edit/accept in the studio — conversion never publishes
 * slides on its own. Any entity citation in the outline is
 * rejected wholesale (the document is the only source).
 */

const DECK_CONFLICT = "This presentation changed since you loaded it. Reload and try again.";

interface StructuredSchema<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: Array<{ path: Array<string | number>; message: string }> };
      };
}

function providerErrorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code.trim()) return code.slice(0, 80);
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string" && name.trim()) return name.slice(0, 80);
  }
  return "unknown";
}

@Injectable()
export class PresentationsConversionService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(PresentationsService) private readonly presentations: PresentationsService,
  ) {}

  private async runStructured<T>(
    label: string,
    systemPrompt: string,
    userPrompt: string,
    schema: StructuredSchema<T>,
    maxTokens: number,
  ): Promise<T> {
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[${label}] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let data: unknown;
      try {
        const result = await this.ai.generateStructured({
          maxTokens,
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content:
                feedback.length > 0
                  ? `${userPrompt}\n\nYour previous reply was invalid:\n${feedback.join("\n")}\nReturn corrected JSON only.`
                  : userPrompt,
            },
          ],
        });
        data = result.data;
      } catch (error) {
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${providerErrorCode(error)}). Return ONLY one compact JSON object matching the shape exactly, with arrays where the shape shows arrays.`,
        ];
        continue;
      }
      const parsed = schema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
    }
    throw new BadRequestException(`${label} failed after repair rounds`);
  }

  async convertDocument(
    userId: string,
    projectId: string,
    input: ConvertDocumentInput,
  ): Promise<ConvertDocumentResult> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "convert documents to presentations");

    const document = await prisma.document.findUnique({
      where: { id: input.documentId },
      include: {
        artifact: {
          include: { revisions: { orderBy: { version: "desc" }, take: 1 } },
        },
      },
    });
    if (!document || document.artifact.projectId !== projectId) {
      throw new NotFoundException("Document not found in this project");
    }
    const contentJson = document.artifact.revisions[0]?.content ?? "{}";
    const contentText = extractProseMirrorText(contentJson);
    if (!contentText) {
      throw new BadRequestException("This document has no readable content yet");
    }
    const headings = extractDocumentHeadings(contentJson);

    const slideCount = input.slideCount ?? 8;
    const { systemPrompt, userPrompt } = buildDocumentConversionPrompt({
      documentTitle: document.artifact.title,
      documentType: document.documentType,
      audience: input.audience,
      slideCount,
      headings,
      contentText,
    });
    const outline = await this.runStructured(
      "presentation-document-conversion",
      systemPrompt,
      userPrompt,
      presentationOutlineSchema,
      3500,
    );
    const unknown = findUnknownOutlineEvidenceIds(outline, []);
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Converted outline cited unknown entities: ${unknown.join(", ")}. Citations were removed by validation; regenerate.`,
      );
    }

    const deck = await this.presentations.createPresentation(userId, projectId, {
      title: document.artifact.title.slice(0, 200),
    });

    // Stamp provenance on the fresh deck payload (version-checked).
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deck.id, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    const payload = presentationPayloadOf(deckRow);
    const normalized = presentationPayloadSchema.parse({
      ...payload,
      sourceDocumentId: document.id,
    });
    const stamped = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (stamped.count === 0) throw new ConflictException(DECK_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;

    return {
      deck: toPresentationDto(fresh),
      outline: {
        ...outline,
        audience: input.audience ?? outline.audience,
      },
    };
  }
}
