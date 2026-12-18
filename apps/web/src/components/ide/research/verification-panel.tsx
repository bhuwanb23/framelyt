"use client";

import type { JSX } from "react";
import type { VerificationAnalysisDto } from "@onesource/shared";

/**
 * 3.5.20: verification panel, extracted from ResearchWorkspace (pure move).
 * Deterministic re-check of claims/findings against cited sources.
 */
export function VerificationPanel({
  sessionId,
  busy,
  analyses,
  selected,
  onSelect,
  onRun,
}: {
  sessionId: string;
  busy: boolean;
  analyses: VerificationAnalysisDto[];
  selected: VerificationAnalysisDto | null;
  onSelect: (id: string) => void;
  onRun: (sessionId: string) => void;
}): JSX.Element {
  return (
    <>
      {/* 3.5.14: deterministic verification panel (all sessions). */}
      <div className="mt-4" aria-label="Verification">
        <h4 className="text-sm font-semibold">Verification ({analyses.length})</h4>
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Deterministic re-check of every claim and finding against its cited source: citation
          exists, quote matches, numbers appear in the source, source freshness, contradictions. No
          model is involved.
        </p>
        <button
          type="button"
          disabled={busy}
          className="mt-2 rounded bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
          onClick={() => void onRun(sessionId)}
        >
          Run verification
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
              Checked {selected.report.scope.claimsChecked} claim(s) ·{" "}
              {selected.report.scope.findingsChecked} finding(s) · Verified{" "}
              {selected.report.counts.VERIFIED} · Partial{" "}
              {selected.report.counts.PARTIALLY_SUPPORTED} · Conflicting{" "}
              {selected.report.counts.CONFLICTING} · Unsupported{" "}
              {selected.report.counts.UNSUPPORTED} · Needs review{" "}
              {selected.report.counts.REQUIRES_REVIEW}
            </p>
            {(
              [
                ["FINDING", "Findings"],
                ["CLAIM", "Claims"],
              ] as const
            ).map(([subjectType, title]) => {
              const rows = selected.report.results.filter(
                (result) => result.subjectType === subjectType,
              );
              return rows.length > 0 ? (
                <div className="mt-2" key={subjectType}>
                  <p className="font-medium">{title}</p>
                  <ul className="mt-0.5 space-y-1">
                    {rows.map((result) => (
                      <li
                        key={`${result.subjectType}-${result.subjectId}`}
                        className="rounded border p-2"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <p>
                          <span className="font-medium">{result.status}</span>{" "}
                          <span style={{ color: "var(--muted)" }}>{result.summary}</span>
                        </p>
                        {result.checks
                          .filter((check) => check.outcome !== "PASS")
                          .map((check, index) => (
                            <p
                              key={`${check.kind}-${check.claimId ?? ""}-${index}`}
                              className={
                                check.outcome === "FAIL"
                                  ? "font-medium text-red-600"
                                  : "text-amber-600"
                              }
                            >
                              {check.kind} ({check.outcome}): {check.detail}
                            </p>
                          ))}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })}
          </div>
        ) : (
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            No verification run yet. Run one after capturing sources and claims.
          </p>
        )}
      </div>
    </>
  );
}
