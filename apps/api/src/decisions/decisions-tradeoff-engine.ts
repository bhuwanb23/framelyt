import {
  ALTERNATIVE_DIMENSIONS,
  INVERTED_DIMENSIONS,
  type AlternativeComparison,
  type CompareAlternativesInput,
  type CompareAlternativesOutput,
  type DecisionAlternative,
  type DimensionScore,
  type ScoreSource,
} from "@onesource/shared";

/**
 * Stage 3.11.7 pure trade-off engine. Deterministic by construction:
 * no clocks, no randomness, no I/O. Identical inputs (alternatives +
 * weights) always produce identical outputs — the reproducibility
 * gate. Effort-like dimensions are inverted onto a higher-is-better
 * scale; missing criteria never contribute and never count in the
 * weighted denominator.
 */

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export interface TradeoffSource {
  id: string;
  decisionKey: string | null;
  alternatives: DecisionAlternative[];
}

export function compareAlternatives(
  source: TradeoffSource,
  input: CompareAlternativesInput,
): CompareAlternativesOutput {
  const appliedWeights: Record<string, number> = {};
  for (const dim of ALTERNATIVE_DIMENSIONS) {
    appliedWeights[dim] = input.weights?.[dim] ?? 1;
  }

  let hasAiAssumptionScores = false;

  const alternatives: AlternativeComparison[] = source.alternatives.map((alt) => {
    const byDimension = new Map((alt.criteria ?? []).map((c) => [c.dimension, c] as const));
    const sourceCounts = { MEASURED: 0, USER_ESTIMATE: 0, AI_ASSUMPTION: 0, UNSPECIFIED: 0 };
    let totalScore = 0;
    let rawTotal = 0;
    let weightSum = 0;
    let scoredDimensions = 0;

    const dimensionScores: DimensionScore[] = ALTERNATIVE_DIMENSIONS.map((dim) => {
      const weight = appliedWeights[dim] ?? 1;
      const criterion = byDimension.get(dim);
      if (!criterion) {
        return {
          dimension: dim,
          value: null,
          normalized: null,
          weight,
          contribution: 0,
          source: null,
        };
      }
      scoredDimensions += 1;
      const normalized = INVERTED_DIMENSIONS.has(dim) ? 10 - criterion.value : criterion.value;
      const contribution = weight * normalized;
      totalScore += contribution;
      rawTotal += normalized;
      weightSum += weight;
      const src: ScoreSource | null = criterion.source ?? null;
      if (src === "MEASURED") sourceCounts.MEASURED += 1;
      else if (src === "USER_ESTIMATE") sourceCounts.USER_ESTIMATE += 1;
      else if (src === "AI_ASSUMPTION") {
        sourceCounts.AI_ASSUMPTION += 1;
        hasAiAssumptionScores = true;
      } else sourceCounts.UNSPECIFIED += 1;
      return {
        dimension: dim,
        value: criterion.value,
        normalized: round4(normalized),
        weight,
        contribution: round4(contribution),
        source: src,
      };
    });

    return {
      alternativeId: alt.id,
      title: alt.title,
      totalScore: round4(totalScore),
      weightedScore: weightSum > 0 ? round4(totalScore / weightSum) : 0,
      rawTotal: round4(rawTotal),
      scoredDimensions,
      sourceCounts,
      dimensionScores,
    };
  });

  const ranking = [...alternatives]
    .sort((a, b) =>
      b.weightedScore !== a.weightedScore
        ? b.weightedScore - a.weightedScore
        : a.alternativeId.localeCompare(b.alternativeId),
    )
    .map((a) => a.alternativeId);
  const recommendedAlternativeId = ranking[0] ?? null;
  const recommended = alternatives.find((a) => a.alternativeId === recommendedAlternativeId);

  const draft = recommended
    ? [
        `Recommendation draft: "${recommended.title}" ranks first with a weighted score of ${recommended.weightedScore}/10 across ${recommended.scoredDimensions} scored dimension(s).`,
        `Input provenance for this alternative: ${recommended.sourceCounts.MEASURED} measured, ${recommended.sourceCounts.USER_ESTIMATE} user estimate(s), ${recommended.sourceCounts.AI_ASSUMPTION} AI assumption(s), ${recommended.sourceCounts.UNSPECIFIED} unspecified.`,
        hasAiAssumptionScores
          ? "Note: some scores are AI assumptions, not objective truth — review before committing."
          : "All scored inputs are measured or user estimates.",
        input.scenarioNote ? `Scenario: ${input.scenarioNote}` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "No alternatives recorded — nothing to compare.";

  return {
    decisionId: source.id,
    decisionKey: source.decisionKey,
    appliedWeights,
    scenarioNote: input.scenarioNote ?? null,
    alternatives,
    ranking,
    recommendedAlternativeId,
    recommendationDraft: draft,
    hasAiAssumptionScores,
  };
}
