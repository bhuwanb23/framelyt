import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  decisionAnalysisSchema,
  type DecisionAnalysis,
  type ExplainDecisionInput,
  type ExplainDecisionResult,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { DecisionsService } from "./decisions.service.js";

/**
 * Stage 3.11.6 AI decision analysis: explain a recorded decision
 * from its own rationale, evidence, linked entities, and revision
 * history. `rationaleRecorded` is computed from the record itself;
 * when nothing was recorded the rationale summary is forced to null.
 */

const EXPLAIN_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "summary": "plain-language explanation of what was decided and why, grounded only in the recorded context below",
  "rationaleSummary": "short summary of the recorded rationale, or null if none was recorded",
  "supportingEvidence": ["titles of recorded evidence that supports the choice"],
  "recordedAssumptions": ["assumptions recorded on the decision"],
  "unresolvedQuestions": ["open questions visible in the recorded context"],
  "affectedEntities": ["titles of linked/related project entities"],
  "historicalContext": ["history facts: revisions, supersession, prior related decisions"],
  "strategicAlignment": "how the decision aligns with recorded goals/strategy, or null if not recorded"
}
Rules: use ONLY the recorded context provided. Never invent rationale, evidence, or alignment that is not in the context. If the recorded rationale is empty, set rationaleSummary to null. Cite evidence by its recorded title.`;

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
export class DecisionsAnalysisService {
  constructor(
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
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

  async explain(
    userId: string,
    decisionId: string,
    input: ExplainDecisionInput,
  ): Promise<ExplainDecisionResult> {
    const dto = await this.decisions.getDecision(userId, decisionId);

    const [evidence, links, revisionCount] = await Promise.all([
      prisma.decisionEvidence.findMany({
        where: { decisionId },
        select: { title: true, kind: true, stance: true, summary: true },
        orderBy: { createdAt: "asc" },
        take: 20,
      }),
      prisma.relationship.findMany({
        where: { OR: [{ sourceId: decisionId }, { targetId: decisionId }] },
        select: { sourceId: true, targetId: true, type: true },
        take: 20,
      }),
      prisma.decisionRevision.count({ where: { decisionId } }),
    ]);

    const linkedIds = [...new Set(links.flatMap((l) => [l.sourceId, l.targetId]))].filter(
      (id) => id !== decisionId,
    );
    const linkedEntities =
      linkedIds.length > 0
        ? await prisma.productEntity.findMany({
            where: { id: { in: linkedIds } },
            select: { id: true, title: true, type: true },
            take: 20,
          })
        : [];
    const titleOf = (id: string) => linkedEntities.find((e) => e.id === id)?.title ?? id;

    const rationaleRecorded = Boolean(
      dto.rationale?.trim() || dto.rationaleSections?.whySelected?.trim(),
    );

    const context = [
      `Decision: ${dto.decisionKey ?? dto.id} — ${dto.title}`,
      `Status: ${dto.status}${dto.category ? ` · Category: ${dto.category}` : ""}`,
      `Question: ${dto.question ?? "(not recorded)"}`,
      `Choice: ${dto.choice ?? "(not recorded)"}`,
      `Recorded rationale: ${dto.rationale?.trim() ? dto.rationale : "(none recorded)"}`,
      dto.rationaleSections?.whySelected
        ? `Why selected: ${dto.rationaleSections.whySelected}`
        : "Why selected: (none recorded)",
      dto.rationaleSections?.problem
        ? `Problem: ${dto.rationaleSections.problem}`
        : "Problem: (none recorded)",
      `Recorded assumptions: ${dto.assumptions.length > 0 ? dto.assumptions.join("; ") : "(none recorded)"}`,
      `Alternatives considered: ${dto.alternatives.map((a) => a.title).join("; ") || "(none recorded)"}`,
      `Evidence (${evidence.length}): ${
        evidence.length > 0
          ? evidence.map((e) => `${e.title} [${e.kind}/${e.stance}]`).join("; ")
          : "(none recorded)"
      }`,
      `Linked entities: ${
        links.length > 0
          ? links.map((l) => `${titleOf(l.sourceId)} —${l.type}→ ${titleOf(l.targetId)}`).join("; ")
          : "(none recorded)"
      }`,
      `Superseded by: ${dto.supersededByDecisionId ?? "(nothing)"}; supersedes: ${dto.supersedesDecisionIds.length > 0 ? dto.supersedesDecisionIds.join(", ") : "(nothing)"}`,
      `Revision history: ${revisionCount} revision(s) recorded`,
      dto.capture
        ? `Captured from: ${dto.capture.source} (${dto.capture.classification})`
        : "Capture provenance: created manually",
    ].join("\n");

    const userPrompt = [
      `Recorded decision context:\n${context}`,
      ...(input.question ? [`User question: ${input.question}`] : []),
      "Explain this decision from the recorded context above. DECISION_EXPLAIN_JSON_REQUEST",
    ].join("\n\n");

    const analysis: DecisionAnalysis = await this.runStructured(
      "decision-explain",
      EXPLAIN_SHAPE,
      userPrompt,
      decisionAnalysisSchema,
      2500,
    );

    return {
      ...analysis,
      rationaleSummary: rationaleRecorded ? analysis.rationaleSummary : null,
      decisionId: dto.id,
      decisionKey: dto.decisionKey,
      rationaleRecorded,
    };
  }
}
