/**
 * 3.5.21: deterministic verification core — pure evidence re-checks,
 * extracted from research-engines.service.ts. No model, no DB.
 */
import {
  type ResearchVerificationStatus,
  type VerificationCheck,
  type VerificationReport,
  type VerificationResult,
} from "@onesource/shared";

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
