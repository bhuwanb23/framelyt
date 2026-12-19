import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  opportunityReportSchema,
  parseJsonSafe,
  type OpportunityAnalysisDto,
  type OpportunityReport,
  type OpportunityScoreFramework,
  type OpportunityScoreInput,
} from "@onesource/shared";
import { AiGatewayService } from "../../ai/ai.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import { loadEngineSession, writeAudit, type AnalysisRow } from "./engine-shared.js";

/**
 * 3.5.21: opportunity engine (pure scoring/validator + DTO + service), extracted.
 */

export function computeOpportunityScore(
  framework: OpportunityScoreFramework,
  inputs: OpportunityScoreInput[],
): number | null {
  const byKey = new Map<string, number>();
  for (const input of inputs) byKey.set(input.key.trim().toLowerCase(), input.value);
  const get = (key: string): number | undefined => byKey.get(key);
  let raw: number | null = null;
  if (framework === "RICE") {
    const reach = get("reach");
    const impact = get("impact");
    const confidence = get("confidence");
    const effort = get("effort");
    raw =
      reach !== undefined &&
      impact !== undefined &&
      confidence !== undefined &&
      effort !== undefined &&
      effort > 0
        ? (reach * impact * (confidence / 100)) / effort
        : null;
  } else if (framework === "ICE") {
    const impact = get("impact");
    const confidence = get("confidence");
    const ease = get("ease");
    raw =
      impact !== undefined && confidence !== undefined && ease !== undefined
        ? impact * confidence * ease
        : null;
  } else {
    raw = inputs.length > 0 ? inputs.reduce((sum, input) => sum + input.value, 0) : null;
  }
  if (raw === null || !Number.isFinite(raw)) return null;
  return Math.round(raw * 100) / 100;
}

const EVIDENCE_STATUS_WEIGHT: Record<string, number> = {
  SUPPORTED: 1,
  PARTIALLY_SUPPORTED: 0.5,
  UNVERIFIED: 0.25,
  CONTRADICTED: -0.5,
};

export function validateOpportunityReport(
  report: OpportunityReport,
  claimStatusById: ReadonlyMap<string, string>,
  options: {
    framework?: OpportunityScoreFramework;
    humanScores?: ReadonlyMap<string, { key: string; value: number }[]>;
  },
  generatedAt: string,
): OpportunityReport {
  const valid = (ids: string[]): string[] =>
    [...new Set(ids)].filter((id) => claimStatusById.has(id));
  let droppedCount = 0;
  const kept: OpportunityReport["opportunities"] = [];

  for (const opp of report.opportunities) {
    const claimIds = valid(opp.claimIds);
    const assumptions = opp.assumptions.map((assumption) => ({
      ...assumption,
      claimId:
        assumption.claimId && claimStatusById.has(assumption.claimId) ? assumption.claimId : null,
    }));
    const experiments = opp.validationExperiments
      .map((experiment) => ({ ...experiment, claimIds: valid(experiment.claimIds) }))
      .filter((experiment) => experiment.claimIds.length > 0);
    if (
      claimIds.length === 0 ||
      assumptions.length === 0 ||
      opp.risks.length === 0 ||
      experiments.length === 0
    ) {
      droppedCount += 1;
      continue;
    }
    const framework = options.framework ?? opp.scoreInputs.framework;
    let inputs: OpportunityScoreInput[] = opp.scoreInputs.inputs.map((input) => ({
      key: input.key.trim(),
      value: input.value,
      origin: input.origin,
    }));
    const human = options.humanScores?.get(opp.title);
    if (human && human.length > 0) {
      const humanKeys = new Set(human.map((h) => h.key.trim().toLowerCase()));
      inputs = [
        ...inputs.filter((input) => !humanKeys.has(input.key.trim().toLowerCase())),
        ...human.map((h) => ({
          key: h.key.trim(),
          value: h.value,
          origin: "HUMAN_ENTERED" as const,
        })),
      ];
    }
    let raw = 0;
    let supportingClaims = 0;
    let contradictingClaims = 0;
    for (const id of claimIds) {
      const status = claimStatusById.get(id) ?? "UNVERIFIED";
      if (status === "CONTRADICTED") contradictingClaims += 1;
      else supportingClaims += 1;
      raw += EVIDENCE_STATUS_WEIGHT[status] ?? 0.25;
    }
    const denom = supportingClaims + contradictingClaims;
    const strengthScore = denom === 0 ? 0 : Math.round(Math.min(1, Math.max(0, raw / denom)) * 100);
    kept.push({
      ...opp,
      claimIds,
      assumptions,
      validationExperiments: experiments,
      feasibility: { ...opp.feasibility, claimIds: valid(opp.feasibility.claimIds) },
      evidenceStrength: { score: strengthScore, supportingClaims, contradictingClaims },
      scoreInputs: { framework, inputs },
      score: computeOpportunityScore(framework, inputs),
    });
  }
  kept.sort(
    (a, b) =>
      (b.score ?? Number.NEGATIVE_INFINITY) - (a.score ?? Number.NEGATIVE_INFINITY) ||
      b.evidenceStrength.score - a.evidenceStrength.score,
  );
  return { opportunities: kept, droppedCount, generatedAt };
}
function toOpportunityDto(row: AnalysisRow): OpportunityAnalysisDto {
  const parsed = opportunityReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored opportunity analysis snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "OPPORTUNITY",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
@Injectable()
export class OpportunityEngineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async generateOpportunityAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
    framework: OpportunityScoreFramework | undefined,
    humanScores: { title: string; inputs: { key: string; value: number }[] }[] | undefined,
  ): Promise<OpportunityAnalysisDto> {
    const { session, project } = await loadEngineSession(this.authz, userId, sessionId, true);
    if (runId) {
      const run = await prisma.researchRun.findUnique({ where: { id: runId } });
      if (!run || run.sessionId !== session.id) {
        throw new BadRequestException("runId does not belong to this session.");
      }
    }
    const claims = await prisma.researchClaim.findMany({
      where: { sessionId: session.id, status: { not: "OUTDATED" } },
      orderBy: { createdAt: "asc" },
      take: 40,
      select: { id: true, text: true, status: true },
    });
    if (claims.length === 0) {
      throw new BadRequestException(
        "Capture evidence sources and extract claims before generating opportunities.",
      );
    }
    const result = await this.ai.generateStructured({
      messages: [
        {
          role: "system",
          content:
            "You propose product opportunities ONLY from the catalogued claims. Return ONLY JSON: " +
            '{"opportunities":[{"title":"...","problem":"...","targetSegment":"...","claimIds":["..."],' +
            '"alternatives":["..."],"solutionDirection":"...","differentiationHypothesis":"...",' +
            '"assumptions":[{"statement":"...","claimId":"..."}],"risks":["..."],' +
            '"validationExperiments":[{"name":"...","hypothesis":"...","metric":"...","claimIds":["..."]}],' +
            '"feasibility":{"notes":["..."],"claimIds":["..."]},' +
            '"evidenceStrength":{"score":0,"supportingClaims":0,"contradictingClaims":0},' +
            '"scoreInputs":{"framework":"RICE|ICE|CUSTOM","inputs":[{"key":"reach","value":0,"origin":"AI_PROPOSED"}]},"score":null}],' +
            '"droppedCount":0,"generatedAt":"..."}. Every opportunity MUST cite claimIds from the catalog, ' +
            "state at least one assumption and risk, and name a validation experiment. RICE keys: reach, impact, " +
            "confidence (0-100), effort. ICE keys: impact, confidence, ease. Mark every score input AI_PROPOSED — " +
            "never present inferred inputs as human judgments. Scores are computed by the server; do not compute them.",
        },
        {
          role: "user",
          content: [
            "RESEARCH_OPPORTUNITY_JSON_REQUEST",
            `Research question: ${session.question}`,
            ...(framework ? [`Requested framework: ${framework}`] : []),
            ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
          ].join("\n"),
        },
      ],
    });
    const parsed = opportunityReportSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException(
        "AI opportunity synthesis returned an invalid report. Nothing was saved.",
      );
    }
    const humanMap = new Map<string, { key: string; value: number }[]>();
    for (const entry of humanScores ?? []) humanMap.set(entry.title, entry.inputs);
    const report = validateOpportunityReport(
      parsed.data,
      new Map(claims.map((claim) => [claim.id, claim.status])),
      { framework, humanScores: humanMap },
      new Date().toISOString(),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "OPPORTUNITY",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.opportunity_analysis.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId },
    );
    return toOpportunityDto(row as AnalysisRow);
  }

  async listOpportunityAnalyses(
    userId: string,
    sessionId: string,
  ): Promise<OpportunityAnalysisDto[]> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "OPPORTUNITY" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toOpportunityDto(row as AnalysisRow));
  }

  async getOpportunityAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<OpportunityAnalysisDto> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "OPPORTUNITY") {
      throw new NotFoundException("Opportunity analysis not found in this session.");
    }
    return toOpportunityDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.13: lean Technical Feasibility Research.
  // -------------------------------------------------------------------------
}
