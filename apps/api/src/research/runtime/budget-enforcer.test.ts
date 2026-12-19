import { describe, expect, it } from "vitest";
import {
  MAX_CONCURRENT_RUNS_PER_PROJECT,
  concurrentCapExceeded,
  decideLimitStop,
  type BudgetSnapshot,
} from "./budget-enforcer.js";

/**
 * 3.5.21: budget enforcer — fixed priority TIME > STEP > SOURCE >
 * BUDGET(tool/token); limits stop the run but partial results survive
 * (the runtime finishes with whatever was collected).
 */
function base(overrides: Partial<BudgetSnapshot> = {}): BudgetSnapshot {
  return {
    elapsedMs: 1_000,
    maxDurationMs: 600_000,
    stepsDone: 3,
    maxSteps: 30,
    sourceCount: 5,
    maxSources: 30,
    toolCallsUsed: 4,
    maxToolCalls: 60,
    tokensUsed: 100,
    tokenBudget: 4_000,
    ...overrides,
  };
}

describe("decideLimitStop (3.5.21)", () => {
  it("returns null while every budget is within limits", () => {
    expect(decideLimitStop(base())).toBeNull();
  });

  it("stops on duration first (highest priority)", () => {
    expect(decideLimitStop(base({ elapsedMs: 600_001, stepsDone: 99 }))).toBe("TIME_EXHAUSTED");
  });

  it("stops on step limit next", () => {
    expect(decideLimitStop(base({ stepsDone: 30, sourceCount: 99 }))).toBe("STEP_LIMIT");
  });

  it("stops on source limit next", () => {
    expect(decideLimitStop(base({ sourceCount: 30, toolCallsUsed: 999 }))).toBe("SOURCE_LIMIT");
  });

  it("maps tool-call exhaustion to BUDGET_EXHAUSTED", () => {
    expect(decideLimitStop(base({ toolCallsUsed: 60 }))).toBe("BUDGET_EXHAUSTED");
  });

  it("maps token-budget exhaustion to BUDGET_EXHAUSTED", () => {
    expect(decideLimitStop(base({ tokensUsed: 4_000 }))).toBe("BUDGET_EXHAUSTED");
  });

  it("uses strict > for duration but >= for counts (boundary check)", () => {
    expect(decideLimitStop(base({ elapsedMs: 600_000 }))).toBeNull();
    expect(decideLimitStop(base({ stepsDone: 29 }))).toBeNull();
    expect(decideLimitStop(base({ stepsDone: 30 }))).toBe("STEP_LIMIT");
  });
});

describe("concurrentCapExceeded (3.5.21)", () => {
  it("allows runs below the cap and blocks at/above it", () => {
    expect(concurrentCapExceeded(0)).toBe(false);
    expect(concurrentCapExceeded(MAX_CONCURRENT_RUNS_PER_PROJECT - 1)).toBe(false);
    expect(concurrentCapExceeded(MAX_CONCURRENT_RUNS_PER_PROJECT)).toBe(true);
    expect(concurrentCapExceeded(MAX_CONCURRENT_RUNS_PER_PROJECT + 3)).toBe(true);
  });
});
