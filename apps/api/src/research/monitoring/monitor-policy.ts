import type { ResearchMonitorBudget } from "@onesource/shared";

/**
 * 3.5.19 monitoring policy (pure, unit-tested).
 *
 * Scheduling/budget/failure decisions live here so the service and scheduler
 * share one deterministic rule set: a monitor is due only when enabled and
 * its frequency has elapsed; a check whose watched-source count exceeds the
 * monitor budget is skipped (recorded), never partially run; three
 * consecutive failures auto-disable the monitor until a human re-enables it.
 */

export const MAX_CONSECUTIVE_FAILURES = 3;

export function isMonitorDue(
  monitor: { enabled: boolean; frequencyMinutes: number; lastCheckedAt: Date | null },
  now: Date,
): boolean {
  if (!monitor.enabled) return false;
  if (!monitor.lastCheckedAt) return true;
  return now.getTime() - monitor.lastCheckedAt.getTime() >= monitor.frequencyMinutes * 60_000;
}

export function budgetExceeded(watchedSourceCount: number, budget: ResearchMonitorBudget): boolean {
  return watchedSourceCount > budget.maxSources;
}

export function shouldAutoDisable(consecutiveFailures: number): boolean {
  return consecutiveFailures >= MAX_CONSECUTIVE_FAILURES;
}

export function truncateError(message: string): string {
  return message.length > 500 ? `${message.slice(0, 499)}…` : message;
}
