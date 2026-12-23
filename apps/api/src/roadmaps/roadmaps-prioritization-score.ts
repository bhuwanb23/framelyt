import type { RoadmapMoscowLevel, RoadmapPrioritizationInput } from "@onesource/shared";

/**
 * Stage 3.9.10: deterministic roadmap prioritization scores. Pure
 * function shared by preview + apply so a previewed score is exactly
 * the persisted one. Missing required inputs => no score (never an
 * invented one); the explanation names what is missing.
 */
const round2 = (n: number): number => Math.round(n * 100) / 100;

const MOSCOW_SCORES: Record<RoadmapMoscowLevel, number> = {
  MUST: 900,
  SHOULD: 600,
  COULD: 300,
  WONT: 100,
};

export interface RoadmapScoreResult {
  score?: number;
  explanation: string;
  missingInputs: string[];
}

type NumericField = "reach" | "impact" | "confidence" | "effort" | "ease" | "value" | "risk";

function measuredSuffix(input: RoadmapPrioritizationInput): string {
  if (!input.measured) return "";
  const fields: NumericField[] = [
    "reach",
    "impact",
    "confidence",
    "effort",
    "ease",
    "value",
    "risk",
  ];
  const provided = fields.filter((f) => input[f] !== undefined);
  const measured = provided.filter((f) => input.measured?.[f] === true);
  const estimated = provided.filter((f) => input.measured?.[f] !== true);
  const parts: string[] = [];
  if (measured.length > 0) parts.push(`${measured.join(", ")} measured`);
  if (estimated.length > 0) parts.push(`${estimated.join(", ")} estimated`);
  return parts.length > 0 ? ` Inputs: ${parts.join("; ")}.` : "";
}

export function scoreRoadmapPrioritization(input: RoadmapPrioritizationInput): RoadmapScoreResult {
  const missing = (...fields: Array<keyof RoadmapPrioritizationInput>): string[] =>
    fields.filter((f) => input[f] === undefined).map(String);
  const incomplete = (method: string, list: string[]): RoadmapScoreResult => ({
    explanation: `${method} score not computed — missing: ${list.join(", ")}.${measuredSuffix(input)}`,
    missingInputs: list,
  });

  switch (input.method) {
    case "RICE": {
      const list = missing("reach", "impact", "confidence", "effort");
      if (list.length > 0) return incomplete("RICE", list);
      const score = round2((input.reach! * input.impact! * input.confidence!) / input.effort!);
      return {
        score,
        explanation: `RICE score ${score} = reach ${input.reach} × impact ${input.impact} × confidence ${input.confidence} / effort ${input.effort}.${measuredSuffix(input)}`,
        missingInputs: [],
      };
    }
    case "ICE": {
      const list = missing("impact", "confidence", "ease");
      if (list.length > 0) return incomplete("ICE", list);
      const score = round2(input.impact! * input.confidence! * input.ease!);
      return {
        score,
        explanation: `ICE score ${score} = impact ${input.impact} × confidence ${input.confidence} × ease ${input.ease}.${measuredSuffix(input)}`,
        missingInputs: [],
      };
    }
    case "IMPACT_EFFORT": {
      const list = missing("impact", "effort");
      if (list.length > 0) return incomplete("IMPACT_EFFORT", list);
      const score = round2(input.impact! / input.effort!);
      return {
        score,
        explanation: `IMPACT_EFFORT score ${score} = impact ${input.impact} / effort ${input.effort}.${measuredSuffix(input)}`,
        missingInputs: [],
      };
    }
    case "VALUE_RISK": {
      const list = missing("value", "risk");
      if (list.length > 0) return incomplete("VALUE_RISK", list);
      const score = round2(Math.max(input.value! - input.risk!, 0) * 10);
      return {
        score,
        explanation: `VALUE_RISK score ${score} = max(value ${input.value} - risk ${input.risk}, 0) × 10.${measuredSuffix(input)}`,
        missingInputs: [],
      };
    }
    case "MOSCOW": {
      if (input.moscowLevel === undefined) return incomplete("MOSCOW", ["moscowLevel"]);
      const score = MOSCOW_SCORES[input.moscowLevel];
      return {
        score,
        explanation: `MoSCoW level ${input.moscowLevel} scores ${score} (classification dominates numeric inputs).${measuredSuffix(input)}`,
        missingInputs: [],
      };
    }
    case "CUSTOM": {
      if (input.customScore === undefined) return incomplete("CUSTOM", ["customScore"]);
      const score = round2(input.customScore);
      return {
        score,
        explanation: `CUSTOM score ${score} (team-supplied).${measuredSuffix(input)}`,
        missingInputs: [],
      };
    }
  }
}
