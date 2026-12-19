import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  customerReportSchema,
  parseJsonSafe,
  type CustomerAnalysisDto,
  type CustomerReport,
} from "@onesource/shared";
import { AiGatewayService } from "../../ai/ai.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import {
  loadEngineSession,
  writeAudit,
  type AnalysisRow,
  type ClaimContext,
} from "./engine-shared.js";
import { normalizeGroundingText } from "./competitor-engine.service.js";

/**
 * 3.5.21: customer insight engine (pure validator + DTO + service), extracted.
 */

export function validateCustomerReport(
  report: CustomerReport,
  claimsById: ReadonlyMap<string, ClaimContext>,
  sourceIds: ReadonlySet<string>,
  authorNames: ReadonlySet<string>,
  generatedAt: string,
): CustomerReport {
  const validIds = (ids: string[]): string[] =>
    [...new Set(ids)].filter((id) => claimsById.has(id));
  const distinct = (ids: string[]): number => new Set(ids).size;
  const sections = <T extends { claimIds: string[] }>(items: T[]): T[] =>
    items
      .map((item) => ({ ...item, claimIds: validIds(item.claimIds) }))
      .filter((item) => item.claimIds.length > 0);

  const themes = report.themes.flatMap((theme) => {
    const claimIds = validIds(theme.claimIds);
    const quotes = theme.quotes.flatMap((quote) => {
      const claim = claimsById.get(quote.claimId);
      if (!claim || quote.sourceId !== claim.sourceId) return [];
      const haystack = normalizeGroundingText(`${claim.quote ?? ""} ${claim.text}`);
      if (!haystack.includes(normalizeGroundingText(quote.quote))) return [];
      return [
        {
          ...quote,
          participantName:
            quote.participantName && authorNames.has(quote.participantName)
              ? quote.participantName
              : null,
        },
      ];
    });
    if (claimIds.length === 0 && quotes.length === 0) return [];
    const quoteClaimIds = quotes.map((quote) => quote.claimId);
    return [
      {
        ...theme,
        claimIds,
        quotes,
        supportingObservations: distinct([...claimIds, ...quoteClaimIds]),
      },
    ];
  });

  const sampleClaims = claimsById.size;
  const smallSample = sampleClaims < 5;
  return {
    sampleSize: {
      sources: sourceIds.size,
      claims: sampleClaims,
      participantsReported: authorNames.size,
    },
    themes,
    painPoints: sections(report.painPoints),
    jobsToBeDone: sections(report.jobsToBeDone),
    segments: sections(report.segments),
    contradictions: sections(report.contradictions),
    gaps: report.gaps.map((gap) => {
      const claimIds = validIds(gap.claimIds);
      return { ...gap, claimIds, observations: distinct(claimIds) };
    }),
    generalizationWarning: smallSample
      ? `Small sample: ${sampleClaims} claim(s) from ${sourceIds.size} source(s). Do not generalize these findings to the whole market.`
      : report.generalizationWarning,
    generatedAt,
  };
}

function toCustomerDto(row: AnalysisRow): CustomerAnalysisDto {
  const parsed = customerReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored customer analysis snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "CUSTOMER",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 3.5.12 opportunity gating + scoring (pure, exported for tests). Scores are
// computed here from typed inputs; AI_PROPOSED vs HUMAN_ENTERED origins are
// preserved so inferred numbers are never presented as human judgments.
// ---------------------------------------------------------------------------

@Injectable()
export class CustomerEngineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async generateCustomerAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CustomerAnalysisDto> {
    const { session, project } = await loadEngineSession(this.authz, userId, sessionId, true);
    if (runId) {
      const run = await prisma.researchRun.findUnique({ where: { id: runId } });
      if (!run || run.sessionId !== session.id) {
        throw new BadRequestException("runId does not belong to this session.");
      }
    }
    const [claims, sources] = await Promise.all([
      prisma.researchClaim.findMany({
        where: { sessionId: session.id, status: { not: "OUTDATED" } },
        orderBy: { createdAt: "asc" },
        take: 40,
        select: { id: true, text: true, quote: true, sourceId: true },
      }),
      prisma.researchSource.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 40,
        select: { id: true, title: true, author: true },
      }),
    ]);
    if (claims.length === 0) {
      throw new BadRequestException(
        "Capture customer evidence sources and extract claims before generating a customer analysis.",
      );
    }
    const result = await this.ai.generateStructured({
      messages: [
        {
          role: "system",
          content:
            "You synthesize customer research ONLY from the catalogued claims and sources. " +
            'Return ONLY JSON: {"sampleSize":{"sources":0,"claims":0,"participantsReported":0},' +
            '"themes":[{"name":"...","statement":"...","sentiment":"POSITIVE|NEGATIVE|MIXED|NEUTRAL",' +
            '"claimIds":["..."],"supportingObservations":0,"quotes":[{"claimId":"...","quote":"...","sourceId":"...","participantName":null}]}],' +
            '"painPoints":[{"statement":"...","claimIds":["..."]}],"jobsToBeDone":[],"segments":[],' +
            '"contradictions":[],"gaps":[{"area":"...","reason":"...","claimIds":[],"observations":0}],' +
            '"generalizationWarning":null,"generatedAt":"..."}. Rules: quotes must be copied verbatim from ' +
            "the cited claim; participantName only when a source author names that person — never invent " +
            "participants; distinguish customer statements from your interpretation; never generalize a " +
            "small sample to an entire market.",
        },
        {
          role: "user",
          content: [
            "RESEARCH_CUSTOMER_JSON_REQUEST",
            `Research question: ${session.question}`,
            ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
            ...claims.map((claim) => `CLAIMSOURCE ${claim.id}: ${claim.sourceId}`),
            ...sources.map(
              (source) =>
                `SOURCE ${source.id}: ${source.title}${source.author ? ` (author: ${source.author})` : ""}`,
            ),
          ].join("\n"),
        },
      ],
    });
    const parsed = customerReportSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException(
        "AI customer synthesis returned an invalid report. Nothing was saved.",
      );
    }
    const claimsById = new Map<string, ClaimContext>(
      claims.map((claim) => [claim.id, claim as ClaimContext]),
    );
    const authorNames = new Set(
      sources.flatMap((source) => (source.author ? [source.author] : [])),
    );
    const report = validateCustomerReport(
      parsed.data,
      claimsById,
      new Set(sources.map((s) => s.id)),
      authorNames,
      new Date().toISOString(),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "CUSTOMER",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.customer_analysis.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId },
    );
    return toCustomerDto(row as AnalysisRow);
  }

  async listCustomerAnalyses(userId: string, sessionId: string): Promise<CustomerAnalysisDto[]> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "CUSTOMER" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toCustomerDto(row as AnalysisRow));
  }

  async getCustomerAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CustomerAnalysisDto> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "CUSTOMER") {
      throw new NotFoundException("Customer analysis not found in this session.");
    }
    return toCustomerDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.12: lean Product Opportunity Engine.
  // -------------------------------------------------------------------------
}
