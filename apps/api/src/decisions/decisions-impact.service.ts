import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  traverseImpact,
  type AnalyzeImpactInput,
  type ImpactAnalysisReport,
  type ImpactEdge,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";
import { delimitUntrusted, UNTRUSTED_DATA_GUIDANCE } from "./decisions-prompt.js";
import { TasksService } from "../tasks/tasks.service.js";
import { notifyDecisionUsers } from "./decisions-notify.js";

/**
 * Stage 3.11.14 cross-studio impact analysis: deterministic
 * traversal over the project relationship graph (Wave B1 engine)
 * plus an AI POTENTIAL pass. Persists the frozen impactAssessment
 * summary on the change request and the full report alongside it.
 * Re-analysis overwrites both (the assessment is a snapshot of the
 * graph at analysis time; `assessedAt` records when).
 */

const IMPACT_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "potentialEntityIds": ["ids from the candidate list that may be affected even though no recorded relationship links them"],
  "rationale": "one-sentence justification grounded only in the change description and candidate titles"
}
Rules: only ids from the candidate list. Empty array when nothing plausibly connects. These are POTENTIAL impacts requiring human review, never confirmed effects.`;

const potentialPassSchema = {
  safeParse(data: unknown) {
    const obj =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : null;
    if (!obj || !Array.isArray(obj.potentialEntityIds)) {
      return {
        success: false as const,
        error: { issues: [{ path: ["potentialEntityIds"], message: "expected array" }] },
      };
    }
    const ids = obj.potentialEntityIds.filter((v): v is string => typeof v === "string");
    return {
      success: true as const,
      data: {
        potentialEntityIds: ids,
        rationale: typeof obj.rationale === "string" ? obj.rationale : "",
      },
    };
  },
};

type ChangeRow = {
  id: string;
  projectId: string;
  status: string;
  title: string;
  reason: string;
  initiatingDecisionId: string | null;
  targetEntityIdsJson: string;
  operationsJson: string;
  version: number;
  impactReportJson: string | null;
  requesterId: string;
  reviewerId: string | null;
};

function parseArray(raw: string): unknown[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

@Injectable()
export class DecisionsImpactService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  private async loadRow(crId: string, userId: string, write: boolean) {
    const row = await prisma.changeRequest.findUnique({ where: { id: crId } });
    if (!row) throw new NotFoundException("Change request not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "analyze change impact");
    return row as unknown as ChangeRow;
  }

  private async runPotentialPass(
    context: string,
    candidates: Array<{ id: string; type: string; title: string }>,
  ): Promise<{ potentialEntityIds: string[]; rationale: string }> {
    const candidateLines = candidates
      .map((c) => `Candidate: ${c.id} — ${c.type} "${c.title.slice(0, 120)}"`)
      .join("\n");
    const userPrompt = [
      IMPACT_SHAPE,
      UNTRUSTED_DATA_GUIDANCE,
      delimitUntrusted(
        "CHANGE_FACTS",
        [
          "Change description:",
          context.slice(0, 3000),
          "",
          "Candidate entities not reached by recorded relationships:",
          candidateLines || "(none)",
        ].join("\n"),
      ),
      "",
      "DECISION_IMPACT_JSON_REQUEST",
    ].join("\n");
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      let data: unknown;
      try {
        const result = await this.ai.generateStructured({
          maxTokens: 600,
          messages: [
            {
              role: "system",
              content:
                "You flag potentially affected product artifacts for human review. Ground every flag in the change description and candidate titles only.",
            },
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
        if (attempt >= 2) return { potentialEntityIds: [], rationale: "AI pass unavailable" };
        feedback = [
          "Previous reply was not usable. Return ONLY the JSON object matching the shape.",
        ];
        continue;
      }
      const parsed = potentialPassSchema.safeParse(data);
      if (parsed.success) return parsed.data;
      feedback = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    }
    return { potentialEntityIds: [], rationale: "AI pass failed validation" };
  }

  async analyze(
    userId: string,
    crId: string,
    input: AnalyzeImpactInput,
  ): Promise<ImpactAnalysisReport> {
    const row = await this.loadRow(crId, userId, true);
    const operations = parseArray(row.operationsJson) as Array<Record<string, unknown>>;
    const explicitTargets = parseArray(row.targetEntityIdsJson).filter(
      (v): v is string => typeof v === "string",
    );
    const operationTargets = operations
      .map((op) => op.targetEntityId)
      .filter((v): v is string => typeof v === "string");
    const roots = [
      ...new Set([
        ...explicitTargets,
        ...operationTargets,
        ...(row.initiatingDecisionId ? [row.initiatingDecisionId] : []),
      ]),
    ];
    if (roots.length === 0) {
      throw new BadRequestException(
        "Change request has no target entities to analyze. Set targetEntityIds or operation targets first.",
      );
    }

    const entityRows = await prisma.productEntity.findMany({
      where: { projectId: row.projectId },
      select: { id: true, type: true, title: true },
      take: 5000,
    });
    const projectEntityIds = entityRows.map((e) => e.id);
    const relRows =
      projectEntityIds.length > 0
        ? await prisma.relationship.findMany({
            where: { sourceId: { in: projectEntityIds } },
            select: { sourceId: true, targetId: true, type: true, verificationStatus: true },
            take: 5000,
          })
        : [];
    const entityInfo = new Map(entityRows.map((e) => [e.id, { type: e.type, title: e.title }]));
    const edges: ImpactEdge[] = relRows.map((r) => ({
      sourceId: r.sourceId,
      targetId: r.targetId,
      type: r.type,
      verificationStatus: r.verificationStatus,
    }));

    const deterministic = traverseImpact({
      roots,
      edges,
      confirmedIds: explicitTargets,
      entityInfo,
    });

    // AI POTENTIAL pass over entities the graph did not reach.
    const reached = new Set([...roots, ...deterministic.nodes.map((n) => n.entityId)]);
    const candidates = entityRows
      .filter((e) => !reached.has(e.id))
      .slice(0, 60)
      .map((e) => ({ id: e.id, type: e.type, title: e.title }));
    const context = [
      `Change request: ${row.title}`,
      `Reason: ${row.reason}`,
      input.hint ? `Analyst hint: ${input.hint}` : "",
      ...operations.map(
        (op) => `Operation: ${String(op.kind ?? "edit")} — ${String(op.summary ?? "")}`,
      ),
    ]
      .filter(Boolean)
      .join("\n");
    const pass = await this.runPotentialPass(context, candidates);
    const candidateIds = new Set(candidates.map((c) => c.id));
    const potentialEdges: ImpactEdge[] = pass.potentialEntityIds
      .filter((id) => candidateIds.has(id))
      .slice(0, 20)
      .map((id) => ({ sourceId: roots[0]!, targetId: id, type: "RELATES_TO" }));

    const report = traverseImpact({
      roots,
      edges,
      potentialEdges,
      confirmedIds: explicitTargets,
      entityInfo,
    });
    const counts = (level: string) => report.nodes.filter((n) => n.level === level).length;
    const affectedIds = report.nodes
      .filter((n) => n.level === "DIRECT" || n.level === "CONFIRMED")
      .map((n) => n.entityId);
    const riskLevel =
      report.conflicts.length > 0 || affectedIds.length >= 10
        ? "HIGH"
        : report.nodes.length > 0
          ? "MEDIUM"
          : "LOW";
    const summary = [
      `Impact analysis for "${row.title}": ${report.nodes.length} candidate artifact(s) reached from ${roots.length} changed entit(y/ies).`,
      `DIRECT ${counts("DIRECT")}, INDIRECT ${counts("INDIRECT")}, CONFIRMED ${counts("CONFIRMED")}, POTENTIAL ${counts("POTENTIAL")}, UNRESOLVED ${counts("UNRESOLVED")}.`,
      report.conflicts.length > 0
        ? `${report.conflicts.length} conflict signal(s) via EXCLUDES/CONSTRAINS/BLOCKS edges.`
        : "No conflict signals on traversed edges.",
      pass.potentialEntityIds.length > 0 ? `AI pass: ${pass.rationale}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const fullReport: ImpactAnalysisReport = {
      ...report,
      changeRequestId: row.id,
      generatedAt: new Date().toISOString(),
    };
    await prisma.changeRequest.update({
      where: { id: crId },
      data: {
        impactAssessmentJson: JSON.stringify({
          summary,
          affectedEntityIds: affectedIds.slice(0, 500),
          riskLevel,
          assessedAt: fullReport.generatedAt,
        }),
        impactReportJson: JSON.stringify(fullReport),
        version: { increment: 1 },
      },
    });
    const proj = await prisma.project.findUnique({
      where: { id: row.projectId },
      select: { workspaceId: true },
    });
    if (proj) {
      await notifyDecisionUsers(this.tasks, {
        workspaceId: proj.workspaceId,
        projectId: row.projectId,
        recipients: [row.requesterId, row.reviewerId],
        kind: "decision.change_impact_ready",
        title: `Impact analysis ready: ${row.title}`,
        body: summary.slice(0, 300),
        entityKind: "change_request",
        entityId: row.id,
        actorId: userId,
      });
    }
    return fullReport;
  }

  async getReport(userId: string, crId: string): Promise<ImpactAnalysisReport> {
    const row = await this.loadRow(crId, userId, false);
    if (!row.impactReportJson) {
      throw new NotFoundException("No impact analysis has been run for this change request");
    }
    return JSON.parse(row.impactReportJson) as ImpactAnalysisReport;
  }
}
