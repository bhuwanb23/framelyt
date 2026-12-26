import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import { z } from "zod";
import {
  evaluatePresentationQuality,
  resolvePresentationTheme,
  type PresentationQualityFinding,
  type PresentationQualityReport,
  type QualitySlideInput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";
import { aiQualityOutputSchema, buildQualityReviewPrompt } from "./presentations-quality-prompt.js";

/**
 * Stage 3.13.16: presentation quality intelligence.
 *
 * `getQuality` runs the shared deterministic engine (content,
 * visual, communication checks) against the deck's canonical
 * payloads. `reviewQuality` layers an advisory AI critique
 * (narrative coherence, audience fit, slide order) and merges
 * findings, dropping any that cite slides not in the deck.
 */

const qualityReviewInputSchema = z
  .object({ audience: z.string().trim().max(500).optional() })
  .strict();
export type QualityReviewInput = z.infer<typeof qualityReviewInputSchema>;
export { qualityReviewInputSchema };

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
export class PresentationsQualityService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private async loadDeck(deckId: string): Promise<PresentationEntityRow> {
    const deckRow = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!deckRow) throw new NotFoundException("Presentation not found");
    return deckRow;
  }

  private async loadSlides(deckRow: PresentationEntityRow): Promise<QualitySlideInput[]> {
    const deckPayload = presentationPayloadOf(deckRow);
    const slideRows = (await prisma.productEntity.findMany({
      where: { id: { in: deckPayload.slideIds }, type: "SLIDE" },
    })) as unknown as PresentationEntityRow[];
    const byId = new Map(slideRows.map((r) => [r.id, r]));
    return deckPayload.slideIds.flatMap((slideId) => {
      const row = byId.get(slideId);
      if (!row) return [];
      const payload = slidePayloadOf(row);
      return [
        {
          id: row.id,
          layoutId: payload.layoutId ?? null,
          elements: payload.elements,
          references: payload.references ?? [],
        },
      ];
    });
  }

  private evaluate(
    deckRow: PresentationEntityRow,
    slides: QualitySlideInput[],
  ): PresentationQualityReport {
    const deckPayload = presentationPayloadOf(deckRow);
    const tokens = resolvePresentationTheme(
      deckPayload.themeId ?? undefined,
      deckPayload.themeOverrides ?? undefined,
    ).tokens;
    return evaluatePresentationQuality({ slides, tokens });
  }

  async getQuality(userId: string, deckId: string): Promise<PresentationQualityReport> {
    const deckRow = await this.loadDeck(deckId);
    await this.authz.assertProjectAccess(userId, deckRow.projectId);
    const slides = await this.loadSlides(deckRow);
    return this.evaluate(deckRow, slides);
  }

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

  async reviewQuality(
    userId: string,
    deckId: string,
    input: QualityReviewInput,
  ): Promise<PresentationQualityReport> {
    const deckRow = await this.loadDeck(deckId);
    const { role } = await this.authz.assertProjectAccess(userId, deckRow.projectId);
    this.authz.assertRole(role, "member", "run AI quality review");

    const slides = await this.loadSlides(deckRow);
    const deterministic = this.evaluate(deckRow, slides);

    const { systemPrompt, userPrompt } = buildQualityReviewPrompt({
      deckTitle: deckRow.title,
      audience: input.audience,
      slides: slides.map((slide, order) => ({
        slideId: slide.id,
        order,
        text: slide.elements
          .filter((e) => e.kind === "TEXT")
          .map((e) => (e.kind === "TEXT" ? e.text : ""))
          .join(" "),
      })),
    });
    const aiOutput = await this.runStructured(
      "presentation-quality-review",
      systemPrompt,
      userPrompt,
      aiQualityOutputSchema,
      2500,
    );

    const knownIds = new Set(slides.map((s) => s.id));
    const seen = new Set(
      deterministic.findings.map((f) => `${f.slideId ?? "-"}:${f.message.slice(0, 60)}`),
    );
    const merged: PresentationQualityFinding[] = [...deterministic.findings];
    aiOutput.findings.forEach((finding, i) => {
      if (finding.slideId !== null && !knownIds.has(finding.slideId)) return;
      const key = `${finding.slideId ?? "-"}:${finding.message.slice(0, 60)}`;
      if (seen.has(key)) return;
      seen.add(key);
      merged.push({
        id: `AI_CRITIQUE:${finding.slideId ?? "deck"}:${i}`,
        severity: finding.severity,
        category: finding.category,
        code: "AI_CRITIQUE",
        slideId: finding.slideId,
        elementId: null,
        message: finding.message,
        suggestion: finding.suggestion,
      });
    });

    return {
      findings: merged,
      summary: {
        errors: merged.filter((f) => f.severity === "error").length,
        warnings: merged.filter((f) => f.severity === "warning").length,
        infos: merged.filter((f) => f.severity === "info").length,
        slidesChecked: slides.length,
      },
    };
  }
}
