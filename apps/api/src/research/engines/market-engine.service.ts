import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  marketReportSchema,
  parseJsonSafe,
  type MarketAnalysisDto,
  type MarketReport,
  type MarketSizingFigure,
} from "@onesource/shared";
import { AiGatewayService } from "../../ai/ai.service.js";
import { AuthorizationService } from "../../common/authorization.service.js";
import {
  appendNote,
  loadEngineSession,
  validId,
  writeAudit,
  type AnalysisRow,
} from "./engine-shared.js";

/**
 * 3.5.21: market engine (pure provenance validators + service), extracted from research-engines.service.ts.
 */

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

@Injectable()
export class MarketEngineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  async generateMarketAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<MarketAnalysisDto> {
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
    const systemPrompt =
      "You synthesize a market research report ONLY from the catalogued claims and sources. " +
      "Return ONLY JSON matching this shape exactly (pretty-printed example):\n" +
      [
        "{",
        '  "landscape": "paragraph grounded in the claims",',
        '  "segments": [{"name": "...", "description": "...", "claimIds": ["<claim id>"]}],',
        '  "geography": [{"name": "...", "description": "...", "claimIds": ["<claim id>"]}],',
        '  "trends": [{"statement": "...", "claimIds": ["<claim id>"]}],',
        '  "growthDrivers": [{"statement": "...", "claimIds": ["<claim id>"]}],',
        '  "barriers": [{"statement": "...", "claimIds": ["<claim id>"]}],',
        '  "regulatory": [{"statement": "...", "claimIds": ["<claim id>"]}],',
        '  "opportunity": "paragraph grounded in the claims",',
        '  "sizing": {',
        '    "tam": {"tier": "TAM", "label": "Total addressable market", "type": "UNSUPPORTED", "amount": null, "currency": null, "claimId": null, "sourceId": null, "formula": null, "inputs": [], "note": "no numeric evidence in catalog"},',
        '    "sam": {"tier": "SAM", "label": "Serviceable available market", "type": "UNSUPPORTED", "amount": null, "currency": null, "claimId": null, "sourceId": null, "formula": null, "inputs": [], "note": "no numeric evidence in catalog"},',
        '    "som": {"tier": "SOM", "label": "Serviceable obtainable market", "type": "UNSUPPORTED", "amount": null, "currency": null, "claimId": null, "sourceId": null, "formula": null, "inputs": [], "note": "no numeric evidence in catalog"}',
        "  }",
        "}",
      ].join("\n") +
      "\nRules: trends, growthDrivers, barriers and regulatory items are OBJECTS with statement+claimIds, never bare strings. " +
      "Segments and geography items are OBJECTS with name+description+claimIds. " +
      "Each sizing figure is a FULL object whose tier matches its key (tam->TAM, sam->SAM, som->SOM). " +
      "type is PUBLISHED (must cite a claimId from the catalog), CALCULATED (amount must equal the " +
      "product of inputs; each input {label,value,kind CLAIM|SOURCE|ASSUMPTION,claimId,sourceId} traced), " +
      "ASSUMPTION, or UNSUPPORTED (amount null). If the catalog has no numeric market evidence, keep all " +
      "three figures UNSUPPORTED exactly as shown. Never invent figures or claim ids.";
    const userPrompt = [
      "RESEARCH_MARKET_JSON_REQUEST",
      `Research question: ${session.question}`,
      ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
      ...sources.map((source) => `SOURCE ${source.id}: ${source.title}`),
    ].join("\n");
    // Bounded repair rounds (Ollama E2E hardening, mirrors research plan):
    // local 9B models frequently miss this strict shape on the first pass.
    let parsed: ReturnType<typeof marketReportSchema.safeParse> | null = null;
    let feedback: string[] = [];
    for (let attempt = 0; attempt < 3 && !parsed?.success; attempt++) {
      if (attempt > 0) {
        console.warn(
          `[research-market] schema mismatch, repair ${attempt}/2: ${feedback.join("; ").slice(0, 400)}`,
        );
      }
      let result: Awaited<ReturnType<typeof this.ai.generateStructured>>;
      try {
        result = await this.ai.generateStructured({
          maxTokens: 6000,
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
      } catch (error) {
        const code =
          error !== null &&
          typeof error === "object" &&
          "code" in error &&
          typeof (error as { code?: unknown }).code === "string"
            ? (error as { code: string }).code
            : "AI_PROVIDER_ERROR";
        if (attempt >= 2) throw error;
        feedback = [
          `Previous reply was not usable (${code}). Return ONLY one compact JSON object matching the shape exactly.`,
        ];
        continue;
      }
      parsed = marketReportSchema.safeParse(result.data);
      if (!parsed.success) {
        feedback = parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        );
      }
    }
    if (!parsed?.success) {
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
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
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
    const { session } = await loadEngineSession(this.authz, userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "MARKET") {
      throw new NotFoundException("Market analysis not found in this session.");
    }
    return toMarketDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.10: lean Competitor Intelligence Engine.
  // -------------------------------------------------------------------------
}
