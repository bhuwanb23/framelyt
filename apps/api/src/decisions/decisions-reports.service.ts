import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  renderDecisionReportMarkdown,
  type DecisionReport,
  type PendingReviewItem,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { DecisionsImpactService } from "./decisions-impact.service.js";
import { DecisionsService } from "./decisions.service.js";
import { DecisionsTradeoffService } from "./decisions-tradeoff.service.js";

/**
 * Stage 3.11.21 (part 2): decision reports + pending-review
 * dashboard data. Every fact comes from recorded rows (decisions,
 * revisions, frozen impact reports, applied change requests,
 * detection/drift queues, reviews). Reports are export-only:
 * JSON by default, markdown via ?format=md (download) — nothing is
 * sent anywhere.
 */

function parsePayload(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function parseArray(raw: string): Array<Record<string, unknown>> {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v)
      ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
      : [];
  } catch {
    return [];
  }
}

function base(
  kind: DecisionReport["kind"],
  projectId: string,
  subjectId: string | null,
  title: string,
  sections: DecisionReport["sections"],
  facts: Record<string, unknown>,
): DecisionReport {
  return {
    kind,
    projectId,
    subjectId,
    title,
    generatedAt: new Date().toISOString(),
    sections,
    facts,
  };
}

@Injectable()
export class DecisionsReportsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
    @Inject(DecisionsTradeoffService) private readonly tradeoff: DecisionsTradeoffService,
    @Inject(DecisionsImpactService) private readonly impactSvc: DecisionsImpactService,
  ) {}

  private async loadDecisionProject(userId: string, decisionId: string) {
    const dto = await this.decisions.getDecision(userId, decisionId);
    return dto;
  }

  async decisionRecord(userId: string, decisionId: string): Promise<DecisionReport> {
    const dto = await this.loadDecisionProject(userId, decisionId);
    const [evidenceCount, commentCount, revisionCount] = await Promise.all([
      prisma.decisionEvidence.count({ where: { decisionId } }),
      prisma.decisionComment.count({ where: { decisionId } }),
      prisma.decisionRevision.count({ where: { decisionId } }),
    ]);
    const key = dto.decisionKey ?? dto.id;
    return base(
      "RECORD",
      dto.projectId,
      decisionId,
      `Decision record: ${key}`,
      [
        {
          heading: "Decision",
          lines: [
            `Title: ${dto.title}`,
            `Status: ${dto.status}`,
            `Category: ${dto.category ?? "—"}`,
            `Question: ${dto.question ?? "—"}`,
            `Choice: ${dto.choice ?? "—"}`,
            `Current version: ${dto.version} (${revisionCount} recorded revision(s))`,
          ],
        },
        {
          heading: "Recorded context",
          lines: [
            `Evidence items: ${evidenceCount}`,
            `Comments: ${commentCount}`,
            `Alternatives: ${dto.alternatives?.length ?? 0}`,
          ],
        },
      ],
      { status: dto.status, version: dto.version, evidenceCount, commentCount, revisionCount },
    );
  }

  async comparison(userId: string, decisionId: string): Promise<DecisionReport> {
    const dto = await this.loadDecisionProject(userId, decisionId);
    const out = await this.tradeoff.compare(userId, decisionId, {});
    const byId = new Map(out.alternatives.map((a) => [a.alternativeId, a]));
    return base(
      "COMPARISON",
      dto.projectId,
      decisionId,
      `Alternatives comparison: ${dto.decisionKey ?? dto.id}`,
      [
        {
          heading: "Ranking (weighted score, 0–10)",
          lines: out.ranking.map((id, i) => {
            const alt = byId.get(id);
            return `${i + 1}. ${alt?.title ?? id} — ${alt ? alt.weightedScore.toFixed(2) : "?"}`;
          }),
        },
        {
          heading: "Recommendation draft",
          lines: [
            out.recommendationDraft,
            `Recommended alternative: ${out.recommendedAlternativeId ?? "none"}`,
            `AI assumption scores present: ${out.hasAiAssumptionScores ? "yes" : "no"}`,
          ],
        },
      ],
      { ranking: out.ranking, recommendedAlternativeId: out.recommendedAlternativeId },
    );
  }

  async impact(userId: string, changeRequestId: string): Promise<DecisionReport> {
    const report = await this.impactSvc.getReport(userId, changeRequestId);
    const cr = await prisma.changeRequest.findUnique({
      where: { id: changeRequestId },
      select: { projectId: true },
    });
    if (!cr) throw new NotFoundException("Change request not found");
    const byLevel = new Map<string, number>();
    for (const e of report.nodes) byLevel.set(e.level, (byLevel.get(e.level) ?? 0) + 1);
    return base(
      "IMPACT",
      cr.projectId,
      changeRequestId,
      `Change impact report: ${changeRequestId}`,
      [
        {
          heading: "Affected entities by level",
          lines: [...byLevel.entries()].map(([level, n]) => `${level}: ${n}`),
        },
        {
          heading: "Conflicts",
          lines:
            report.conflicts.length > 0
              ? report.conflicts.map((c) => `${c.viaType}: ${c.reason}`)
              : ["No conflict signals recorded."],
        },
        {
          heading: "Assessment",
          lines: [
            `Generated: ${report.generatedAt}`,
            `Analysis state: frozen at generation time (re-analysis overwrites).`,
          ],
        },
      ],
      { affectedByLevel: Object.fromEntries(byLevel), conflictCount: report.conflicts.length },
    );
  }

  async history(userId: string, decisionId: string): Promise<DecisionReport> {
    const dto = await this.loadDecisionProject(userId, decisionId);
    const history = await this.decisions.getDecisionHistory(userId, decisionId);
    return base(
      "HISTORY",
      dto.projectId,
      decisionId,
      `Decision history: ${dto.decisionKey ?? dto.id}`,
      [
        {
          heading: "Recorded revisions",
          lines:
            history.length > 0
              ? history.map((h) => `v${h.version} — ${h.changeReason ?? "edit"} — ${h.createdAt}`)
              : ["No recorded revisions."],
        },
      ],
      { revisionCount: history.length, versions: history.map((h) => h.version) },
    );
  }

  async scopeChange(userId: string, projectId: string): Promise<DecisionReport> {
    await this.authz.assertProjectAccess(userId, projectId);
    const applied = await prisma.changeRequest.findMany({
      where: { projectId, status: "APPLIED" },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, title: true, operationsJson: true, updatedAt: true },
    });
    const reqs = await prisma.productEntity.findMany({
      where: { projectId, type: "REQUIREMENT", status: { not: "ARCHIVED" } },
      select: { payloadJson: true },
      take: 2000,
    });
    const outOfScope = reqs.filter(
      (r) => parsePayload(r.payloadJson).scope === "OUT_OF_SCOPE",
    ).length;
    return base(
      "SCOPE_CHANGE",
      projectId,
      null,
      "Scope change summary",
      [
        {
          heading: "Applied changes",
          lines:
            applied.length > 0
              ? applied.map((cr) => {
                  const ops = parseArray(cr.operationsJson);
                  return `${cr.title} — ${ops.length} operation(s) — applied ${cr.updatedAt.toISOString()}`;
                })
              : ["No applied change requests recorded."],
        },
        {
          heading: "Current scope",
          lines: [`Requirements currently OUT_OF_SCOPE: ${outOfScope}`],
        },
      ],
      { appliedCount: applied.length, outOfScopeRequirements: outOfScope },
    );
  }

  async roadmapImpact(userId: string, projectId: string): Promise<DecisionReport> {
    await this.authz.assertProjectAccess(userId, projectId);
    const excluded = await prisma.driftFinding.findMany({
      where: { projectId, kind: "EXCLUDED_ITEM_IN_ROADMAP" },
      orderBy: { detectedAt: "desc" },
      take: 50,
      select: { summary: true, status: true },
    });
    const simCount = await prisma.changeSimulation.count({ where: { projectId } });
    const applied = await prisma.changeRequest.findMany({
      where: { projectId, status: "APPLIED" },
      select: { operationsJson: true },
      take: 200,
    });
    let roadmapOps = 0;
    for (const cr of applied) {
      for (const op of parseArray(cr.operationsJson)) {
        if (op.kind === "UPDATE" || op.kind === "DEFER" || op.kind === "CANCEL") roadmapOps++;
      }
    }
    return base(
      "ROADMAP_IMPACT",
      projectId,
      null,
      "Roadmap impact summary",
      [
        {
          heading: "Excluded items still in roadmap (drift)",
          lines:
            excluded.length > 0
              ? excluded.map((f) => `[${f.status}] ${f.summary}`)
              : ["No excluded-item drift findings recorded."],
        },
        {
          heading: "Recorded roadmap-affecting activity",
          lines: [
            `Applied change operations (all kinds): ${roadmapOps}`,
            `Recorded simulations: ${simCount}`,
          ],
        },
      ],
      { excludedFindings: excluded.length, simulations: simCount, appliedOperations: roadmapOps },
    );
  }

  async digest(userId: string, projectId: string, days = 7): Promise<DecisionReport> {
    await this.authz.assertProjectAccess(userId, projectId);
    const windowDays = Math.min(Math.max(Math.trunc(days) || 7, 1), 30);
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const [created, updated, crGroups, openDetections, driftGroups, pendingReviews] =
      await Promise.all([
        prisma.productEntity.count({
          where: { projectId, type: "DECISION", createdAt: { gte: since } },
        }),
        prisma.productEntity.count({
          where: { projectId, type: "DECISION", updatedAt: { gte: since } },
        }),
        prisma.changeRequest.groupBy({
          by: ["status"],
          where: { projectId },
          _count: { _all: true },
        }),
        prisma.changeDetection.count({ where: { projectId, status: "OPEN" } }),
        prisma.driftFinding.groupBy({
          by: ["kind"],
          where: { projectId, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
          _count: { _all: true },
        }),
        prisma.decisionReview.count({ where: { projectId, status: "PENDING" } }),
      ]);
    return base(
      "DIGEST",
      projectId,
      null,
      `Decision digest (last ${windowDays} day(s))`,
      [
        {
          heading: "Decision activity",
          lines: [
            `Decisions created: ${created}`,
            `Decisions updated: ${updated}`,
            `Pending reviews: ${pendingReviews}`,
          ],
        },
        {
          heading: "Change requests by status",
          lines:
            crGroups.length > 0
              ? crGroups.map((g) => `${g.status}: ${g._count._all}`)
              : ["No change requests recorded."],
        },
        {
          heading: "Queues needing attention",
          lines: [
            `Open change detections: ${openDetections}`,
            ...driftGroups.map((g) => `Drift ${g.kind}: ${g._count._all}`),
          ],
        },
      ],
      {
        windowDays,
        created,
        updated,
        pendingReviews,
        openDetections,
        changeRequestsByStatus: Object.fromEntries(crGroups.map((g) => [g.status, g._count._all])),
        driftOpenByKind: Object.fromEntries(driftGroups.map((g) => [g.kind, g._count._all])),
      },
    );
  }

  async pendingReview(userId: string, projectId: string): Promise<PendingReviewItem[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION", status: { not: "ARCHIVED" } },
      select: { id: true, title: true, payloadJson: true },
      take: 1000,
    });
    const pending = await prisma.decisionReview.groupBy({
      by: ["decisionId"],
      where: { projectId, status: "PENDING" },
      _count: { _all: true },
    });
    const pendingById = new Map(pending.map((p) => [p.decisionId, p._count._all]));
    const items: PendingReviewItem[] = [];
    for (const row of rows) {
      const p = parsePayload(row.payloadJson);
      const status = typeof p.lifecycleStatus === "string" ? p.lifecycleStatus : "DRAFT";
      const pendingCount = pendingById.get(row.id) ?? 0;
      const awaiting = status === "PROPOSED" || status === "IN_REVIEW";
      if (!awaiting && pendingCount === 0) continue;
      items.push({
        decisionId: row.id,
        decisionKey: typeof p.decisionKey === "string" ? p.decisionKey : null,
        title: row.title,
        status,
        reviewerId: typeof p.reviewerId === "string" ? p.reviewerId : null,
        reviewDueAt: typeof p.reviewDueAt === "string" ? p.reviewDueAt : null,
        pendingReviewCount: pendingCount,
      });
    }
    return items;
  }

  /** Export-only distribution: markdown rendering, never sent. */
  markdown(report: DecisionReport): string {
    return renderDecisionReportMarkdown(report);
  }
}
