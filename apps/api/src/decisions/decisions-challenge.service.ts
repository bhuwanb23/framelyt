import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  decisionChallengeSchema,
  type ChallengeDecisionInput,
  type ChallengeDecisionResult,
  type DecisionChallenge,
  type DecisionChallengeMode,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { DecisionsService } from "./decisions.service.js";

/**
 * Stage 3.11.9 AI challenge engine: critique a recorded decision in
 * a chosen mode, grounded in its recorded assumptions, evidence,
 * alternatives, and rationale completeness. Writes nothing.
 */

const MODE_INSTRUCTIONS: Record<DecisionChallengeMode, string> = {
  CONSTRUCTIVE:
    "Mode CONSTRUCTIVE: balanced review — name the weakest points but pair each with a practical strengthening step.",
  ADVERSARIAL:
    "Mode ADVERSARIAL: strongest possible case against this choice — assume it fails and explain the most likely failure story.",
  TECHNICAL:
    "Mode TECHNICAL: focus on feasibility, security responsibilities, maintenance burden, and operational risk.",
  CUSTOMER_VALUE:
    "Mode CUSTOMER_VALUE: focus on whether this serves the recorded customer problem and what user-facing downside is unexamined.",
  BUSINESS_RISK:
    "Mode BUSINESS_RISK: focus on cost assumptions, opportunity cost, reversibility, and downstream business consequences.",
};

const CHALLENGE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "summary": "one-paragraph verdict on the decision's weakest points",
  "challenges": [
    {
      "dimension": "unsupported assumption | weak evidence | unconsidered alternative | security | maintenance | cost | reversibility | ...",
      "severity": "LOW | MEDIUM | HIGH",
      "challenge": "the specific weakness, tied to what is (or is not) recorded",
      "evidenceBasis": "recorded evidence/assumption it rests on, or null if the gap itself is the basis",
      "suggestedMitigation": "actionable next step, or null"
    }
  ],
  "strongestObjection": "the single strongest objection, or null"
}
Rules: ground every challenge in the recorded context. Missing evidence, unrecorded alternatives, and unsupported assumptions are valid challenges — say what is missing rather than inventing facts. Keep at most 10 challenges, ordered strongest first.`;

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

@Injectable()
export class DecisionsChallengeService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
  ) {}

  private async runStructured<T>(
    label: string,
    systemPrompt: string,
    userPrompt: string,
    sch: StructuredSchema<T>,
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
      const parsed = sch.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
    }
    throw new Error(`${label} failed after repair rounds`);
  }

  async challenge(
    userId: string,
    decisionId: string,
    input: ChallengeDecisionInput,
  ): Promise<ChallengeDecisionResult> {
    const dto = await this.decisions.getDecision(userId, decisionId);
    const evidence = await prisma.decisionEvidence.findMany({
      where: { decisionId },
      select: { title: true, kind: true, stance: true },
      orderBy: { createdAt: "asc" },
      take: 20,
    });

    const context = [
      `Decision: ${dto.decisionKey ?? dto.id} — ${dto.title}`,
      `Status: ${dto.status}${dto.category ? ` · Category: ${dto.category}` : ""}`,
      `Question: ${dto.question ?? "(not recorded)"}`,
      `Choice: ${dto.choice ?? "(not recorded)"}`,
      `Recorded rationale: ${dto.rationale.trim() ? dto.rationale : "(none recorded)"}`,
      dto.rationaleSections?.whySelected
        ? `Why selected: ${dto.rationaleSections.whySelected}`
        : "Why selected: (none recorded)",
      `Recorded assumptions: ${dto.assumptions.length > 0 ? dto.assumptions.join("; ") : "(none recorded)"}`,
      `Alternatives considered: ${dto.alternatives.map((a) => a.title).join("; ") || "(none recorded)"}`,
      `Selected alternative: ${dto.selectedAlternativeId ?? "(none recorded)"}`,
      `Evidence (${evidence.length}): ${
        evidence.length > 0
          ? evidence.map((e) => `${e.title} [${e.kind}/${e.stance}]`).join("; ")
          : "(none recorded)"
      }`,
      `Review conditions: ${dto.reviewConditions.join("; ") || "(none recorded)"}`,
      `Superseded by: ${dto.supersededByDecisionId ?? "(nothing)"}`,
    ].join("\n");

    const userPrompt = [
      `Recorded decision context:\n${context}`,
      MODE_INSTRUCTIONS[input.mode],
      ...(input.focus ? [`Focus: ${input.focus}`] : []),
      "Critique this decision from the recorded context above. DECISION_CHALLENGE_JSON_REQUEST",
    ].join("\n\n");

    const critique: DecisionChallenge = await this.runStructured(
      "decision-challenge",
      CHALLENGE_SHAPE,
      userPrompt,
      decisionChallengeSchema,
      2500,
    );

    return {
      ...critique,
      decisionId: dto.id,
      decisionKey: dto.decisionKey,
      mode: input.mode,
    };
  }
}
