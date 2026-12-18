import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  technicalReportSchema,
  type TechnicalAnalysisDto,
  type TechnicalReport,
} from "@onesource/shared";
import { AiGatewayService } from "../../ai/ai.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import { loadEngineSession, writeAudit, type AnalysisRow } from "./engine-shared.js";

/**
 * 3.5.21: technical evaluation engine (pure validator + DTO + service), extracted.
 */

export function validateTechnicalReport(
  report: TechnicalReport,
  validClaimIds: ReadonlySet<string>,
  generatedAt: string,
): TechnicalReport {
  const valid = (ids: string[]): string[] =>
    [...new Set(ids)].filter((id) => validClaimIds.has(id));
  const workloadAssumptions = report.workloadAssumptions.map((assumption) => {
    const claimId =
      assumption.claimId && validClaimIds.has(assumption.claimId) ? assumption.claimId : null;
    if (assumption.origin === "CLAIM" && claimId === null) {
      // A "fact" without a real claim is demoted to an explicit assumption.
      return { ...assumption, origin: "ASSUMPTION" as const, claimId: null };
    }
    return { ...assumption, claimId };
  });
  const options = report.options.map((option) => ({
    ...option,
    criteria: option.criteria.map((criterion) => ({
      ...criterion,
      claimIds: valid(criterion.claimIds),
    })),
  }));
  const uncertainties = report.uncertainties.map((uncertainty) => {
    const claimIds = valid(uncertainty.claimIds);
    return {
      ...uncertainty,
      claimIds,
      // Anything unproven must be settled by a benchmark, never buried.
      requiresBenchmark: claimIds.length === 0 ? true : uncertainty.requiresBenchmark,
    };
  });
  const benchmarks = report.benchmarks.map((benchmark) => ({
    ...benchmark,
    claimIds: valid(benchmark.claimIds),
  }));
  let recommendation: TechnicalReport["recommendation"] = null;
  if (report.recommendation) {
    const claimIds = valid(report.recommendation.claimIds);
    const namesOption = options.some((option) => option.name === report.recommendation?.optionName);
    if (namesOption && claimIds.length > 0) {
      recommendation = { ...report.recommendation, claimIds };
    }
  }
  return { workloadAssumptions, options, uncertainties, benchmarks, recommendation, generatedAt };
}

// ---------------------------------------------------------------------------
// 3.5.14: deterministic verification. No model is involved — every claim is
// re-checked against the evidence substrate (citation, quote, numerics,
// freshness, contradiction), and findings aggregate their linked claims.
// Fabricated citations, wrong quotations, and unsupported numbers fail here
// by construction.
// ---------------------------------------------------------------------------

function toTechnicalDto(row: AnalysisRow): TechnicalAnalysisDto {
  const parsed = technicalReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored technical analysis snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "TECHNICAL",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
@Injectable()
export class TechnicalEngineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async generateTechnicalAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<TechnicalAnalysisDto> {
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
        "Capture technical evidence sources and extract claims before generating a technical analysis.",
      );
    }
    const result = await this.ai.generateStructured({
      messages: [
        {
          role: "system",
          content:
            "You assess technical feasibility ONLY from the catalogued claims. Return ONLY JSON: " +
            '{"workloadAssumptions":[{"statement":"...","origin":"CLAIM|ASSUMPTION","claimId":null}],' +
            '"options":[{"name":"...","summary":"...","criteria":[{"criterion":"...","assessment":"...",' +
            '"operationalComplexity":"...","licensingNotes":"...","securityNotes":"...","claimIds":["..."]}],' +
            '"costEstimates":[{"label":"...","amount":0,"currency":"USD","basis":"..."}]}],' +
            '"uncertainties":[{"statement":"...","requiresBenchmark":false,"claimIds":["..."]}],' +
            '"benchmarks":[{"name":"...","setup":"...","measures":"...","claimIds":["..."]}],' +
            '"recommendation":{"optionName":"...","rationale":"...","claimIds":["..."]},' +
            '"generatedAt":"..."}. Rules: every assessment must cite claimIds from the catalog; mark ' +
            "workload facts CLAIM only when a cited claim supports them, otherwise ASSUMPTION; " +
            "cost estimates are estimates and must state their basis; an uncertainty with no " +
            "supporting claim must require a benchmark — never present guesses as measured facts.",
        },
        {
          role: "user",
          content: [
            "RESEARCH_TECHNICAL_JSON_REQUEST",
            `Research question: ${session.question}`,
            ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
          ].join("\n"),
        },
      ],
    });
    const parsed = technicalReportSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException(
        "AI technical synthesis returned an invalid report. Nothing was saved.",
      );
    }
    const report = validateTechnicalReport(
      parsed.data,
      new Set(claims.map((claim) => claim.id)),
      new Date().toISOString(),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "TECHNICAL",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.technical_analysis.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId },
    );
    return toTechnicalDto(row as AnalysisRow);
  }

  async listTechnicalAnalyses(userId: string, sessionId: string): Promise<TechnicalAnalysisDto[]> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "TECHNICAL" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toTechnicalDto(row as AnalysisRow));
  }

  async getTechnicalAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<TechnicalAnalysisDto> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "TECHNICAL") {
      throw new NotFoundException("Technical analysis not found in this session.");
    }
    return toTechnicalDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.14: deterministic verification — no gateway involved.
  // -------------------------------------------------------------------------
}
