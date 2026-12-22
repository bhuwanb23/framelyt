import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  roadmapGenerateOutputSchema,
  type GenerateRoadmapPreviewInput,
  type RoadmapGenerateOutput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsService } from "../requirements/requirements.service.js";

const ROADMAP_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "title": "string",
  "hypothetical": true,
  "scheduled": false,
  "assumptions": ["string: assumption the plan relies on"],
  "risks": ["string: delivery risk"],
  "missingInputs": ["string: input that was not available"],
  "items": [
    {
      "title": "string",
      "itemType": "INITIATIVE | FEATURE | MILESTONE | RELEASE | DELIVERABLE",
      "description": "string optional",
      "parentTitle": "string optional: title of an earlier item in items, or null",
      "estimateValue": 12,
      "estimateUnit": "HOURS | PERSON_DAYS | DAYS - omit both estimate fields when unknown",
      "nowNextLater": "NOW | NEXT | LATER - optional",
      "requirementKeys": ["REQ-001 - only keys listed in the context"]
    }
  ],
  "milestones": [
    { "title": "string", "targetDate": "ISO timestamp - ONLY when scheduled is true, else omit" }
  ]
}
Rules: at least one INITIATIVE item; features reference their initiative via parentTitle; every array must be present (empty array allowed); NEVER invent a credible delivery commitment - when capacity or estimates are missing set scheduled=false and hypothetical=true and omit all targetDates.`;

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
    const e = error as Record<string, unknown>;
    if (typeof e.code === "string") return e.code;
    if (typeof e.name === "string") return e.name;
  }
  return "unknown";
}

/**
 * Stage 3.9.5 AI roadmap generation. Context = approved requirements,
 * goals, capacity presence, estimate presence (all read live). The
 * missing-input honesty rules are enforced server-side after generation:
 * without capacity AND estimates the preview is forced unscheduled +
 * hypothetical and milestone dates are stripped, whatever the model said.
 */
@Injectable()
export class RoadmapsAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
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
        const code = providerErrorCode(error);
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${code}). Return ONLY one compact JSON object matching the shape exactly, with arrays where the shape shows arrays.`,
        ];
        continue;
      }
      const parsed = schema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
    }
    throw new Error(`${label} failed after repair rounds`);
  }

  async generatePreview(
    userId: string,
    projectId: string,
    input: GenerateRoadmapPreviewInput,
  ): Promise<RoadmapGenerateOutput> {
    await this.authz.assertProjectAccess(userId, projectId);
    const allRequirements = await this.requirements.listRequirements(userId, projectId, {});
    const approved = allRequirements.filter((r) => r.lifecycle === "APPROVED").slice(0, 60);
    const goals = await prisma.productEntity.findMany({
      where: { projectId, type: "GOAL" },
      select: { title: true },
      take: 20,
    });
    const capacityPlans = await prisma.capacityPlan.count({
      where: { projectId },
    });
    const hasCapacity = capacityPlans > 0;
    const hasEstimates = approved.some((r) => (r.prioritization?.effort ?? null) !== null);
    const scheduled = hasCapacity && hasEstimates;

    const computedMissing: string[] = [];
    if (approved.length === 0) {
      computedMissing.push("No approved requirements in the baseline");
    }
    if (!hasCapacity) {
      computedMissing.push("Team capacity (capacity plans) not provided");
    }
    if (!hasEstimates) {
      computedMissing.push("Effort estimates missing on approved requirements");
    }

    const systemPrompt =
      "You draft realistic product roadmaps from the provided context only. " +
      "Never fabricate a credible delivery commitment: when capacity or effort " +
      "estimates are missing, return scheduled=false and hypothetical=true and " +
      "omit every targetDate. Link requirements only by the exact REQ keys listed.\n" +
      ROADMAP_SHAPE;
    const userPrompt = [
      `Focus: ${input.prompt}`,
      input.title ? `Requested roadmap title: ${input.title}` : "",
      input.horizonWeeks ? `Planning horizon: ${input.horizonWeeks} weeks` : "",
      approved.length > 0
        ? `Approved requirements (baseline):\n${approved
            .map((r) => `- ${r.key}: ${r.title} [${r.reqType}/${r.priority}]`)
            .join("\n")}`
        : "Approved requirements: none in the baseline yet.",
      goals.length > 0
        ? `Product goals:\n${goals.map((g) => `- ${g.title}`).join("\n")}`
        : "Product goals: none recorded.",
      `Capacity plans present: ${hasCapacity ? "yes" : "no"}. Effort estimates present on approved requirements: ${hasEstimates ? "yes" : "no"}.`,
      "ROADMAP_GENERATE_JSON_REQUEST",
      "Return the JSON object only.",
    ]
      .filter((line) => line.length > 0)
      .join("\n");

    const out = await this.runStructured(
      "roadmaps-generate",
      systemPrompt,
      userPrompt,
      roadmapGenerateOutputSchema,
      6000,
    );

    const hypothetical = !scheduled || out.hypothetical;
    const missingInputs = [...new Set([...computedMissing, ...out.missingInputs])].slice(0, 20);
    return {
      ...out,
      title: input.title ?? out.title,
      hypothetical,
      scheduled: scheduled && !hypothetical,
      missingInputs,
      milestones: out.milestones.map((m) => (hypothetical ? { title: m.title } : m)),
    };
  }
}
