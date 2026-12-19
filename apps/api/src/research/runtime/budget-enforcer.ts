import type { ResearchStopReason } from "@onesource/shared";

/**
 * 3.5.21 budget enforcement (pure).
 *
 * One decision function for every runtime stop: duration, step count,
 * source count, tool calls, and token budget. Priority is fixed and
 * documented: TIME_EXHAUSTED > STEP_LIMIT > SOURCE_LIMIT >
 * BUDGET_EXHAUSTED (tool-call / token exhaustion share the generic budget
 * reason — the shared stop-reason enum has no finer values).
 * Partial results are always preserved by the caller: hitting a limit
 * finishes the run with what was collected, never discards it.
 */
export interface BudgetSnapshot {
  elapsedMs: number;
  maxDurationMs: number;
  stepsDone: number;
  maxSteps: number;
  sourceCount: number;
  maxSources: number;
  toolCallsUsed: number;
  maxToolCalls: number;
  tokensUsed: number;
  tokenBudget: number;
}

export function decideLimitStop(snapshot: BudgetSnapshot): ResearchStopReason | null {
  if (snapshot.elapsedMs > snapshot.maxDurationMs) return "TIME_EXHAUSTED";
  if (snapshot.stepsDone >= snapshot.maxSteps) return "STEP_LIMIT";
  if (snapshot.sourceCount >= snapshot.maxSources) return "SOURCE_LIMIT";
  if (snapshot.toolCallsUsed >= snapshot.maxToolCalls) return "BUDGET_EXHAUSTED";
  if (snapshot.tokensUsed >= snapshot.tokenBudget) return "BUDGET_EXHAUSTED";
  return null;
}

/** 3.5.21: concurrent-run cap per project (QUEUED + RUNNING). */
export const MAX_CONCURRENT_RUNS_PER_PROJECT = 5;

export function concurrentCapExceeded(activeRuns: number): boolean {
  return activeRuns >= MAX_CONCURRENT_RUNS_PER_PROJECT;
}
