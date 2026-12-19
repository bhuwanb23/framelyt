import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  competitorReportSchema,
  parseJsonSafe,
  type CompetitorAnalysisDto,
  type CompetitorCapability,
  type CompetitorCompare,
  type CompetitorProfile,
  type CompetitorReport,
} from "@onesource/shared";
import { AiGatewayService } from "../../ai/ai.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import {
  loadEngineSession,
  writeAudit,
  type AnalysisRow,
  type ClaimContext,
  type SourceContext,
} from "./engine-shared.js";
import { diffCompetitorReports } from "./competitor-diff.js";

/**
 * 3.5.21: competitor intelligence engine (3.5.10), extracted from
 * research-engines.service.ts. Diffing lives in competitor-diff.ts.
 */

export function normalizeGroundingText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Enforce §13 grounding on one profile: VERIFIED evidence quotes must appear
 * in the cited claim's quote/text and name the claim's own source;
 * retrievedAt is always stamped from the source row. A VERIFIED capability
 * left with no valid evidence is downgraded to UNVERIFIED (kept in the
 * profile — absence of evidence is never rewritten as absence of feature).
 */
export function validateCompetitorProfile(
  profile: CompetitorProfile,
  claimsById: ReadonlyMap<string, ClaimContext>,
  sourcesById: ReadonlyMap<string, SourceContext>,
): CompetitorProfile {
  const seenCapabilities = new Set<string>();
  const capabilities: CompetitorCapability[] = profile.capabilities.flatMap(
    (capability): CompetitorCapability[] => {
      const key = capability.name.trim().toLowerCase();
      if (seenCapabilities.has(key)) return [];
      seenCapabilities.add(key);
      if (capability.status === "NOT_MENTIONED") {
        return [{ name: capability.name, status: capability.status, evidence: [] }];
      }
      const evidence = capability.evidence.flatMap((item) => {
        const claim = claimsById.get(item.claimId);
        if (!claim || item.sourceId !== claim.sourceId) return [];
        const haystack = normalizeGroundingText(`${claim.quote ?? ""} ${claim.text}`);
        if (!haystack.includes(normalizeGroundingText(item.quote))) return [];
        const source = sourcesById.get(claim.sourceId);
        if (!source) return [];
        return [
          {
            claimId: item.claimId,
            quote: item.quote,
            sourceId: item.sourceId,
            retrievedAt: source.retrievedAt.toISOString(),
          },
        ];
      });
      return [
        {
          name: capability.name,
          status:
            capability.status === "VERIFIED" && evidence.length === 0
              ? "UNVERIFIED"
              : capability.status,
          evidence,
        },
      ];
    },
  );
  const pricing = profile.pricing.flatMap((row) => {
    if (!row.claimId) return [];
    const claim = claimsById.get(row.claimId);
    if (!claim) return [];
    const source = sourcesById.get(claim.sourceId);
    if (!source) return [];
    return [
      {
        ...row,
        sourceId: claim.sourceId,
        retrievedAt: source.retrievedAt.toISOString(),
      },
    ];
  });
  const stamps: string[] = [
    ...capabilities.flatMap((capability) =>
      capability.status === "VERIFIED" ? capability.evidence.map((item) => item.retrievedAt) : [],
    ),
    ...pricing.flatMap((row) => (row.retrievedAt ? [row.retrievedAt] : [])),
  ].sort();
  return {
    ...profile,
    capabilities,
    pricing,
    sourceIds: profile.sourceIds.filter((id) => sourcesById.has(id)),
    lastVerifiedAt: stamps.length > 0 ? (stamps[stamps.length - 1] ?? null) : null,
  };
}

export function validateCompetitorReport(
  report: CompetitorReport,
  claimsById: ReadonlyMap<string, ClaimContext>,
  sourcesById: ReadonlyMap<string, SourceContext>,
  generatedAt: string,
): CompetitorReport {
  return {
    profiles: report.profiles.map((profile) =>
      validateCompetitorProfile(profile, claimsById, sourcesById),
    ),
    generatedAt,
  };
}

/** Lean on-demand monitoring: profile/capability/pricing diff of two snapshots. */
function toCompetitorDto(row: AnalysisRow): CompetitorAnalysisDto {
  const parsed = competitorReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored competitor analysis snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "COMPETITOR",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Stage 3.5.9: lean Market Research Engine. Synthesizes a market report
 * strictly from the session's grounded claims, validates every sizing
 * figure's provenance server-side (downgrading unprovenanced figures),
 * and persists the result as a `research_analyses` snapshot.
 */
@Injectable()
export class CompetitorEngineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async generateCompetitorAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CompetitorAnalysisDto> {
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
        select: { id: true, title: true, retrievedAt: true },
      }),
    ]);
    if (claims.length === 0) {
      throw new BadRequestException(
        "Capture sources and extract claims before generating a competitor analysis.",
      );
    }
    const result = await this.ai.generateStructured({
      messages: [
        {
          role: "system",
          content:
            "You build competitor profiles ONLY from the catalogued claims and sources. " +
            'Return ONLY JSON: {"profiles":[{"company":"...","product":null,"website":null,' +
            '"targetAudience":null,"positioning":"...","capabilities":[{"name":"...","status":' +
            '"VERIFIED|UNVERIFIED|NOT_MENTIONED","evidence":[{"claimId":"...","quote":"...","sourceId":"...","retrievedAt":"..."}]}],' +
            '"pricing":[{"label":"...","amount":0,"currency":"USD","claimId":"...","sourceId":"...","retrievedAt":"..."}],' +
            '"integrations":[],"strengths":[],"weaknesses":[],"sourceIds":["..."],"lastVerifiedAt":null}],' +
            '"generatedAt":"..."}. Rules: VERIFIED capabilities MUST cite a claimId whose quote is copied ' +
            "from that claim; a capability with no evidence is UNVERIFIED or NOT_MENTIONED — never claim a " +
            "feature is absent. Pricing rows must cite a claimId. Never invent companies, quotes, or ids.",
        },
        {
          role: "user",
          content: [
            "RESEARCH_COMPETITOR_JSON_REQUEST",
            `Research question: ${session.question}`,
            ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
            ...claims.map((claim) => `CLAIMSOURCE ${claim.id}: ${claim.sourceId}`),
            ...sources.map((source) => `SOURCE ${source.id}: ${source.title}`),
          ].join("\n"),
        },
      ],
    });
    const parsed = competitorReportSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException(
        "AI competitor synthesis returned an invalid report. Nothing was saved.",
      );
    }
    const claimsById = new Map<string, ClaimContext>(
      claims.map((claim) => [claim.id, claim as ClaimContext]),
    );
    const sourcesById = new Map<string, SourceContext>(
      sources.map((source) => [source.id, source as SourceContext]),
    );
    const report = validateCompetitorReport(
      parsed.data,
      claimsById,
      sourcesById,
      new Date().toISOString(),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "COMPETITOR",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.competitor_analysis.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId },
    );
    return toCompetitorDto(row as AnalysisRow);
  }

  async listCompetitorAnalyses(
    userId: string,
    sessionId: string,
  ): Promise<CompetitorAnalysisDto[]> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "COMPETITOR" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toCompetitorDto(row as AnalysisRow));
  }

  async getCompetitorAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CompetitorAnalysisDto> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "COMPETITOR") {
      throw new NotFoundException("Competitor analysis not found in this session.");
    }
    return toCompetitorDto(row as AnalysisRow);
  }

  async compareCompetitorAnalyses(
    userId: string,
    sessionId: string,
    fromId: string,
    toId: string,
  ): Promise<CompetitorCompare> {
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    if (!fromId || !toId) {
      throw new BadRequestException("Both from and to snapshot ids are required.");
    }
    const rows = await prisma.researchAnalysis.findMany({
      where: { id: { in: [fromId, toId] } },
    });
    const fromRow = rows.find((row) => row.id === fromId);
    const toRow = rows.find((row) => row.id === toId);
    if (
      !fromRow ||
      !toRow ||
      fromRow.sessionId !== session.id ||
      toRow.sessionId !== session.id ||
      fromRow.kind !== "COMPETITOR" ||
      toRow.kind !== "COMPETITOR"
    ) {
      throw new NotFoundException("Competitor analysis snapshot not found in this session.");
    }
    return diffCompetitorReports(
      fromId,
      toId,
      toCompetitorDto(fromRow as AnalysisRow).report,
      toCompetitorDto(toRow as AnalysisRow).report,
    );
  }

  // -------------------------------------------------------------------------
  // 3.5.11: lean Customer Research Engine.
  // -------------------------------------------------------------------------
}
