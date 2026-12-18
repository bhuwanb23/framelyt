import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  competitorReportSchema,
  customerReportSchema,
  marketReportSchema,
  opportunityReportSchema,
  criticReportSchema,
  parseJsonSafe,
  technicalReportSchema,
  verificationReportSchema,
  type CompetitorAnalysisDto,
  type CompetitorCapability,
  type CompetitorCompare,
  type CompetitorProfile,
  type CompetitorReport,
  type CriticAnalysisDto,
  type CriticChallenge,
  type CriticReport,
  type CustomerAnalysisDto,
  type CustomerReport,
  type MarketAnalysisDto,
  type MarketReport,
  type MarketSizingFigure,
  type OpportunityAnalysisDto,
  type OpportunityReport,
  type OpportunityScoreFramework,
  type OpportunityScoreInput,
  type ResearchVerificationStatus,
  type TechnicalAnalysisDto,
  type TechnicalReport,
  type VerificationAnalysisDto,
  type VerificationCheck,
  type VerificationReport,
  type VerificationResult,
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

// ---------------------------------------------------------------------------
// 3.5.11 customer validation (pure, exported for tests). Quotes must appear
// verbatim in the cited claim; observation counts and sample size are
// recomputed from the catalog; participant names survive only when a source
// author matches; small samples are flagged, never generalized.
// ---------------------------------------------------------------------------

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

export type VerifiableClaim = {
  id: string;
  text: string;
  quote: string | null;
  sourceId: string;
  status: string;
};

export type VerifiableSource = {
  id: string;
  snapshot: string | null;
  excerpt: string | null;
  publishedAt: Date | string | null;
  retrievedAt: Date | string | null;
};

export type VerifiableFinding = { id: string; claimIds: string[] };

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function numericTokens(value: string): Set<number> {
  const tokens = new Set<number>();
  for (const match of value.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const parsed = Number(match[0].replace(/,/g, ""));
    if (Number.isFinite(parsed)) tokens.add(parsed);
  }
  return tokens;
}

function parseSourceDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const TWO_YEARS_MS = 2 * 365.25 * 24 * 60 * 60 * 1000;

export function verifySessionEvidence(
  claims: VerifiableClaim[],
  sources: VerifiableSource[],
  findings: VerifiableFinding[],
  now: Date = new Date(),
): VerificationReport {
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const results: VerificationResult[] = [];
  const resultByClaimId = new Map<string, VerificationResult>();

  for (const claim of claims) {
    const source = sourcesById.get(claim.sourceId) ?? null;
    const sourceText = source ? (source.snapshot ?? source.excerpt ?? "") : "";
    const checks: VerificationCheck[] = [];

    checks.push({
      kind: "CITATION_EXISTS",
      outcome: source ? "PASS" : "FAIL",
      detail: source
        ? "Cited source exists in this session."
        : `Cited source ${claim.sourceId} is not in this session.`,
      claimId: claim.id,
      sourceId: claim.sourceId,
    });

    const quote = claim.quote?.trim() ?? "";
    if (!source) {
      checks.push({
        kind: "QUOTE_MATCH",
        outcome: "FAIL",
        detail: "Cannot match the quote: the cited source is missing.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else if (quote.length === 0) {
      checks.push({
        kind: "QUOTE_MATCH",
        outcome: "WARN",
        detail: "Claim carries no quote to verify against its source.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else if (sourceText.trim().length === 0) {
      checks.push({
        kind: "QUOTE_MATCH",
        outcome: "FAIL",
        detail: "Cited source carries no captured text to match the quote against.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else {
      const matched = normalizeForMatch(sourceText).includes(normalizeForMatch(quote));
      checks.push({
        kind: "QUOTE_MATCH",
        outcome: matched ? "PASS" : "FAIL",
        detail: matched
          ? "Quote appears in the cited source text."
          : "Quote does not appear in the cited source text.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    }

    const claimNumbers = numericTokens(claim.text);
    if (claimNumbers.size === 0) {
      checks.push({
        kind: "NUMERIC_MATCH",
        outcome: "PASS",
        detail: "No numeric tokens in the claim text.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else if (!source) {
      checks.push({
        kind: "NUMERIC_MATCH",
        outcome: "FAIL",
        detail: "Cannot verify numbers: the cited source is missing.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else {
      const sourceNumbers = numericTokens(sourceText);
      const missing = [...claimNumbers].filter((token) => !sourceNumbers.has(token));
      checks.push({
        kind: "NUMERIC_MATCH",
        outcome: missing.length === 0 ? "PASS" : "FAIL",
        detail:
          missing.length === 0
            ? "Every numeric token in the claim appears in the cited source."
            : `Numeric token(s) not in the cited source: ${missing.join(", ")}`,
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    }

    const sourceDate = source
      ? (parseSourceDate(source.publishedAt) ?? parseSourceDate(source.retrievedAt))
      : null;
    if (!source) {
      checks.push({
        kind: "FRESHNESS",
        outcome: "WARN",
        detail: "Freshness unknown: the cited source is missing.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else if (!sourceDate) {
      checks.push({
        kind: "FRESHNESS",
        outcome: "WARN",
        detail: "Cited source has no recorded date.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else if (now.getTime() - sourceDate.getTime() > TWO_YEARS_MS) {
      checks.push({
        kind: "FRESHNESS",
        outcome: "WARN",
        detail: `Cited source dates from ${sourceDate.toISOString().slice(0, 10)}, more than 2 years ago.`,
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    } else {
      checks.push({
        kind: "FRESHNESS",
        outcome: "PASS",
        detail: "Cited source is within the 2-year freshness window.",
        claimId: claim.id,
        sourceId: claim.sourceId,
      });
    }

    const contradicted = claim.status === "CONTRADICTED";
    checks.push({
      kind: "CONTRADICTION",
      outcome: contradicted ? "FAIL" : "PASS",
      detail: contradicted ? "Claim is marked CONTRADICTED." : "Claim is not marked contradicted.",
      claimId: claim.id,
      sourceId: claim.sourceId,
    });

    const failed = checks.filter((check) => check.outcome === "FAIL");
    const warned = checks.filter((check) => check.outcome === "WARN");
    const groundingFailed = failed.some(
      (check) =>
        check.kind === "CITATION_EXISTS" ||
        check.kind === "QUOTE_MATCH" ||
        check.kind === "NUMERIC_MATCH",
    );
    let status: ResearchVerificationStatus;
    let summary: string;
    if (contradicted) {
      status = "CONFLICTING";
      summary = "Claim is marked contradicted; its evidence conflicts with the record.";
    } else if (groundingFailed) {
      status = "UNSUPPORTED";
      summary = `Grounding failed (${failed.map((check) => check.kind).join(", ")}); treat as unsupported.`;
    } else if (warned.length > 0) {
      status = "PARTIALLY_SUPPORTED";
      summary = `Grounded, with warnings (${warned.map((check) => check.kind).join(", ")}).`;
    } else {
      status = "VERIFIED";
      summary = "Citation, quote, numerics, and freshness all check out.";
    }
    const result: VerificationResult = {
      subjectType: "CLAIM",
      subjectId: claim.id,
      status,
      checks,
      summary,
    };
    results.push(result);
    resultByClaimId.set(claim.id, result);
  }

  for (const finding of findings) {
    const linked = finding.claimIds
      .map((claimId) => resultByClaimId.get(claimId))
      .filter((result): result is VerificationResult => result !== undefined);
    const checks = linked.flatMap((result) => result.checks);
    let status: ResearchVerificationStatus;
    let summary: string;
    if (linked.length === 0) {
      status = "REQUIRES_REVIEW";
      summary = "Finding links no claims; its evidence cannot be checked.";
    } else if (linked.some((result) => result.status === "CONFLICTING")) {
      status = "CONFLICTING";
      summary = "At least one linked claim is contradicted.";
    } else if (linked.some((result) => result.status === "UNSUPPORTED")) {
      status = "UNSUPPORTED";
      summary = "At least one linked claim failed grounding checks.";
    } else if (linked.every((result) => result.status === "VERIFIED")) {
      status = "VERIFIED";
      summary = `All ${linked.length} linked claim(s) verified.`;
    } else {
      status = "PARTIALLY_SUPPORTED";
      summary = `Linked claims are partially supported (${linked.map((result) => result.status).join(", ")}).`;
    }
    results.push({ subjectType: "FINDING", subjectId: finding.id, status, checks, summary });
  }

  const counts: Record<ResearchVerificationStatus, number> = {
    VERIFIED: 0,
    PARTIALLY_SUPPORTED: 0,
    CONFLICTING: 0,
    UNSUPPORTED: 0,
    REQUIRES_REVIEW: 0,
  };
  for (const result of results) counts[result.status] += 1;

  return {
    scope: { claimsChecked: claims.length, findingsChecked: findings.length },
    results,
    counts,
    generatedAt: now.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 3.5.15: deterministic critic detectors. Weaknesses are seeded from the
// evidence substrate itself — thin samples, unverified linked claims,
// contradictions, missing competitor coverage, weak top-ranked opportunities,
// and unsupported market figures. A gateway pass may phrase additional
// challenges, but validation keeps only grounded ones.
// ---------------------------------------------------------------------------

export type CriticDetectorInput = {
  capability: string;
  claims: Array<{ id: string; status: string }>;
  findings: Array<{ id: string; statement: string; claimIds: string[] }>;
  hasCompetitorAnalysis: boolean;
  marketAnalysisId: string | null;
  marketFigures: Array<{ label: string; tier: string; type: string; claimId: string | null }>;
  topOpportunity: { title: string; evidenceStrengthScore: number } | null;
  verificationByClaimId?: ReadonlyMap<string, string>;
  verificationByFindingId?: ReadonlyMap<string, string>;
};

function isWeakClaim(
  claim: { id: string; status: string },
  verificationByClaimId?: ReadonlyMap<string, string>,
): boolean {
  const verified = verificationByClaimId?.get(claim.id);
  if (verified !== undefined) return verified === "UNSUPPORTED";
  return claim.status === "UNVERIFIED" || claim.status === "OUTDATED";
}

const MARKET_WIDE_PATTERN =
  /\b(market|industry|all|every|universally|globally|always|never|customers generally)\b/i;

export function detectCriticChallenges(input: CriticDetectorInput): CriticChallenge[] {
  const challenges: CriticChallenge[] = [];
  const claimsById = new Map(input.claims.map((claim) => [claim.id, claim]));
  const smallSample = input.claims.length < 5;

  if (smallSample) {
    challenges.push({
      kind: "SELECTION_BIAS",
      targetType: "SESSION",
      targetId: null,
      statement: `Only ${input.claims.length} claim(s) examined — below the 5-claim floor for generalizing. Treat conclusions as anecdotal.`,
      evidenceClaimIds: input.claims.map((claim) => claim.id),
      severity: input.claims.length < 3 ? "HIGH" : "MEDIUM",
      recommendedExperiment:
        "Capture at least five claims from independent sources before generalizing.",
    });
  }

  for (const claim of input.claims) {
    if (claim.status === "CONTRADICTED") {
      challenges.push({
        kind: "CONTRADICTORY_EVIDENCE",
        targetType: "CLAIM",
        targetId: claim.id,
        statement: "This claim is marked CONTRADICTED in the evidence repository.",
        evidenceClaimIds: [claim.id],
        severity: "HIGH",
        recommendedExperiment:
          "Re-examine the contradicting sources and reconcile, qualify, or retract the claim.",
      });
    }
  }

  for (const finding of input.findings) {
    const linked = finding.claimIds
      .map((claimId) => claimsById.get(claimId))
      .filter((claim): claim is { id: string; status: string } => claim !== undefined);
    const weak = linked.filter((claim) => isWeakClaim(claim, input.verificationByClaimId));
    const verificationStatus = input.verificationByFindingId?.get(finding.id);
    const mostlyWeak = linked.length > 0 && weak.length / linked.length > 0.5;
    const verificationFailed =
      verificationStatus === "UNSUPPORTED" || verificationStatus === "CONFLICTING";
    if (mostlyWeak || verificationFailed) {
      challenges.push({
        kind: "UNSUPPORTED_ASSUMPTION",
        targetType: "FINDING",
        targetId: finding.id,
        statement:
          linked.length === 0
            ? "Finding has no verifiable linked claims."
            : `Finding rests mostly on unverified claims (${weak.length} of ${linked.length} linked claim(s) weak).`,
        evidenceClaimIds: (weak.length > 0 ? weak : linked).map((claim) => claim.id),
        severity: weak.length === linked.length && linked.length > 0 ? "HIGH" : "MEDIUM",
        recommendedExperiment:
          "Gather direct evidence for the weak linked claims or downgrade the finding.",
      });
    }
    if (smallSample && MARKET_WIDE_PATTERN.test(finding.statement)) {
      challenges.push({
        kind: "OVERGENERALIZATION",
        targetType: "FINDING",
        targetId: finding.id,
        statement:
          "Finding asserts market-wide scope on a sample below 5 claims — scope exceeds the evidence.",
        evidenceClaimIds: linked.map((claim) => claim.id),
        severity: "HIGH",
        recommendedExperiment:
          "Narrow the claim to the observed segment or expand the evidence sample.",
      });
    }
  }

  if (input.capability === "MARKET" && !input.hasCompetitorAnalysis) {
    challenges.push({
      kind: "MISSING_COMPETITOR",
      targetType: "SESSION",
      targetId: null,
      statement:
        "Market session has no competitor analysis snapshot — competitive claims are unchallenged.",
      evidenceClaimIds: [],
      severity: "MEDIUM",
      recommendedExperiment: "Run a competitor analysis against the same evidence base.",
    });
  }

  for (const figure of input.marketFigures) {
    if (figure.type === "ASSUMPTION" || figure.claimId === null) {
      challenges.push({
        kind: "WEAK_MARKET_GAP",
        targetType: "MARKET_ANALYSIS",
        targetId: input.marketAnalysisId,
        statement: `Market figure "${figure.label}" (${figure.tier}) is an assumption without a supporting claim.`,
        evidenceClaimIds: figure.claimId ? [figure.claimId] : [],
        severity: figure.tier === "TAM" ? "HIGH" : "MEDIUM",
        recommendedExperiment:
          "Ground the figure in a cited source or present it explicitly as a scenario assumption.",
      });
    }
  }

  if (input.topOpportunity && input.topOpportunity.evidenceStrengthScore < 40) {
    challenges.push({
      kind: "RANKING_CHALLENGE",
      targetType: "OPPORTUNITY",
      targetId: input.topOpportunity.title,
      statement: `Top-ranked opportunity "${input.topOpportunity.title}" has weak evidence strength (${input.topOpportunity.evidenceStrengthScore}/100) — its #1 rank outruns its evidence.`,
      evidenceClaimIds: [],
      severity: "MEDIUM",
      recommendedExperiment:
        "Strengthen the evidence for the top opportunity or demote it below better-supported options.",
    });
  }

  return challenges;
}

export function validateCriticChallenges(
  challenges: CriticChallenge[],
  validClaimIds: ReadonlySet<string>,
  existingTargetIds: ReadonlySet<string>,
): CriticChallenge[] {
  const kept: CriticChallenge[] = [];
  const seen = new Set<string>();
  for (const challenge of challenges) {
    if (!challenge.evidenceClaimIds.every((claimId) => validClaimIds.has(claimId))) continue;
    if (challenge.targetId !== null && !existingTargetIds.has(challenge.targetId)) continue;
    const key = `${challenge.kind}|${challenge.targetId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(challenge);
  }
  return kept;
}

function toCriticDto(row: AnalysisRow): CriticAnalysisDto {
  const parsed = criticReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored critic snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "CRITIC",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function toVerificationDto(row: AnalysisRow): VerificationAnalysisDto {
  const parsed = verificationReportSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(row.reportJson, {}),
  );
  if (!parsed.success) {
    throw new BadRequestException("Stored verification snapshot is unreadable.");
  }
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: "VERIFICATION",
    runId: row.runId,
    report: parsed.data,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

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

  // -------------------------------------------------------------------------
  // 3.5.11: lean Customer Research Engine.
  // -------------------------------------------------------------------------

  async generateCustomerAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CustomerAnalysisDto> {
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
    const { session } = await this.loadSession(userId, sessionId, false);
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
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "CUSTOMER") {
      throw new NotFoundException("Customer analysis not found in this session.");
    }
    return toCustomerDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.12: lean Product Opportunity Engine.
  // -------------------------------------------------------------------------

  async generateOpportunityAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
    framework: OpportunityScoreFramework | undefined,
    humanScores: { title: string; inputs: { key: string; value: number }[] }[] | undefined,
  ): Promise<OpportunityAnalysisDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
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
    const { session } = await this.loadSession(userId, sessionId, false);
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
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "OPPORTUNITY") {
      throw new NotFoundException("Opportunity analysis not found in this session.");
    }
    return toOpportunityDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.13: lean Technical Feasibility Research.
  // -------------------------------------------------------------------------

  async generateTechnicalAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<TechnicalAnalysisDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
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
    const { session } = await this.loadSession(userId, sessionId, false);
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
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "TECHNICAL") {
      throw new NotFoundException("Technical analysis not found in this session.");
    }
    return toTechnicalDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.14: deterministic verification — no gateway involved.
  // -------------------------------------------------------------------------

  async runVerification(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<VerificationAnalysisDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    if (runId) {
      const run = await prisma.researchRun.findUnique({ where: { id: runId } });
      if (!run || run.sessionId !== session.id) {
        throw new BadRequestException("runId does not belong to this session.");
      }
    }
    const [claims, sources, findings, links] = await Promise.all([
      prisma.researchClaim.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 250,
        select: { id: true, text: true, quote: true, sourceId: true, status: true },
      }),
      prisma.researchSource.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 250,
        select: { id: true, snapshot: true, excerpt: true, publishedAt: true, retrievedAt: true },
      }),
      prisma.researchFinding.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "asc" },
        take: 250,
        select: { id: true },
      }),
      prisma.researchEvidence.findMany({
        where: { finding: { sessionId: session.id }, claimId: { not: null } },
        select: { findingId: true, claimId: true },
      }),
    ]);
    const claimIdsByFinding = new Map<string, string[]>();
    for (const link of links) {
      if (!link.claimId) continue;
      const existing = claimIdsByFinding.get(link.findingId) ?? [];
      existing.push(link.claimId);
      claimIdsByFinding.set(link.findingId, existing);
    }
    const report = verifySessionEvidence(
      claims,
      sources,
      findings.map((finding) => ({
        id: finding.id,
        claimIds: claimIdsByFinding.get(finding.id) ?? [],
      })),
    );
    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "VERIFICATION",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.verification.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId, claimsChecked: report.scope.claimsChecked },
    );
    return toVerificationDto(row as AnalysisRow);
  }

  async listVerifications(userId: string, sessionId: string): Promise<VerificationAnalysisDto[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "VERIFICATION" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toVerificationDto(row as AnalysisRow));
  }

  async getVerification(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<VerificationAnalysisDto> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "VERIFICATION") {
      throw new NotFoundException("Verification snapshot not found in this session.");
    }
    return toVerificationDto(row as AnalysisRow);
  }

  // -------------------------------------------------------------------------
  // 3.5.15: critic & challenge agent — deterministic detectors first, then a
  // validated gateway pass. Mutates nothing in the evidence repository.
  // -------------------------------------------------------------------------

  async generateCriticAnalysis(
    userId: string,
    sessionId: string,
    runId: string | null,
  ): Promise<CriticAnalysisDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    if (runId) {
      const run = await prisma.researchRun.findUnique({ where: { id: runId } });
      if (!run || run.sessionId !== session.id) {
        throw new BadRequestException("runId does not belong to this session.");
      }
    }
    const [claims, findings, links, marketRows, competitorRows, opportunityRows, verificationRows] =
      await Promise.all([
        prisma.researchClaim.findMany({
          where: { sessionId: session.id },
          orderBy: { createdAt: "asc" },
          take: 250,
          select: { id: true, text: true, status: true },
        }),
        prisma.researchFinding.findMany({
          where: { sessionId: session.id },
          orderBy: { createdAt: "asc" },
          take: 250,
          select: { id: true, statement: true },
        }),
        prisma.researchEvidence.findMany({
          where: { finding: { sessionId: session.id }, claimId: { not: null } },
          select: { findingId: true, claimId: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "MARKET" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, reportJson: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "COMPETITOR" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "OPPORTUNITY" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, reportJson: true },
        }),
        prisma.researchAnalysis.findMany({
          where: { sessionId: session.id, kind: "VERIFICATION" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, reportJson: true },
        }),
      ]);

    const claimIdsByFinding = new Map<string, string[]>();
    for (const link of links) {
      if (!link.claimId) continue;
      const existing = claimIdsByFinding.get(link.findingId) ?? [];
      existing.push(link.claimId);
      claimIdsByFinding.set(link.findingId, existing);
    }

    const marketParsed = marketRows[0]
      ? marketReportSchema.safeParse(
          parseJsonSafe<Record<string, unknown>>(marketRows[0].reportJson, {}),
        )
      : null;
    const marketFigures =
      marketParsed?.success === true
        ? [marketParsed.data.sizing.tam, marketParsed.data.sizing.sam, marketParsed.data.sizing.som]
            .filter((figure) => figure !== null)
            .map((figure) => ({
              label: figure!.label,
              tier: figure!.tier,
              type: figure!.type,
              claimId: figure!.claimId,
            }))
        : [];

    const opportunityParsed = opportunityRows[0]
      ? opportunityReportSchema.safeParse(
          parseJsonSafe<Record<string, unknown>>(opportunityRows[0].reportJson, {}),
        )
      : null;
    const topOpportunity =
      opportunityParsed?.success === true && opportunityParsed.data.opportunities.length > 0
        ? {
            title: opportunityParsed.data.opportunities[0]!.title,
            evidenceStrengthScore: opportunityParsed.data.opportunities[0]!.evidenceStrength.score,
          }
        : null;

    const verificationParsed = verificationRows[0]
      ? verificationReportSchema.safeParse(
          parseJsonSafe<Record<string, unknown>>(verificationRows[0].reportJson, {}),
        )
      : null;
    const verificationByClaimId = new Map<string, string>();
    const verificationByFindingId = new Map<string, string>();
    if (verificationParsed?.success === true) {
      for (const result of verificationParsed.data.results) {
        if (result.subjectType === "CLAIM")
          verificationByClaimId.set(result.subjectId, result.status);
        else verificationByFindingId.set(result.subjectId, result.status);
      }
    }

    const detectorInput: CriticDetectorInput = {
      capability: session.capability,
      claims,
      findings: findings.map((finding) => ({
        id: finding.id,
        statement: finding.statement,
        claimIds: claimIdsByFinding.get(finding.id) ?? [],
      })),
      hasCompetitorAnalysis: competitorRows.length > 0,
      marketAnalysisId: marketRows[0]?.id ?? null,
      marketFigures,
      topOpportunity,
      verificationByClaimId: verificationRows[0] ? verificationByClaimId : undefined,
      verificationByFindingId: verificationRows[0] ? verificationByFindingId : undefined,
    };
    const deterministic = detectCriticChallenges(detectorInput);

    let gatewayChallenges: CriticChallenge[] = [];
    if (claims.length > 0) {
      const result = await this.ai.generateStructured({
        messages: [
          {
            role: "system",
            content:
              "You are a research critic. Propose challenges to the session's claims and findings. " +
              'Return ONLY JSON: {"coverage":{"claimsExamined":0,"findingsExamined":0,"analysesExamined":0,' +
              '"unsupportedShare":0,"smallSample":false},"challenges":[{"kind":"UNSUPPORTED_ASSUMPTION|' +
              "CONTRADICTORY_EVIDENCE|ALTERNATIVE_EXPLANATION|WEAK_MARKET_GAP|SELECTION_BIAS|" +
              'MISSING_COMPETITOR|RANKING_CHALLENGE|OVERGENERALIZATION","targetType":"FINDING|CLAIM|' +
              'OPPORTUNITY|MARKET_ANALYSIS|COMPETITOR_ANALYSIS|SESSION","targetId":null,' +
              '"statement":"...","evidenceClaimIds":["..."],"severity":"HIGH|MEDIUM|LOW",' +
              '"recommendedExperiment":null}],"summary":"...","generatedAt":"..."}. ' +
              "Every challenge must cite evidenceClaimIds from the catalog and name an existing " +
              "target, or it will be discarded. Be specific; do not approve the research.",
          },
          {
            role: "user",
            content: [
              "RESEARCH_CRITIC_JSON_REQUEST",
              `Research question: ${session.question}`,
              ...claims.map((claim) => `CLAIM ${claim.id}: ${claim.text}`),
              ...findings.map((finding) => `FINDING ${finding.id}: ${finding.statement}`),
            ].join("\n"),
          },
        ],
      });
      const parsed = criticReportSchema.safeParse(result.data);
      if (parsed.success) gatewayChallenges = parsed.data.challenges;
    }

    const existingTargetIds = new Set<string>([
      ...claims.map((claim) => claim.id),
      ...findings.map((finding) => finding.id),
      ...(marketRows[0] ? [marketRows[0].id] : []),
      ...(competitorRows[0] ? [competitorRows[0].id] : []),
      ...(topOpportunity ? [topOpportunity.title] : []),
    ]);
    const challenges = validateCriticChallenges(
      [...deterministic, ...gatewayChallenges],
      new Set(claims.map((claim) => claim.id)),
      existingTargetIds,
    );

    const weakCount = claims.filter((claim) =>
      isWeakClaim(claim, verificationRows[0] ? verificationByClaimId : undefined),
    ).length;
    const analysesExamined =
      (marketRows[0] ? 1 : 0) +
      (competitorRows[0] ? 1 : 0) +
      (opportunityRows[0] ? 1 : 0) +
      (verificationRows[0] ? 1 : 0);
    const report: CriticReport = {
      coverage: {
        claimsExamined: claims.length,
        findingsExamined: findings.length,
        analysesExamined,
        unsupportedShare:
          claims.length === 0 ? 0 : Math.round((weakCount / claims.length) * 1000) / 1000,
        smallSample: claims.length < 5,
      },
      challenges,
      summary:
        challenges.length === 0
          ? `No challenges above threshold across ${claims.length} claim(s) and ${findings.length} finding(s). This is not an approval — it only means the detectors found nothing to flag in the current evidence.`
          : `${challenges.length} challenge(s) found against ${claims.length} claim(s) and ${findings.length} finding(s). Review them before relying on this research — this is not an approval of the unchallenged remainder.`,
      generatedAt: new Date().toISOString(),
    };

    const row = await prisma.researchAnalysis.create({
      data: {
        sessionId: session.id,
        kind: "CRITIC",
        runId,
        reportJson: JSON.stringify(report),
        createdBy: userId,
      },
    });
    await writeAudit(
      userId,
      "research.critic.created",
      "research_analysis",
      row.id,
      project.workspaceId,
      { sessionId: session.id, runId, challenges: challenges.length },
    );
    return toCriticDto(row as AnalysisRow);
  }

  async listCriticAnalyses(userId: string, sessionId: string): Promise<CriticAnalysisDto[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchAnalysis.findMany({
      where: { sessionId: session.id, kind: "CRITIC" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map((row) => toCriticDto(row as AnalysisRow));
  }

  async getCriticAnalysis(
    userId: string,
    sessionId: string,
    analysisId: string,
  ): Promise<CriticAnalysisDto> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const row = await prisma.researchAnalysis.findUnique({ where: { id: analysisId } });
    if (!row || row.sessionId !== session.id || row.kind !== "CRITIC") {
      throw new NotFoundException("Critic analysis not found in this session.");
    }
    return toCriticDto(row as AnalysisRow);
  }
}
