import { describe, expect, it } from "vitest";
import {
  budgetExceeded,
  isMonitorDue,
  shouldAutoDisable,
  truncateError,
} from "./monitor-policy.js";

/**
 * 3.5.19 policy gate: scheduling, budget, and failure rules are deterministic
 * and shared by the HTTP check route and the in-process scheduler tick.
 */
describe("isMonitorDue (3.5.19)", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");

  it("is due when never checked and enabled", () => {
    expect(isMonitorDue({ enabled: true, frequencyMinutes: 1440, lastCheckedAt: null }, now)).toBe(
      true,
    );
  });

  it("is not due before the frequency elapses", () => {
    const last = new Date("2026-12-18T11:00:00.000Z");
    expect(isMonitorDue({ enabled: true, frequencyMinutes: 1440, lastCheckedAt: last }, now)).toBe(
      false,
    );
  });

  it("is due exactly at the frequency boundary", () => {
    const last = new Date("2026-12-17T12:00:00.000Z");
    expect(isMonitorDue({ enabled: true, frequencyMinutes: 1440, lastCheckedAt: last }, now)).toBe(
      true,
    );
  });

  it("is never due while disabled (paused)", () => {
    expect(isMonitorDue({ enabled: false, frequencyMinutes: 15, lastCheckedAt: null }, now)).toBe(
      false,
    );
  });
});

describe("budget + failure policy (3.5.19)", () => {
  const budget = { maxSources: 10, maxToolCalls: 10, tokenBudget: 20000 };

  it("flags over-budget watch lists", () => {
    expect(budgetExceeded(11, budget)).toBe(true);
    expect(budgetExceeded(10, budget)).toBe(false);
  });

  it("auto-disables after 3 consecutive failures", () => {
    expect(shouldAutoDisable(2)).toBe(false);
    expect(shouldAutoDisable(3)).toBe(true);
  });

  it("truncates long error text", () => {
    expect(truncateError("x".repeat(600))).toHaveLength(500);
  });
});
