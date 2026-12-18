import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  marketReportSchema,
  parseJsonSafe,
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

function validId(id: string | null, set: Set<string>): boolean {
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
}
