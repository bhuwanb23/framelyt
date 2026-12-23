import { Inject, Injectable } from "@nestjs/common";
import {
  roadmapScenarioExplanationSchema,
  type RoadmapScenarioExplanation,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { RoadmapsScenariosService } from "./roadmaps-scenarios.service.js";

const SCENARIO_EXPLAIN_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "summary": "string: what changes and by how much, citing only the numbers in the context",
  "tradeoffs": ["string: gain/loss the change implies"],
  "risks": ["string: delivery risk created or removed"]
}
Rules: cite ONLY dates and day counts present in the context; never invent new dates; every array must be present (empty array allowed); speak conditionally ("under these assumptions"), never as a delivery promise.`;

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

const DISCLAIMER =
  "Simulation results are conditional on assumptions; they are not predictions of guaranteed delivery dates.";

/**
 * Stage 3.9.13 AI explanation: narrates computed deltas only. The
 * scheduling engine owns every number; the model receives the deltas
 * as text and may not originate dates (shape rules + server disclaimer).
 */
@Injectable()
export class RoadmapsScenariosAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(RoadmapsScenariosService) private readonly scenarios: RoadmapsScenariosService,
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

  async explain(
    userId: string,
    roadmapId: string,
    scenarioId: string,
  ): Promise<RoadmapScenarioExplanation> {
    const { baseline, dto } = await this.scenarios.loadScenarioForExplain(
      userId,
      roadmapId,
      scenarioId,
    );
    const assumptions = dto.assumptions;
    const { output } = await this.scenarios.simulateInternal(baseline, assumptions);
    const { deltas } = output;
    const titleOf = (id: string) =>
      output.scenario.items.find((i) => i.itemId === id)?.title ??
      output.baseline.items.find((i) => i.itemId === id)?.title ??
      id;
    const delayedLines =
      deltas.delayedMilestones.length > 0
        ? deltas.delayedMilestones
            .map(
              (m) =>
                `- ${m.title}: finish ${m.baselineFinish} -> ${m.scenarioFinish} (${m.shiftWorkingDays >= 0 ? "+" : ""}${m.shiftWorkingDays} working days)`,
            )
            .join("\n")
        : "- (no milestones delayed)";
    const context = [
      `Scenario: ${dto.name}`,
      `Assumptions: capacityChangePercent=${assumptions.capacityChangePercent ?? "unchanged"}, excludedItems=${assumptions.excludeItemIds.length}, delays=${assumptions.delays.length}, addedItems=${assumptions.addedItems.length}.`,
      `Baseline finish: ${deltas.baselineFinish ?? "unscheduled"}`,
      `Scenario finish: ${deltas.scenarioFinish ?? "unscheduled"} (shift ${deltas.finishShiftWorkingDays} working days)`,
      `Critical path changed: ${deltas.criticalPathChanged ? "yes" : "no"}`,
      `Affected dependency edges: ${deltas.affectedDependencyCount}`,
      "Delayed milestones:",
      delayedLines,
      output.scenario.capacityWarnings.length > 0
        ? `Scenario capacity warnings: ${output.scenario.capacityWarnings.join("; ")}`
        : "Scenario capacity warnings: none",
    ].join("\n");

    const systemPrompt = `You explain roadmap scenario simulations to a planner. ${SCENARIO_EXPLAIN_SHAPE}`;
    const userPrompt = [
      "Explain this scenario simulation. Use ONLY the numbers below.",
      "",
      context,
      "",
      "SCENARIO_EXPLAIN_JSON_REQUEST",
    ].join("\n");

    const parsed = await this.runStructured(
      "roadmap-scenario-explain",
      systemPrompt,
      userPrompt,
      roadmapScenarioExplanationSchema,
      2000,
    );
    return {
      summary: `${parsed.summary} ${DISCLAIMER}`.slice(0, 2000),
      tradeoffs: parsed.tradeoffs,
      risks: parsed.risks,
    };
  }
}
