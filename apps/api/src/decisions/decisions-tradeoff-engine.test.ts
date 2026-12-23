import { describe, expect, it } from "vitest";
import { compareAlternatives } from "./decisions-tradeoff-engine.js";

/**
 * Stage 3.11.7 reproducibility gate: identical inputs must produce
 * identical outputs, and hand-computed weighted scores must match.
 */
describe("decisions trade-off engine", () => {
  const source = {
    id: "dec-1",
    decisionKey: "DEC-001",
    alternatives: [
      {
        id: "alt-a",
        title: "Magic link",
        criteria: [
          { dimension: "CUSTOMER_VALUE" as const, value: 8, source: "MEASURED" as const },
          {
            dimension: "IMPLEMENTATION_EFFORT" as const,
            value: 3,
            source: "USER_ESTIMATE" as const,
          },
          { dimension: "COST" as const, value: 4, source: "AI_ASSUMPTION" as const },
        ],
      },
      {
        id: "alt-b",
        title: "Custom passwords",
        criteria: [
          { dimension: "CUSTOMER_VALUE" as const, value: 6 },
          { dimension: "IMPLEMENTATION_EFFORT" as const, value: 8 },
          { dimension: "COST" as const, value: 7 },
        ],
      },
    ],
  };

  it("is deterministic: identical inputs produce identical outputs", () => {
    const input = { weights: { CUSTOMER_VALUE: 2 } };
    const first = compareAlternatives(source, input);
    const second = compareAlternatives(source, input);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it("inverts effort-like dimensions and weights value dimensions", () => {
    const out = compareAlternatives(source, { weights: { CUSTOMER_VALUE: 2 } });
    const a = out.alternatives.find((x) => x.alternativeId === "alt-a")!;
    // CUSTOMER_VALUE direct (2×8=16), EFFORT inverted (1×(10−3)=7), COST inverted (1×(10−4)=6)
    expect(a.totalScore).toBe(29);
    expect(a.weightedScore).toBe(29 / 4); // denominator = 2+1+1
    expect(a.rawTotal).toBe(8 + 7 + 6);
    expect(a.sourceCounts).toEqual({
      MEASURED: 1,
      USER_ESTIMATE: 1,
      AI_ASSUMPTION: 1,
      UNSPECIFIED: 0,
    });
    const b = out.alternatives.find((x) => x.alternativeId === "alt-b")!;
    expect(b.weightedScore).toBe((2 * 6 + 2 + 3) / 4);
    expect(out.recommendedAlternativeId).toBe("alt-a");
    expect(out.ranking).toEqual(["alt-a", "alt-b"]);
    expect(out.hasAiAssumptionScores).toBe(true);
    expect(out.recommendationDraft).toContain("Magic link");
    expect(out.recommendationDraft).toContain("not objective truth");
  });

  it("breaks ties by alternative id and handles empty alternatives", () => {
    const tie = compareAlternatives(
      {
        id: "dec-2",
        decisionKey: null,
        alternatives: [
          { id: "alt-z", title: "Zed", criteria: [{ dimension: "COST" as const, value: 5 }] },
          { id: "alt-y", title: "Why", criteria: [{ dimension: "COST" as const, value: 5 }] },
        ],
      },
      {},
    );
    expect(tie.ranking).toEqual(["alt-y", "alt-z"]);

    const empty = compareAlternatives({ id: "dec-3", decisionKey: null, alternatives: [] }, {});
    expect(empty.recommendedAlternativeId).toBeNull();
    expect(empty.recommendationDraft).toContain("nothing to compare");
  });
});
