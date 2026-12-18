"use client";

import type { JSX } from "react";
import type { CriticAnalysisDto } from "@onesource/shared";

/**
 * 3.5.20: critic & challenge panel, extracted from ResearchWorkspace (pure move).
 * Independent adversarial pass over the same evidence; mutates nothing.
 */
export function CriticPanel({
  busy,
  analyses,
  selected,
  onSelect,
  onRun,
  sessionId,
}: {
  sessionId: string;
  busy: boolean;
  analyses: CriticAnalysisDto[];
  selected: CriticAnalysisDto | null;
  onSelect: (id: string) => void;
  onRun: (sessionId: string) => void;
}): JSX.Element {
  return (
    <>
      {/* 3.5.15: critic & challenge panel (all sessions). */}
      <div className="mt-4" aria-label="Critic challenges">
        <h4 className="text-sm font-semibold">Critic challenges ({analyses.length})</h4>
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          An independent challenge pass over the same evidence: thin samples, unsupported
          assumptions, contradictions, missing competitor coverage, and overreach are flagged with
          severity and a recommended experiment. It mutates nothing, and an empty result is not an
          approval.
        </p>
        <button
          type="button"
          disabled={busy}
          className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
          onClick={() => void onRun(sessionId)}
        >
          Run critic
        </button>
        {analyses.length > 1 ? (
          <div className="mt-2 flex flex-wrap gap-1 text-xs">
            {analyses.map((analysis) => (
              <button
                key={analysis.id}
                type="button"
                className="rounded border px-2 py-0.5"
                style={{
                  borderColor: "var(--border)",
                  fontWeight: selected?.id === analysis.id ? 600 : 400,
                }}
                onClick={() => onSelect(analysis.id)}
              >
                {new Date(analysis.createdAt).toLocaleTimeString()}
              </button>
            ))}
          </div>
        ) : null}
        {selected ? (
          <div className="mt-2 text-xs">
            <p style={{ color: "var(--muted)" }}>
              Examined {selected.report.coverage.claimsExamined} claim(s) ·{" "}
              {selected.report.coverage.findingsExamined} finding(s) ·{" "}
              {selected.report.coverage.analysesExamined} analysis snapshot(s) · unsupported share{" "}
              {Math.round(selected.report.coverage.unsupportedShare * 100)}%
              {selected.report.coverage.smallSample ? (
                <span className="font-medium text-amber-600"> · small sample</span>
              ) : null}
            </p>
            <p className="mt-1 font-medium" role="status">
              {selected.report.summary}
            </p>
            {[...new Set(selected.report.challenges.map((c) => c.kind))].map((kind) => (
              <div className="mt-2" key={kind}>
                <p className="font-medium">{kind}</p>
                <ul className="mt-0.5 space-y-1">
                  {selected.report.challenges
                    .filter((challenge) => challenge.kind === kind)
                    .map((challenge, index) => (
                      <li
                        key={`${challenge.targetType}-${challenge.targetId ?? "session"}-${index}`}
                        className="rounded border p-2"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <p>
                          <span
                            className={
                              challenge.severity === "HIGH"
                                ? "font-medium text-red-600"
                                : challenge.severity === "MEDIUM"
                                  ? "font-medium text-amber-600"
                                  : "font-medium"
                            }
                          >
                            {challenge.severity}
                          </span>{" "}
                          <span style={{ color: "var(--muted)" }}>
                            {challenge.targetType}
                            {challenge.targetId ? ` · ${challenge.targetId}` : ""} · evidence{" "}
                            {challenge.evidenceClaimIds.length} claim(s)
                          </span>
                        </p>
                        <p className="mt-0.5">{challenge.statement}</p>
                        {challenge.recommendedExperiment ? (
                          <p className="mt-0.5" style={{ color: "var(--muted)" }}>
                            Experiment: {challenge.recommendedExperiment}
                          </p>
                        ) : null}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            No critic run yet. Run one after capturing evidence and drafting findings.
          </p>
        )}
      </div>
    </>
  );
}
