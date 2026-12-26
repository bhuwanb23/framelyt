import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { prisma } from "@onesource/database";
import {
  applyLayout,
  parseEntityPayload,
  slideElementSchema,
  slidePayloadSchema,
  stampSlideReferences,
  validateGeneratedSlideElements,
  presentationPayloadSchema,
  type GenerateSlidesInput,
  type PresentationGenerationResult,
  type PresentationGenerationSlideResult,
  type PresentationOutlineSlide,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  snapshotOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { buildSlideGenerationPrompt } from "./presentations-generation-prompt.js";
import type { NarrativeContextEntity } from "./presentations-narrative-prompt.js";

/**
 * Stage 3.13.9: AI slide generation.
 *
 * For each targeted outline slide the model returns elements;
 * the server validates schema + bounds + duplicate ids, stamps
 * references from the outline's evidence ids at current entity
 * versions, layout-applies placement, and writes the slide
 * (create or replace-by-outline-linkage) as one deck version
 * bump with a `presentation.generated` audit event. Matching is
 * deterministic (payload outlineSlideId, `outline-title-<id>` and
 * `gen-<id>-` element-id prefixes), and an optional per-section
 * generationKey makes retries replay instead of regenerating.
 */

const DECK_CONFLICT = "This presentation changed since you loaded it. Reload and try again.";
const SLIDE_CONFLICT = "This slide changed since you loaded it. Reload and try again.";

const generatedSlideOutputSchema = z
  .object({
    elements: z.array(slideElementSchema).min(1).max(200),
    speakerNotes: z.string().trim().max(10000).optional(),
  })
  .strict();

type GeneratedSlideOutput = z.infer<typeof generatedSlideOutputSchema>;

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

const SNIPPET_FIELDS = [
  "decision",
  "description",
  "summary",
  "rationale",
  "notes",
  "goal",
] as const;

function snippetOf(payloadJson: string): string {
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    for (const field of SNIPPET_FIELDS) {
      const value = parsed[field];
      if (typeof value === "string" && value.trim()) {
        return value.replace(/\s+/g, " ").trim().slice(0, 240);
      }
    }
  } catch {
    // Non-JSON payloads contribute no snippet.
  }
  return "";
}

@Injectable()
export class PresentationsGenerationService {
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

  private matchesOutlineSlide(
    payload: ReturnType<typeof slidePayloadOf>,
    outlineSlideId: string,
  ): boolean {
    if (payload.outlineSlideId && payload.outlineSlideId === outlineSlideId) return true;
    return payload.elements.some(
      (el) =>
        el.id === `outline-title-${outlineSlideId}` || el.id.startsWith(`gen-${outlineSlideId}-`),
    );
  }

  private async writeSlidePayload(
    slideRow: PresentationEntityRow,
    payload: ReturnType<typeof slidePayloadOf>,
  ): Promise<void> {
    const normalized = slidePayloadSchema.parse(payload);
    const result = await prisma.productEntity.updateMany({
      where: { id: slideRow.id, version: slideRow.version },
      data: { payloadJson: JSON.stringify(normalized), version: { increment: 1 } },
    });
    if (result.count === 0) throw new ConflictException(SLIDE_CONFLICT);
  }

  async generateSlides(
    userId: string,
    deckId: string,
    input: GenerateSlidesInput,
  ): Promise<PresentationGenerationResult> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "generate presentation slides");

    const deckPayload = presentationPayloadOf(deckRow);
    const outline = input.outline;

    // Resolve target outline slides (section and/or explicit ids).
    let sections = outline.sections;
    if (input.sectionId) {
      const found = outline.sections.find((s) => s.id === input.sectionId);
      if (!found) throw new BadRequestException(`Unknown outline section: ${input.sectionId}`);
      sections = [found];
    }
    let targets: Array<{ sectionTitle: string; slide: PresentationOutlineSlide }> =
      sections.flatMap((section) =>
        section.slides.map((slide) => ({ sectionTitle: section.title, slide })),
      );
    if (input.slideIds && input.slideIds.length > 0) {
      const wanted = new Set(input.slideIds);
      const known = new Set(targets.map((t) => t.slide.id));
      const missing = [...wanted].filter((id) => !known.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(`Unknown outline slides: ${missing.join(", ")}`);
      }
      targets = targets.filter((t) => wanted.has(t.slide.id));
    }
    if (targets.length === 0) {
      throw new BadRequestException("No outline slides selected for generation");
    }

    // Load current slides + linkage map.
    const slideRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const payloadsById = new Map(slideRows.map((r) => [r.id, slidePayloadOf(r)]));
    const linkedSlideId = (outlineSlideId: string): string | undefined =>
      deckPayload.slideIds.find((id) => {
        const payload = payloadsById.get(id);
        return payload ? this.matchesOutlineSlide(payload, outlineSlideId) : false;
      });

    // Idempotent replay: same key + scope returns existing slides.
    const scopeKey = input.generationKey
      ? `${input.sectionId ?? "all"}:${input.generationKey}`
      : null;
    if (scopeKey && (deckPayload.generationKeys ?? []).includes(scopeKey)) {
      const replay: PresentationGenerationSlideResult[] = [];
      for (const { slide } of targets) {
        const slideId = linkedSlideId(slide.id);
        if (slideId) replay.push({ outlineSlideId: slide.id, slideId, status: "existing" });
      }
      if (replay.length === targets.length) {
        return {
          deckId,
          deckVersion: deckRow.version,
          generationKey: input.generationKey ?? null,
          slides: replay,
        };
      }
    }

    // Grounding: every cited evidence id must exist in this project.
    const evidenceIds = [...new Set(targets.flatMap((t) => t.slide.evidenceEntityIds))];
    const entityRows =
      evidenceIds.length > 0
        ? await prisma.productEntity.findMany({
            where: { projectId: deckRow.projectId, id: { in: evidenceIds } },
            select: {
              id: true,
              type: true,
              title: true,
              version: true,
              status: true,
              payloadJson: true,
            },
          })
        : [];
    const entitiesById = new Map(
      entityRows.map((r) => [r.id, { id: r.id, type: r.type, version: r.version }]),
    );
    const contextById = new Map<string, NarrativeContextEntity>(
      entityRows.map((r) => [
        r.id,
        {
          id: r.id,
          type: r.type,
          title: r.title,
          version: r.version,
          status: r.status,
          snippet: snippetOf(r.payloadJson),
        },
      ]),
    );

    const results: PresentationGenerationSlideResult[] = [];
    const finalSlideIds = [...deckPayload.slideIds];
    let nextOrder = deckPayload.slideIds.length;

    for (const { sectionTitle, slide } of targets) {
      const { references, unknownIds } = stampSlideReferences(
        slide.evidenceEntityIds,
        entitiesById,
      );
      if (unknownIds.length > 0) {
        throw new BadRequestException(
          `Outline slide ${slide.id} cites unknown entities: ${unknownIds.join(", ")}`,
        );
      }

      const { systemPrompt, userPrompt } = buildSlideGenerationPrompt({
        deckTitle: deckRow.title,
        sectionTitle,
        slide,
        entities: slide.evidenceEntityIds
          .map((id) => contextById.get(id))
          .filter((e): e is NarrativeContextEntity => Boolean(e)),
      });
      const generated: GeneratedSlideOutput = await this.runStructured(
        `presentation-generate:${slide.id}`,
        systemPrompt,
        userPrompt,
        generatedSlideOutputSchema,
        2500,
      );
      const validation = validateGeneratedSlideElements(generated.elements);
      if (!validation.ok) {
        const parts: string[] = [];
        if (validation.outOfBoundsIds.length)
          parts.push(`out-of-bounds elements: ${validation.outOfBoundsIds.join(", ")}`);
        if (validation.duplicateIds.length)
          parts.push(`duplicate element ids: ${validation.duplicateIds.join(", ")}`);
        throw new BadRequestException(
          `Generated slide ${slide.id} failed validation (${parts.join("; ")})`,
        );
      }

      const elements = slide.suggestedLayoutId
        ? applyLayout({ elements: generated.elements }, slide.suggestedLayoutId).elements
        : generated.elements;
      const speakerNotes = generated.speakerNotes?.trim()
        ? generated.speakerNotes
        : slide.talkingPoints.length
          ? slide.talkingPoints.join("\n")
          : null;

      const existingId = linkedSlideId(slide.id);
      if (existingId) {
        const row = slideRows.find((r) => r.id === existingId) as PresentationEntityRow;
        const current = payloadsById.get(existingId) as ReturnType<typeof slidePayloadOf>;
        await this.writeSlidePayload(row, {
          ...current,
          layoutId: slide.suggestedLayoutId ?? current.layoutId ?? null,
          outlineSlideId: slide.id,
          elements,
          speakerNotes,
          references,
        });
        results.push({ outlineSlideId: slide.id, slideId: existingId, status: "replaced" });
      } else {
        const created = await prisma.productEntity.create({
          data: {
            workspaceId: deckRow.workspaceId,
            projectId: deckRow.projectId,
            type: "SLIDE",
            title: deckRow.title,
            status: "ACTIVE",
            payloadJson: JSON.stringify(
              parseEntityPayload("SLIDE", {
                presentationId: deckId,
                order: nextOrder,
                layoutId: slide.suggestedLayoutId ?? null,
                outlineSlideId: slide.id,
                elements,
                speakerNotes,
                references,
              }),
            ),
            createdBy: userId,
            updatedBy: userId,
          },
        });
        nextOrder += 1;
        finalSlideIds.push(created.id);
        results.push({ outlineSlideId: slide.id, slideId: created.id, status: "created" });
      }
    }

    // One deck version bump for the whole generation run.
    const nextPayload = {
      ...deckPayload,
      slideIds: finalSlideIds,
      generationKeys: scopeKey
        ? [...(deckPayload.generationKeys ?? []), scopeKey].slice(-50)
        : deckPayload.generationKeys,
    };
    const normalized = presentationPayloadSchema.parse(nextPayload);
    const bumped = await prisma.productEntity.updateMany({
      where: { id: deckRow.id, version: deckRow.version },
      data: {
        payloadJson: JSON.stringify(normalized),
        version: { increment: 1 },
        updatedBy: userId,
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
        changeReason: "generated",
        actorId: userId,
      },
    });
    await prisma.auditEvent.create({
      data: {
        action: "presentation.generated",
        entity: "presentation",
        entityId: fresh.id,
        workspaceId: fresh.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({
          changeReason: "generated",
          version: fresh.version,
          slideCount: results.length,
          generationKey: input.generationKey ?? null,
        }),
      },
    });

    return {
      deckId,
      deckVersion: fresh.version,
      generationKey: input.generationKey ?? null,
      slides: results,
    };
  }
}
