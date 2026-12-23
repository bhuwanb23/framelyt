import type { Prioritization, PrioritizationInput } from "@onesource/shared";

// Stage 3.8.13: deterministic prioritization scores. Pure functions so the
// create/update paths and bulk prioritization share one implementation.
// Returns undefined when the method's required inputs are missing — the
// stored block then simply has no score (never an invented one).

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function computePrioritizationScore(p: PrioritizationInput): number | undefined {
  switch (p.method) {
    case "RICE":
      if (
        p.reach !== undefined &&
        p.impact !== undefined &&
        p.confidence !== undefined &&
        p.effort !== undefined &&
        p.effort > 0
      ) {
        return round2((p.reach * p.impact * p.confidence) / p.effort);
      }
      return undefined;
    case "ICE":
      if (p.impact !== undefined && p.confidence !== undefined && p.ease !== undefined) {
        return round2(p.impact * p.confidence * p.ease);
      }
      return undefined;
    case "IMPACT_EFFORT":
      if (p.impact !== undefined && p.effort !== undefined && p.effort > 0) {
        return round2(p.impact / p.effort);
      }
      return undefined;
    case "CUSTOM":
      return p.customScore !== undefined ? round2(p.customScore) : undefined;
  }
}

/** Input block + computed score (score omitted when inputs are incomplete). */
export function withComputedScore(p: PrioritizationInput): Prioritization {
  const score = computePrioritizationScore(p);
  return score === undefined ? { ...p } : { ...p, score };
}
