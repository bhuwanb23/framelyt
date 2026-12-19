import { describe, expect, it } from "vitest";
import { summarizeRunUsage } from "./usage-recorder.js";

/**
 * 3.5.21: usage accounting from durable step rows. Tool calls are the
 * tool-invoking step kinds; tokens are only counted when a step recorded
 * them (the test provider records none — reported honestly, not invented).
 */
describe("summarizeRunUsage (3.5.21)", () => {
  it("counts tool-invoking steps and tallies kinds", () => {
    const usage = summarizeRunUsage([
      { kind: "SEARCH", detail: { query: "q" } },
      { kind: "FETCH", detail: { url: "https://example.com" } },
      { kind: "EXTRACT", detail: { sourceId: "s1" } },
      { kind: "COVERAGE", detail: {} },
      { kind: "SYNTHESIZE", detail: {} },
    ]);
    expect(usage.toolCalls).toBe(3);
    expect(usage.stepsByKind["SEARCH"]).toBe(1);
    expect(usage.stepsByKind["COVERAGE"]).toBe(1);
    expect(usage.tokensRecorded).toBe(false);
    expect(usage.tokensUsed).toBe(0);
  });

  it("sums recorded tokens and ignores invalid values", () => {
    const usage = summarizeRunUsage([
      { kind: "SEARCH", detail: { tokensUsed: 250 } },
      { kind: "FETCH", detail: { tokensUsed: "lots" } },
      { kind: "EXTRACT", detail: { tokensUsed: -5 } },
      { kind: "VERIFY", detail: { tokensUsed: 50 } },
    ]);
    expect(usage.tokensRecorded).toBe(true);
    expect(usage.tokensUsed).toBe(300);
    expect(usage.toolCalls).toBe(4);
  });

  it("handles an empty run", () => {
    const usage = summarizeRunUsage([]);
    expect(usage.toolCalls).toBe(0);
    expect(usage.tokensUsed).toBe(0);
    expect(usage.tokensRecorded).toBe(false);
  });
});
