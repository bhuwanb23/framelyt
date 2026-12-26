import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  findUnknownOutlineEvidenceIds,
  presentationOutlineSchema,
  type NarrativeOutlineInput,
  type PresentationOutline,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  buildNarrativeOutlinePrompt,
  type NarrativeContextEntity,
} from "./presentations-narrative-prompt.js";

/**
 * Stage 3.13.8: AI narrative & outline engine.
 *
 * Assembles bounded, id-cited context from project entities the
 * caller scopes (decisions/requirements/roadmaps), asks the model
 * for a structured outline via bounded-repair `runStructured`
 * (marker PRESENTATION_OUTLINE_JSON_REQUEST), then rejects the
 * whole outline if it cites any entity outside the assembled set
 * (fabricated-reference guard).
 */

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
export class PresentationsNarrativeService {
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

  private async assembleContext(
    projectId: string,
    input: NarrativeOutlineInput,
  ): Promise<NarrativeContextEntity[]> {
    const requested: Array<{ id: string; type: string | null }> = [
      ...(input.decisionIds ?? []).map((id) => ({ id, type: "DECISION" })),
      ...(input.requirementIds ?? []).map((id) => ({ id, type: "REQUIREMENT" })),
      ...(input.roadmapIds ?? []).map((id) => ({ id, type: "ROADMAP" })),
      // 3.13.14: untyped cross-studio ids — any type except PRESENTATION/SLIDE.
      ...(input.entityIds ?? []).map((id) => ({ id, type: null })),
    ];
    if (requested.length === 0) return [];
    const rows = await prisma.productEntity.findMany({
      where: {
        projectId,
        id: { in: requested.map((r) => r.id) },
      },
      select: {
        id: true,
        type: true,
        title: true,
        version: true,
        status: true,
        payloadJson: true,
      },
      take: 30,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const entities: NarrativeContextEntity[] = [];
    for (const req of requested) {
      const row = byId.get(req.id);
      if (!row) continue;
      if (req.type !== null && row.type !== req.type) continue;
      if (req.type === null && (row.type === "PRESENTATION" || row.type === "SLIDE")) continue;
      entities.push({
        id: row.id,
        type: row.type,
        title: row.title,
        version: row.version,
        status: row.status,
        snippet: snippetOf(row.payloadJson),
      });
    }
    return entities;
  }

  async generateOutline(
    userId: string,
    deckId: string,
    input: NarrativeOutlineInput,
  ): Promise<PresentationOutline> {
    const deck = await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
      select: { id: true, projectId: true, title: true },
    });
    if (!deck) throw new NotFoundException("Presentation not found");
    const { role } = await this.authz.assertProjectAccess(userId, deck.projectId);
    this.authz.assertRole(role, "member", "generate presentation outlines");

    const entities = await this.assembleContext(deck.projectId, input);
    const slideCount = input.slideCount ?? 8;
    const { systemPrompt, userPrompt } = buildNarrativeOutlinePrompt({
      deckTitle: deck.title,
      goal: input.goal,
      audience: input.audience,
      slideCount,
      entities,
    });
    const outline = await this.runStructured(
      "presentation-outline",
      systemPrompt,
      userPrompt,
      presentationOutlineSchema,
      3500,
    );

    const knownIds = entities.map((e) => e.id);
    const unknown = findUnknownOutlineEvidenceIds(outline, knownIds);
    if (unknown.length > 0) {
      throw new BadRequestException(
        `AI outline cited unknown entities: ${unknown.join(", ")}. Remove the citations or regenerate.`,
      );
    }
    return {
      ...outline,
      goal: input.goal,
      audience: input.audience ?? outline.audience,
      sourceEntityIds: knownIds,
    };
  }
}
