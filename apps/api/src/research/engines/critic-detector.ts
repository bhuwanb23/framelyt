/**
 * 3.5.21: critic detector — pure challenge detection/validation, extracted
 * from research-engines.service.ts. Consumes Verifiable* inputs, mutates
 * nothing.
 */
import { type CriticChallenge } from "@onesource/shared";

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

export function isWeakClaim(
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
