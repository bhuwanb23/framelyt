"use client";

import type { JSX } from "react";
import type { ResearchConnectorInfo, ResearchRunDto, ResearchRunStep } from "@onesource/shared";
import { formatTime, summarizeStepDetail } from "@/components/ide/research/research-format";

/**
 * 3.5.20: execution activity / live timeline, extracted from
 * ResearchWorkspace (pure move). Shows runs, per-step progress, coverage,
 * and the human controls (step, run-to-completion, pause, resume, cancel).
 */
export function ExecutionActivityPanel({
  sessionId,
  busy,
  runs,
  runStepsByRun,
  expandedRunId,
  sourcesCount,
  findingsCount,
  hasError,
  connectors,
  onStep,
  onExecuteAll,
  onPause,
  onResume,
  onCancel,
  onToggleSteps,
}: {
  sessionId: string | null;
  busy: boolean;
  runs: ResearchRunDto[];
  runStepsByRun: Record<string, ResearchRunStep[]>;
  expandedRunId: string | null;
  sourcesCount: number;
  findingsCount: number;
  hasError: boolean;
  connectors: ResearchConnectorInfo[];
  onStep: (sessionId: string, runId: string) => void;
  onExecuteAll: (sessionId: string, runId: string) => void;
  onPause: (sessionId: string, runId: string) => void;
  onResume: (sessionId: string, runId: string) => void;
  onCancel: (sessionId: string, runId: string) => void;
  onToggleSteps: (sessionId: string, runId: string) => void;
}): JSX.Element {
  return (
    <>
      {/* Bottom: Execution Activity */}
      <section
        aria-label="Execution activity"
        className="mt-3 rounded border p-2"
        style={{ borderColor: "var(--border)" }}
      >
        <h3 className="text-xs font-semibold tracking-wide">EXECUTION ACTIVITY</h3>
        {sessionId ? (
          <div className="mt-1 grid gap-2 text-xs md:grid-cols-2">
            <div>
              <p className="font-medium">Runs ({runs.length})</p>
              {runs.length === 0 ? (
                <p style={{ color: "var(--muted)" }}>
                  No runs yet. Approve a plan, then queue a run.
                </p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {runs.map((run) => {
                    const terminal =
                      run.status === "COMPLETED" ||
                      run.status === "CANCELLED" ||
                      run.status === "FAILED";
                    const steps = runStepsByRun[run.id] ?? [];
                    const coverageStep = [...steps].reverse().find((s) => s.kind === "COVERAGE");
                    const coverageCriteria = Array.isArray(coverageStep?.detail.criteria)
                      ? (coverageStep.detail.criteria as Array<Record<string, unknown>>)
                      : [];
                    const coverageSatisfied = coverageStep?.detail.satisfied === true;
                    return (
                      <li
                        key={run.id}
                        className="rounded border p-1"
                        style={{ borderColor: "var(--border)" }}
                        aria-label={`Run ${run.id.slice(0, 8)}`}
                      >
                        <p>
                          Run {run.id.slice(0, 8)} · {run.status} · limits {run.limits.maxSources}{" "}
                          sources / {run.limits.maxToolCalls} calls · queued{" "}
                          {formatTime(run.createdAt)}
                          {run.stepCount ? ` · ${run.stepCount} steps` : ""}
                        </p>
                        {run.stopReason ? (
                          <p className="mt-0.5 font-medium" role="status">
                            Stopped: {run.stopReason.replace(/_/g, " ")}
                          </p>
                        ) : null}
                        {coverageCriteria.length > 0 ? (
                          <p className="mt-0.5" style={{ color: "var(--muted)" }}>
                            Coverage: {coverageCriteria.filter((c) => c.met).length}/
                            {coverageCriteria.length} criteria met
                            {coverageSatisfied ? " — satisfied" : ""}
                          </p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap gap-1">
                          <button
                            type="button"
                            disabled={busy || terminal || run.status === "PAUSED"}
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void onStep(sessionId, run.id)}
                          >
                            Execute step
                          </button>
                          <button
                            type="button"
                            disabled={busy || terminal || run.status === "PAUSED"}
                            className="rounded bg-neutral-900 px-1.5 py-0.5 font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                            onClick={() => void onExecuteAll(sessionId, run.id)}
                          >
                            Run to completion
                          </button>
                          <button
                            type="button"
                            disabled={
                              busy || !(run.status === "QUEUED" || run.status === "RUNNING")
                            }
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void onPause(sessionId, run.id)}
                          >
                            Pause run
                          </button>
                          <button
                            type="button"
                            disabled={busy || run.status !== "PAUSED"}
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void onResume(sessionId, run.id)}
                          >
                            Resume run
                          </button>
                          <button
                            type="button"
                            disabled={busy || terminal}
                            className="rounded border px-1.5 py-0.5 text-red-600 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void onCancel(sessionId, run.id)}
                          >
                            Cancel run
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                            style={{ borderColor: "var(--border)" }}
                            onClick={() => void onToggleSteps(sessionId, run.id)}
                          >
                            {expandedRunId === run.id ? "Hide steps" : "Steps"}
                          </button>
                        </div>
                        {expandedRunId === run.id ? (
                          <ol
                            className="mt-1 space-y-0.5"
                            aria-label={`Steps for run ${run.id.slice(0, 8)}`}
                          >
                            {steps.length === 0 ? (
                              <li style={{ color: "var(--muted)" }}>No steps executed yet.</li>
                            ) : (
                              steps.map((step) => (
                                <li key={step.id}>
                                  #{step.seq} {step.kind} · {step.status}
                                  <span style={{ color: "var(--muted)" }}>
                                    {" "}
                                    {summarizeStepDetail(step.detail)}
                                  </span>
                                </li>
                              ))
                            )}
                          </ol>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div>
              <p className="font-medium">Source extraction and usage</p>
              <p style={{ color: "var(--muted)" }}>
                Captured sources: {sourcesCount}. Findings: {findingsCount}. Errors:{" "}
                {hasError ? 1 : 0}.
              </p>
              <p style={{ color: "var(--muted)" }}>
                Usage and cost: not measured yet (test provider only). Automated extraction,
                indexing, and evidence review are active.
              </p>
              <div className="mt-2" aria-label="Research connectors">
                <p className="font-medium">External connectors</p>
                <ul className="mt-1 space-y-0.5">
                  {connectors.map((connector) => (
                    <li key={connector.id}>
                      {connector.label} · {connector.configured ? "ready" : "not configured"}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Select or create an investigation to see run activity.
          </p>
        )}
      </section>
    </>
  );
}
