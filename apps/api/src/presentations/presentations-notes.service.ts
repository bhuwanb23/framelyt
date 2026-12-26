import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  estimateSlideNotesSeconds,
  findMissingNotesSlideIds,
  findUnknownNotesSlideIds,
  presentationPayloadSchema,
  slidePayloadSchema,
  speakerNotesOutputSchema,
  type SpeakerNotesInput,
  type SpeakerNotesResult,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { buildSpeakerNotesPrompt, type NotesSlideContext } from "./presentations-notes-prompt.js";

/**
 * Stage 3.13.15: AI speaker notes.
 *
 * Generates notes/talking points strictly from the deck's actual
 * slide elements (every slide id must be addressed exactly once —
 * unknown artifact ids are rejected), persists them into each
 * slide's `speakerNotes`, and stores the deck-level pack
 * (executive summary, Q&A prep, rehearsal checklist) on the deck
 * payload as one version bump.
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

function elementLine(element: ReturnType<typeof slidePayloadOf>["elements"][number]): string {
  if (element.kind === "TEXT") {
    return `(TEXT) ${element.text.replace(/\s+/g, " ").trim().slice(0, 300)}`;
  }
  if (element.kind === "ROADMAP") return `(ROADMAP) ${element.roadmapId}`;
  if (element.kind === "METRIC") return `(METRIC) ${element.entityId} · ${element.metricKey}`;
  if (element.kind === "PRODUCT_REFERENCE") {
    return `(PRODUCT_REFERENCE) ${element.entityId} (${element.entityType})`;
  }
  if (element.kind === "CHART") return `(CHART) ${element.chartType} ${element.title ?? ""}`.trim();
  return `(${element.kind})`;
}

@Injectable()
export class PresentationsNotesService {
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

  private async writeSlideNotes(
    slideRow: PresentationEntityRow,
    payload: ReturnType<typeof slidePayloadOf>,
    speakerNotes: string,
    userId: string,
  ): Promise<void> {
    const normalized = slidePayloadSchema.parse({ ...payload, speakerNotes });
    const result = await prisma.productEntity.updateMany({
      where: { id: slideRow.id, version: slideRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
  }

  async generateSpeakerNotes(
    userId: string,
    deckId: string,
    input: SpeakerNotesInput,
  ): Promise<SpeakerNotesResult> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "generate speaker notes");

    const deckPayload = presentationPayloadOf(deckRow);
    if (deckPayload.slideIds.length === 0) {
      throw new BadRequestException("Add at least one slide before generating speaker notes");
    }
    const slideRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const rowsById = new Map(slideRows.map((r) => [r.id, r]));

    const contexts: NotesSlideContext[] = deckPayload.slideIds.map((slideId, order) => {
      const row = rowsById.get(slideId);
      const payload = row ? slidePayloadOf(row) : null;
      return {
        slideId,
        order,
        elementLines: payload ? payload.elements.map(elementLine) : [],
        referenceLines: (payload?.references ?? []).map(
          (ref) =>
            `Reference: [${ref.entityId}] (${ref.entityType}) captured v${ref.capturedVersion ?? "?"}`,
        ),
      };
    });

    const { systemPrompt, userPrompt } = buildSpeakerNotesPrompt({
      deckTitle: deckRow.title,
      audience: input.audience,
      durationMinutes: input.durationMinutes,
      tone: input.tone,
      slides: contexts,
    });
    const output = await this.runStructured(
      "presentation-speaker-notes",
      systemPrompt,
      userPrompt,
      speakerNotesOutputSchema,
      3500,
    );

    const unknown = findUnknownNotesSlideIds(output, deckPayload.slideIds);
    if (unknown.length > 0) {
      throw new BadRequestException(`AI notes addressed unknown slides: ${unknown.join(", ")}`);
    }
    const missing = findMissingNotesSlideIds(output, deckPayload.slideIds);
    if (missing.length > 0) {
      throw new BadRequestException(
        `AI notes missed ${missing.length} slide(s): ${missing.join(", ")}. Regenerate.`,
      );
    }

    const timings: SpeakerNotesResult["slides"] = [];
    for (const entry of output.slides) {
      const row = rowsById.get(entry.slideId);
      if (!row) continue;
      const payload = slidePayloadOf(row);
      const points =
        entry.talkingPoints.length > 0
          ? `\n\nTalking points:\n${entry.talkingPoints.map((p) => `- ${p}`).join("\n")}`
          : "";
      await this.writeSlideNotes(row, payload, `${entry.notes}${points}`, userId);
      timings.push({
        slideId: entry.slideId,
        seconds: estimateSlideNotesSeconds(entry),
      });
    }

    const pack = {
      executiveSummary: output.executiveSummary,
      qaPairs: output.qaPairs,
      rehearsalChecklist: output.rehearsalChecklist,
    };
    const normalized = presentationPayloadSchema.parse({ ...deckPayload, notesPack: pack });
    const bumped = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
        updatedAt: new Date(),
      },
    });
    if (bumped.count === 0) throw new ConflictException(DECK_CONFLICT);
    const fresh = (await prisma.productEntity.findUniqueOrThrow({
      where: { id: deckRow.id },
    })) as unknown as PresentationEntityRow;
    await prisma.presentationRevision.create({
      data: {
        presentationId: fresh.id,
        projectId: fresh.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(await snapshotOf(fresh)),
        changeReason: "notes-generated",
        actorId: userId,
      },
    });
    await prisma.auditEvent.create({
      data: {
        action: "presentation.updated",
        entity: "presentation",
        entityId: fresh.id,
        workspaceId: fresh.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({
          changeReason: "notes-generated",
          version: fresh.version,
          slideCount: output.slides.length,
        }),
      },
    });

    const totalSeconds = timings.reduce((sum, t) => sum + t.seconds, 0);
    return {
      deckId,
      deckVersion: fresh.version,
      slides: timings,
      totalSeconds,
      targetSeconds: input.durationMinutes ? input.durationMinutes * 60 : null,
      executiveSummary: pack.executiveSummary,
      qaPairs: pack.qaPairs,
      rehearsalChecklist: pack.rehearsalChecklist,
    };
  }
}
