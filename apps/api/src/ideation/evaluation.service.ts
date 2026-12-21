import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  DEFAULT_COMPARISON_CRITERIA,
  IDEATION_EVENT,
  rankConcepts,
  type CompareInput,
  type Evaluation,
  type EvaluationFinding,
  type OverrideScoreInput,
  type PriorityInput,
  type PriorityRanking,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { IdeationAiService } from "./ideation-ai.service.js";
import { toConceptDto, toEvaluationDto } from "./ideation.mappers.js";

/** Prisma Json columns may hand back a parsed array or a JSON string; normalize both. */
function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: { action, entity, entityId, workspaceId, actorId, metadata: JSON.stringify(metadata) },
  });
}

/**
 * Deterministic Challenge Mode checks (3.7.9): structural gaps a reviewer
 * should see before any AI opinion. Merged with AI findings server-side and
 * deduped by title (deterministic wins ties — it is reproducible).
 */
export function deterministicChallengeFindings(concept: {
  targetUsers: string;
  valueProposition: string;
  differentiation: string;
  capabilities: string[];
  risks: string[];
  openQuestions: string[];
  evidenceCount: number;
}): EvaluationFinding[] {
  const findings: EvaluationFinding[] = [];
  const add = (title: string, detail: string, severity: EvaluationFinding["severity"]) =>
    findings.push({ title, detail, severity, source: "DETERMINISTIC" });
  if (!concept.targetUsers.trim())
    add(
      "No target users named",
      "The concept does not say who it serves; every later decision needs this.",
      "HIGH",
    );
  if (!concept.valueProposition.trim())
    add(
      "Missing value proposition",
      "No stated core benefit — users cannot tell why this beats the workaround.",
      "HIGH",
    );
  if (!concept.differentiation.trim())
    add(
      "No differentiation stated",
      "Nothing says why this concept over the alternatives or the status quo.",
      "MEDIUM",
    );
  if (concept.capabilities.length === 0)
    add(
      "No key capabilities",
      "The concept lists no capabilities; feasibility cannot be judged yet.",
      "MEDIUM",
    );
  if (concept.risks.length === 0)
    add(
      "No risks recorded",
      "A concept with no recorded risks usually means risks were not thought through.",
      "MEDIUM",
    );
  if (concept.openQuestions.length === 0)
    add(
      "No open questions",
      "Recording what is unknown is the cheapest way to focus validation.",
      "LOW",
    );
  if (concept.evidenceCount === 0)
    add(
      "No evidence attached",
      "No research, entity, or source evidence backs this concept yet (3.7.15).",
      "MEDIUM",
    );
  return findings;
}

/**
 * Stage 3.7.9–3.7.11: evaluations and prioritization. Challenge findings and
 * comparison scores are candidates with provenance (`source`, AI vs human
 * override), never verdicts. Priorities are computed deterministically from
 * transparent inputs — the model never ranks.
 */
@Injectable()
export class EvaluationService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(IdeationAiService) private readonly ai: IdeationAiService,
  ) {}

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "evaluate concepts");
    return { row, project, concept: toConceptDto(row as never) };
  }

  /** 3.7.9 Challenge Mode: deterministic checks + AI critique merged, persisted as Evaluation. */
  async runChallenge(userId: string, conceptId: string): Promise<Evaluation> {
    const { concept, project } = await this.loadConcept(userId, conceptId, true);
    const deterministic = deterministicChallengeFindings({
      targetUsers: concept.targetUsers,
      valueProposition: concept.valueProposition,
      differentiation: concept.differentiation,
      capabilities: concept.capabilities,
      risks: concept.risks,
      openQuestions: concept.openQuestions,
      evidenceCount: concept.evidence.length,
    });
    const aiOut = await this.ai.challengePreview(concept);
    const seen = new Set(deterministic.map((f) => f.title.toLowerCase()));
    const findings = [
      ...deterministic,
      ...aiOut.findings
        .filter((f) => !seen.has(f.title.toLowerCase()))
        .map((f) => ({ ...f, source: "AI" as const })),
    ].slice(0, 40);
    const row = await prisma.evaluation.create({
      data: {
        conceptId: concept.id,
        kind: "CHALLENGE",
        criteria: JSON.stringify([]),
        findings: JSON.stringify(findings),
        scores: JSON.stringify([]),
        summary: aiOut.summary || "Challenge run — review findings before acting.",
        createdById: userId,
      },
    });
    await writeAudit(
      userId,
      IDEATION_EVENT.conceptEvaluated,
      "concept",
      concept.id,
      project.workspaceId,
      {
        evaluationId: row.id,
        conceptId: concept.id,
        kind: "CHALLENGE",
        findings: findings.length,
      },
    );
    return toEvaluationDto(row as never);
  }

  /** 3.7.10 comparison: one scored Evaluation per concept against shared criteria. */
  async runComparison(userId: string, ideaId: string, input: CompareInput): Promise<Evaluation[]> {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    this.authz.assertRole(role, "member", "evaluate concepts");
    const rows = await prisma.concept.findMany({ where: { id: { in: input.conceptIds } } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = input.conceptIds.map((id) => byId.get(id)).filter(Boolean);
    if (ordered.length !== input.conceptIds.length || ordered.length < 2) {
      throw new BadRequestException("All compared concepts must belong to this idea");
    }
    if (ordered.some((r) => r!.ideaId !== idea.id)) {
      throw new BadRequestException("All compared concepts must belong to this idea");
    }
    const criteria = input.criteria ?? [...DEFAULT_COMPARISON_CRITERIA];
    const concepts = ordered.map((r) => toConceptDto(r as never));
    const out = await this.ai.comparePreview(concepts, criteria);
    const rowByConcept = new Map(out.rows.map((r) => [r.conceptId, r.scores]));
    const created: Evaluation[] = [];
    for (const concept of concepts) {
      const scores = (rowByConcept.get(concept.id) ?? []).map((s) => ({
        criterion: s.criterion,
        aiScore: s.aiScore,
        humanScore: null,
        rationale: s.rationale,
      }));
      const row = await prisma.evaluation.create({
        data: {
          conceptId: concept.id,
          kind: "COMPARISON",
          criteria: JSON.stringify(criteria),
          findings: JSON.stringify([]),
          scores: JSON.stringify(scores),
          summary: `Compared on ${criteria.length} criteria (AI scores, human-overridable).`,
          createdById: userId,
        },
      });
      created.push(toEvaluationDto(row as never));
      await writeAudit(
        userId,
        IDEATION_EVENT.conceptEvaluated,
        "concept",
        concept.id,
        project.workspaceId,
        {
          evaluationId: row.id,
          conceptId: concept.id,
          kind: "COMPARISON",
          criteria: criteria.length,
        },
      );
    }
    return created;
  }

  /** Human override of one AI score (3.7.10): updates the stored comparison row in place. */
  async overrideScore(
    userId: string,
    evaluationId: string,
    input: OverrideScoreInput,
  ): Promise<Evaluation> {
    const row = await prisma.evaluation.findUnique({ where: { id: evaluationId } });
    if (!row || row.kind !== "COMPARISON") throw new NotFoundException("Comparison not found");
    await this.loadConcept(userId, row.conceptId, true);
    const scores = (asArray(row.scores) as Evaluation["scores"]).map((s) =>
      s.criterion === input.criterion
        ? { ...s, humanScore: input.humanScore, rationale: input.rationale || s.rationale }
        : s,
    );
    if (!scores.some((s) => s.criterion === input.criterion)) {
      throw new BadRequestException("Criterion is not part of this comparison");
    }
    const updated = await prisma.evaluation.update({
      where: { id: row.id },
      data: { scores: JSON.stringify(scores) },
    });
    return toEvaluationDto(updated as never);
  }

  async listEvaluations(userId: string, conceptId: string, kind?: string): Promise<Evaluation[]> {
    await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.evaluation.findMany({
      where: { conceptId, ...(kind ? { kind } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((r) => toEvaluationDto(r as never));
  }

  /** 3.7.11 evidence-aware prioritization: deterministic inputs → shared ranker. */
  async priorities(userId: string, ideaId: string): Promise<PriorityRanking[]> {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    await this.authz.assertProjectAccess(userId, idea.projectId);
    const concepts = await prisma.concept.findMany({ where: { ideaId: idea.id } });
    const inputs: PriorityInput[] = [];
    for (const row of concepts) {
      const concept = toConceptDto(row as never);
      const [latestComparison, hypothesisCounts, experimentCount] = await Promise.all([
        prisma.evaluation.findFirst({
          where: { conceptId: concept.id, kind: "COMPARISON" },
          orderBy: { createdAt: "desc" },
        }),
        prisma.hypothesis.groupBy({
          by: ["status"],
          where: { conceptId: concept.id },
          _count: { _all: true },
        }),
        prisma.experiment.count({
          where: { conceptId: concept.id, status: "COMPLETED" },
        }),
      ]);
      let meanScore: number | null = null;
      if (latestComparison) {
        const scores = asArray(latestComparison.scores) as Evaluation["scores"];
        const effective = scores
          .map((s) => s.humanScore ?? s.aiScore)
          .filter((v): v is number => v !== null);
        meanScore =
          effective.length > 0 ? effective.reduce((a, b) => a + b, 0) / effective.length : null;
      }
      const validated = hypothesisCounts.find((g) => g.status === "VALIDATED")?._count._all ?? 0;
      const open = hypothesisCounts
        .filter((g) => g.status === "OPEN" || g.status === "TESTING")
        .reduce((sum, g) => sum + g._count._all, 0);
      inputs.push({
        conceptId: concept.id,
        title: concept.title,
        meanScore,
        openRisks: concept.risks.length,
        openQuestions: concept.openQuestions.length,
        evidenceCount: concept.evidence.length,
        validatedHypotheses: validated,
        openHypotheses: open,
        completedExperiments: experimentCount,
      });
    }
    return rankConcepts(inputs);
  }
}
