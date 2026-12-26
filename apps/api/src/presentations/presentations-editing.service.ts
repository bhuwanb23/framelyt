import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  aiSlideEditOutputSchema,
  applySlideEditOps,
  slidePayloadSchema,
  type AiSlideEditInput,
  type AiSlideEditResult,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { buildSlideEditPrompt } from "./presentations-editing-prompt.js";

/**
 * Stage 3.13.10: AI slide editing.
 *
 * Natural-language instruction → typed operations (bounded-repair
 * `runStructured`, marker PRESENTATION_EDIT_JSON_REQUEST) → pure
 * atomic apply (`applySlideEditOps`: any invalid op rejects the
 * whole edit, nothing is written) → one slide version bump plus
 * one deck bump (revision + audit). The result carries the
 * pre-edit slide/theme state so clients can undo by restoring it
 * through the normal version-checked APIs.
 */

const DECK_CONFLICT = "This presentation changed since you loaded it. Reload and try again.";
const SLIDE_CONFLICT = "This slide changed since you loaded it. Reload and try again.";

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
export class PresentationsEditingService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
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

  async editSlide(
    userId: string,
    deckId: string,
    slideId: string,
    input: AiSlideEditInput,
  ): Promise<AiSlideEditResult> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "edit presentation slides with AI");

    const slideRow = (await prisma.productEntity.findFirst({
      where: { id: slideId, type: "SLIDE" },
    })) as unknown as PresentationEntityRow | null;
    const slidePayload = slideRow ? slidePayloadOf(slideRow) : null;
    if (!slideRow || !slidePayload || slidePayload.presentationId !== deckId) {
      throw new NotFoundException("Slide not found");
    }
    const deckPayload = presentationPayloadOf(deckRow);

    const { systemPrompt, userPrompt } = buildSlideEditPrompt({
      deckTitle: deckRow.title,
      slideId,
      instruction: input.instruction,
      scopeElementIds: input.scopeElementIds,
      layoutId: slidePayload.layoutId ?? null,
      elements: slidePayload.elements,
      references: slidePayload.references ?? [],
    });
    const output = await this.runStructured(
      "presentation-edit",
      systemPrompt,
      userPrompt,
      aiSlideEditOutputSchema,
      2000,
    );

    let applied;
    try {
      applied = applySlideEditOps(slidePayload, output.operations, input.scopeElementIds);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "AI edit rejected");
    }

    const previous = {
      layoutId: slidePayload.layoutId ?? null,
      elements: slidePayload.elements,
      deckThemeId: deckPayload.themeId ?? null,
    };

    // Slide write (version-checked).
    const normalizedSlide = slidePayloadSchema.parse({
      ...slidePayload,
      layoutId: applied.layoutId,
      elements: applied.elements,
    });
    const slideResult = await prisma.productEntity.updateMany({
      where: { id: slideRow.id, version: slideRow.version },
      data: {
        payloadJson: JSON.stringify(normalizedSlide),
        version: { increment: 1 },
        updatedBy: userId,
      },
    });
    if (slideResult.count === 0) throw new ConflictException(SLIDE_CONFLICT);
    const freshSlide = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: slideRow.id },
    })) as unknown as PresentationEntityRow;

    // Deck bump (theme change rides along atomically).
    const nextDeckPayload = applied.deckThemeId
      ? { ...deckPayload, themeId: applied.deckThemeId }
      : deckPayload;
    const deckBump = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: JSON.stringify(nextDeckPayload),
        version: { increment: 1 },
        updatedBy: userId,
      },
    });
    if (deckBump.count === 0) throw new ConflictException(DECK_CONFLICT);
    const freshDeck = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;
    await prisma.presentationRevision.create({
      data: {
        presentationId: freshDeck.id,
        projectId: freshDeck.projectId,
        version: freshDeck.version,
        snapshotJson: JSON.stringify(await snapshotOf(freshDeck)),
        changeReason: "ai-edited",
        actorId: userId,
      },
    });
    await prisma.auditEvent.create({
      data: {
        action: "presentation.updated",
        entity: "presentation",
        entityId: freshDeck.id,
        workspaceId: freshDeck.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({
          changeReason: "ai-edited",
          version: freshDeck.version,
          slideId,
          operationCount: output.operations.length,
        }),
      },
    });

    return {
      slideId,
      slideVersion: freshSlide.version,
      deckVersion: freshDeck.version,
      deckThemeId: applied.deckThemeId ?? deckPayload.themeId ?? null,
      summary: output.summary,
      appliedOps: output.operations,
      previous,
    };
  }
}
