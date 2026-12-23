import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  extractDecisionsOutputSchema,
  type ConfirmDecisionCaptureInput,
  type ConfirmDecisionCaptureResult,
  type ExtractDecisionsInput,
  type ExtractDecisionsOutput,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { DecisionsService } from "./decisions.service.js";

/**
 * Stage 3.11.4 capture: extract candidate decisions from source
 * text with conservative classification, then confirm only
 * explicit/proposed decisions into drafts (with provenance).
 * Recommendations, assumptions, and unresolved discussion are
 * returned as skipped with reasons — never silently promoted.
 */

const EXTRACT_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "candidates": [
    {
      "title": "short decision title",
      "question": "the question being decided",
      "choice": "the choice that was made or proposed",
      "rationale": "recorded reasoning, if any",
      "classification": "EXPLICIT_DECISION",
      "confidence": 0.9,
      "alternativeTitles": ["option that was considered"],
      "evidenceTitles": ["supporting evidence mentioned"],
      "relatedEntityIds": []
    }
  ]
}
Rules: classify every candidate as EXPLICIT_DECISION (clearly decided: "we decided", "going with", past-tense commitment), PROPOSED_DECISION (a concrete proposal put forward for a decision, with a named choice and an owner or next step), RECOMMENDATION (advice or a suggestion to explore later, with no commitment, owner, or next step — phrases like "someone suggested", "worth exploring", "no commitment yet"), ASSUMPTION (a taken-for-granted premise nobody verified), or UNRESOLVED_DISCUSSION (an open question with no leaning). A recommendation, proposal, or assumption must NEVER be labeled EXPLICIT_DECISION. When in doubt between PROPOSED_DECISION and RECOMMENDATION, choose RECOMMENDATION. relatedEntityIds may ONLY contain ids from the existing-entity list provided; use [] otherwise. Keep at most 10 candidates.`;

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
export class DecisionsCaptureService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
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

  async extract(
    userId: string,
    projectId: string,
    input: ExtractDecisionsInput,
  ): Promise<ExtractDecisionsOutput> {
    await this.authz.assertProjectAccess(userId, projectId);
    const existing = await prisma.productEntity.findMany({
      where: { projectId, type: { in: ["DECISION", "REQUIREMENT", "GOAL"] } },
      select: { id: true, title: true, type: true },
      take: 40,
    });
    const contextLines =
      existing.length > 0
        ? existing.map((e) => `- [${e.id}] (${e.type}) ${e.title}`).join("\n")
        : "(none)";
    const userPrompt = [
      `Source kind: ${input.source}${input.sourceRef ? ` (${input.sourceRef})` : ""}`,
      `Existing project entities (use these ids for relatedEntityIds, or []):\n${contextLines}`,
      `Source text:\n${input.sourceText}`,
      "Extract candidate decisions from the source text above. DECISION_EXTRACT_JSON_REQUEST",
    ].join("\n\n");
    return this.runStructured(
      "decision-extract",
      EXTRACT_SHAPE,
      userPrompt,
      extractDecisionsOutputSchema,
      2500,
    );
  }

  async confirm(
    userId: string,
    projectId: string,
    input: ConfirmDecisionCaptureInput,
  ): Promise<ConfirmDecisionCaptureResult> {
    const created = [];
    const skipped: ConfirmDecisionCaptureResult["skipped"] = [];
    for (const [i, c] of input.candidates.entries()) {
      if (c.classification !== "EXPLICIT_DECISION" && c.classification !== "PROPOSED_DECISION") {
        skipped.push({
          title: c.title,
          classification: c.classification,
          reason: `Classification ${c.classification} is not confirmable as a decision draft`,
        });
        continue;
      }
      const alternatives = (c.alternativeTitles ?? []).map((title, j) => ({
        id: `alt-${i + 1}-${j + 1}`,
        title,
      }));
      const selected = alternatives.find((a) => a.title === c.choice);
      created.push(
        await this.decisions.createDecision(userId, projectId, {
          title: c.title,
          question: c.question,
          choice: c.choice,
          rationale: c.rationale,
          alternatives,
          selectedAlternativeId: selected?.id ?? null,
          captureSource: input.source,
          captureClassification: c.classification,
          captureSourceRef: input.sourceRef,
        }),
      );
    }
    return { created, skipped };
  }
}
