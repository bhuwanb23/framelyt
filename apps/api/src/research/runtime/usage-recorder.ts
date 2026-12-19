/**
 * 3.5.21 usage accounting (pure).
 *
 * Summarises what a run has actually consumed from its durable step rows:
 * tool calls (steps whose kind invokes a tool), and tokens when a step
 * recorded them. The test-provider runtime records no token counts, so
 * `tokensRecorded` is false and `tokensUsed` is 0 — honest absence rather
 * than invented numbers. When a real provider records per-step tokens in
 * `detail.tokensUsed`, they are summed here and drive the budget enforcer.
 */
export interface StepUsageInput {
  kind: string;
  detail: Record<string, unknown>;
}

export interface RunUsage {
  toolCalls: number;
  tokensUsed: number;
  tokensRecorded: boolean;
  stepsByKind: Record<string, number>;
}

const TOOL_STEP_KINDS = new Set(["SEARCH", "FETCH", "EXTRACT", "REFINE", "VERIFY"]);

export function summarizeRunUsage(steps: StepUsageInput[]): RunUsage {
  let toolCalls = 0;
  let tokensUsed = 0;
  let tokensRecorded = false;
  const stepsByKind: Record<string, number> = {};
  for (const step of steps) {
    stepsByKind[step.kind] = (stepsByKind[step.kind] ?? 0) + 1;
    if (TOOL_STEP_KINDS.has(step.kind)) toolCalls += 1;
    const tokens = step.detail["tokensUsed"];
    if (typeof tokens === "number" && Number.isFinite(tokens) && tokens >= 0) {
      tokensRecorded = true;
      tokensUsed += tokens;
    }
  }
  return { toolCalls, tokensUsed, tokensRecorded, stepsByKind };
}
