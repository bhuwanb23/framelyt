import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import {
  roadmapAgentPlannedCallSchema,
  type RoadmapAgentPlanInput,
  type RoadmapAgentPlanOutput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { RoadmapsService } from "./roadmaps.service.js";

/**
 * Stage 3.9.15 plan drafting: the model returns UNEXECUTED tool calls
 * for a human/agent to review and run one by one. Planning never
 * writes canonical data (executed: false is enforced server-side);
 * the model's only job is sequencing the registry tools sensibly.
 */

const AGENT_PLAN_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "calls": [
    { "tool": "roadmap.read", "input": {}, "rationale": "why this step comes first" }
  ]
}
Rules: use ONLY these tools, in this order-friendly sequence: roadmap.read, roadmap.create_draft, roadmap.add_item, roadmap.propose_update, roadmap.analyze_dependencies, roadmap.calculate_schedule, roadmap.simulate, roadmap.compare_scenarios, roadmap.analyze_risks, roadmap.request_review. Prefer roadmap.propose_update for any change to existing items (it writes nothing). Keep at most 10 calls. Each input must be a JSON object matching that tool's inputs.`;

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

const planPayloadSchema = z
  .object({ calls: z.array(roadmapAgentPlannedCallSchema).max(10) })
  .strict();

@Injectable()
export class RoadmapsAgentAiService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(RoadmapsService) private readonly roadmaps: RoadmapsService,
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

  async plan(
    userId: string,
    roadmapId: string,
    input: RoadmapAgentPlanInput,
  ): Promise<RoadmapAgentPlanOutput> {
    const roadmap = await this.roadmaps.getRoadmap(userId, roadmapId);
    const userPrompt = [
      `Roadmap: "${roadmap.title}" (id ${roadmap.id})`,
      `User request: ${input.prompt}`,
      "Draft the tool calls to fulfil this request. Do not execute anything.",
      "AGENT_PLAN_JSON_REQUEST",
    ].join("\n");
    const payload = await this.runStructured(
      "roadmap-agent-plan",
      AGENT_PLAN_SHAPE,
      userPrompt,
      planPayloadSchema,
      1500,
    );
    return { roadmapId, calls: payload.calls, executed: false };
  }
}
