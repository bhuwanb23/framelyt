import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  competitorReportSchema,
  marketReportSchema,
  parseJsonSafe,
  type CompetitorAnalysisDto,
  type CompetitorCapability,
  type CompetitorCompare,
  type CompetitorProfile,
  type CompetitorReport,
  type MarketAnalysisDto,
  type MarketReport,
  type MarketSizingFigure,
} from "@onesource/shared";
import { AiGatewayService } from "../ai/ai.service.js";
import { AuthorizationService } from "../common/authorization.service.js";

type SessionRow = {
  id: string;
  workspaceId: string;
  projectId: string;
  question: string;
  capability: string;
};

type AnalysisRow = {
  id: string;
  sessionId: string;
  kind: string;
  runId: string | null;
  reportJson: string;
  createdBy: string;
  createdAt: Date;
};

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity,
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function appendNote(note: string | null, extra: string): string {
  const clean = extra.trim();
  if (!note) return clean.slice(0, 500);
  return `${note} ${clean}`.slice(0, 500);
}

function validId(id: string | null, set: ReadonlySet<string>): boolean {
  return id !== null && set.has(id);
}

/**
 * 3.5.9 provenance enforcement for one sizing figure. Pure and exported for
 * unit tests: unprovenanced PUBLISHED figures and CALCULATED figures with
 * untraced inputs are downgraded to UNSUPPORTED (amount nulled); CALCULATED
 * amounts are always recomputed as the product of their inputs.
 */
export function validateMarketFigure(
  figure: MarketSizingFigure,
  claimIds: ReadonlySet<string>,
  sourceIds: ReadonlySet<string>,
): MarketSizingFigure {
  const claimId = validId(figure.claimId, claimIds) ? figure.claimId : null;
  const sourceId = validId(figure.sourceId, sourceIds) ? figure.sourceId : null;
  const base = { ...figure, claimId, sourceId };

  if (figure.type === "UNSUPPORTED") {
    return { ...base, amount: null };
  }
  if (figure.type === "ASSUMPTION") {
    return base;
  }
  if (figure.type === "PUBLISHED") {
    if ((claimId || sourceId) && figure.amount !== null) return base;
    return {
      ...base,
      type: "UNSUPPORTED",
      amount: null,
      note: appendNote(
        figure.note,
        "Downgraded to UNSUPPORTED by server validation: no valid claim/source citation.",
      ),
    };
  }
  // CALCULATED
  if (figure.inputs.length === 0) {
    return {
      ...base,
      type: "UNSUPPORTED",
      amount: null,
      note: appendNote(figure.note, "Downgraded to UNSUPPORTED: calculated figure has no inputs."),
    };
  }
  for (const input of figure.inputs) {
    if (input.kind === "CLAIM" && !validId(input.claimId, claimIds)) {
      return {
        ...base,
        type: "UNSUPPORTED",
        amount: null,
        note: appendNote(
          figure.note,
          "Downgraded to UNSUPPORTED: a CLAIM input does not cite a session claim.",
        ),
      };
    }
    if (input.kind === "SOURCE" && !validId(input.sourceId, sourceIds)) {
      return {
        ...base,
        type: "UNSUPPORTED",
        amount: null,
        note: appendNote(
          figure.note,
          "Downgraded to UNSUPPORTED: a SOURCE input does not cite a session source.",
        ),
      };
    }
  }
  const product = figure.inputs.reduce((acc, input) => acc * input.value, 1);
  if (!Number.isFinite(product)) {
    return {
      ...base,
      type: "UNSUPPORTED",
      amount: null,
      note: appendNote(figure.note, "Downgraded to UNSUPPORTED: calculated amount is not finite."),
    };
  }
  const recomputed = Math.round(product * 100) / 100;
  const differs = figure.amount === null || Math.abs(figure.amount - recomputed) > 0.01;
  return {
    ...base,
    amount: recomputed,
    note: differs
      ? appendNote(figure.note, "Amount recomputed by server from inputs (product).")
      : figure.note,
  };
}

/** Validate every figure + drop section claimIds that are not session claims. */
export function validateMarketReport(
  report: MarketReport,
  claimIds: ReadonlySet<string>,
  sourceIds: ReadonlySet<string>,
): MarketReport {
  const keepIds = (ids: string[]): string[] => ids.filter((id) => claimIds.has(id));
  const figure = (
    fig: MarketSizingFigure | null,
    tier: MarketSizingFigure["tier"],
  ): MarketSizingFigure | null =>
    fig ? validateMarketFigure({ ...fig, tier }, claimIds, sourceIds) : null;
  return {
    ...report,
    segments: report.segments.map((s) => ({ ...s, claimIds: keepIds(s.claimIds) })),
    geography: report.geography.map((s) => ({ ...s, claimIds: keepIds(s.claimIds) })),
    trends: report.trends.map((s) => ({ ...s, claimIds: keepIds(s.claimIds) })),
    growthDrivers: report.growthDrivers.map((s) => ({ ...s, claimIds: keepIds(s.claimIds) })),
    barriers: report.barriers.map((s) => ({ ...s, claimIds: keepIds(s.claimIds) })),
    regulatory: report.regulatory.map((s) => ({ ...s, claimIds: keepIds(s.claimIds) })),
    sizing: {
      tam: figure(report.sizing.tam, "TAM"),
      sam: figure(report.sizing.sam, "SAM"),
      som: figure(report.sizing.som, "SOM"),
    },
  };
}

function toMarketDto(row: AnalysisRow): MarketAnalysisDto {
  const parsed = marketReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored market analysis snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "MARKET",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 3.5.10 competitor validation + snapshot diff (pure, exported for tests).
// ---------------------------------------------------------------------------

type ClaimContext = { id: string; text: string; quote: string | null; sourceId: string };
type SourceContext = { id: string; retrievedAt: Date };

function normalizeGroundingText(value: string): string {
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
export function diffCompetitorReports(
  fromId: string,
  toId: string,
  from: CompetitorReport,
  to: CompetitorReport,
): CompetitorCompare {
  const keyOf = (name: string): string => name.trim().toLowerCase();
  const byCompany = (report: CompetitorReport): Map<string, CompetitorProfile> => {
    const map = new Map<string, CompetitorProfile>();
    for (const profile of report.profiles) {
      const key = keyOf(profile.company);
      if (!map.has(key)) map.set(key, profile);
    }
    return map;
  };
  const fromByKey = byCompany(from);
  const toByKey = byCompany(to);
  const profilesAdded: string[] = [];
  const profilesRemoved: string[] = [];
  const capabilityChanges: CompetitorCompare["capabilityChanges"] = [];
  const pricingChanges: CompetitorCompare["pricingChanges"] = [];

  for (const [key, profile] of toByKey) {
    if (!fromByKey.has(key)) profilesAdded.push(profile.company);
  }
  for (const [key, profile] of fromByKey) {
    if (!toByKey.has(key)) profilesRemoved.push(profile.company);
  }
  for (const [key, toProfile] of toByKey) {
    const fromProfile = fromByKey.get(key);
    if (!fromProfile) continue;
    const fromCaps = new Map(
      fromProfile.capabilities.map((capability) => [keyOf(capability.name), capability]),
    );
    const toCaps = new Map(
      toProfile.capabilities.map((capability) => [keyOf(capability.name), capability]),
    );
    for (const capKey of new Set([...fromCaps.keys(), ...toCaps.keys()])) {
      const fromStatus = fromCaps.get(capKey)?.status ?? null;
      const toStatus = toCaps.get(capKey)?.status ?? null;
      if (fromStatus !== toStatus) {
        capabilityChanges.push({
          company: toProfile.company,
          capability: toCaps.get(capKey)?.name ?? fromCaps.get(capKey)?.name ?? capKey,
          from: fromStatus,
          to: toStatus,
        });
      }
    }
    const fromPricing = new Map(fromProfile.pricing.map((row) => [keyOf(row.label), row]));
    const toPricing = new Map(toProfile.pricing.map((row) => [keyOf(row.label), row]));
    for (const labelKey of new Set([...fromPricing.keys(), ...toPricing.keys()])) {
      const before = fromPricing.get(labelKey);
      const after = toPricing.get(labelKey);
      const fromAmount = before?.amount ?? null;
      const toAmount = after?.amount ?? null;
      const fromCurrency = before?.currency ?? null;
      const toCurrency = after?.currency ?? null;
      if (fromAmount !== toAmount || fromCurrency !== toCurrency) {
        pricingChanges.push({
          company: toProfile.company,
          label: after?.label ?? before?.label ?? labelKey,
          fromAmount,
          toAmount,
          fromCurrency,
          toCurrency,
        });
      }
    }
  }
  return { fromId, toId, profilesAdded, profilesRemoved, capabilityChanges, pricingChanges };
}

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
export class ResearchEnginesService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "generate engine analyses");
    return { session: session as SessionRow, project };
  }

  async generateMarketAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<MarketAnalysisDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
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
        select: { id: true, text: true },
      }),
      prisma.researchSource.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 40,
        select: { id: true, title: true },
      }),
    ]);
    if (claims.length === 0) {
      throw new BadRequestException(
        "Capture sources and extract claims before generating a market analysis.",
      );
    }
    const result = await this.ai.generateStructured({
      messages: [
        {
          role: "system",
          content:
            "You synthesize a market research report ONLY from the catalogued claims and sources. " +
            "Return ONLY JSON matching this shape: " +
            '{"landscape":"...","segments":[{"name":"...","description":"...","claimIds":["..."]}],' +
            '"geography":[],"trends":[{"statement":"...","claimIds":["..."]}],"growthDrivers":[],' +
            '"barriers":[],"regulatory":[],"opportunity":"...","sizing":{"tam":{},"sam":{},"som":{}}}. ' +
            "Each sizing figure: {tier,label,type,amount,currency,claimId,sourceId,formula,inputs,note}. " +
            "type is PUBLISHED (must cite a claimId from the catalog), CALCULATED (amount must equal the " +
            "product of inputs; each input {label,value,kind CLAIM|SOURCE|ASSUMPTION,claimId,sourceId} traced), " +
            "ASSUMPTION, or UNSUPPORTED (amount null). Never invent figures or claim ids.",
        },
        {
          role: "user",
          content: [
            "RESEARCH_MARKET_JSON_REQUEST",
            `Research question: ${session.question}`,
            ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
            ...sources.map((source) => `SOURCE ${source.id}: ${source.title}`),
          ].join("\n"),
        },
      ],
    });
    const parsed = marketReportSchema.safeParse(result.data);
    if (!parsed.success) {
      throw new BadRequestException(
        "AI market synthesis returned an invalid report. Nothing was saved.",
      );
    }
    const report = validateMarketReport(
      parsed.data,
      new Set(claims.map((c) => c.id)),
      new Set(sources.map((s) => s.id)),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "MARKET",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.market_analysis.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId },
    );
    return toMarketDto(row as AnalysisRow);
  }

  async listMarketAnalyses(userId: string, sessionId: string): Promise<MarketAnalysisDto[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "MARKET" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toMarketDto(row as AnalysisRow));
  }

  async getMarketAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<MarketAnalysisDto> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "MARKET") {
      throw new NotFoundException("Market analysis not found in this session.");
    }
    return toMarketDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.10: lean Competitor Intelligence Engine.
  // -------------------------------------------------------------------------

  async generateCompetitorAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CompetitorAnalysisDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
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
    const { session } = await this.loadSession(userId, sessionId, false);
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
    const { session } = await this.loadSession(userId, sessionId, false);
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
    const { session } = await this.loadSession(userId, sessionId, false);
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
}
