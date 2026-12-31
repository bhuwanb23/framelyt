"use client";

import type { JSX } from "react";
import type { GraphAnalysis, GraphFinding, GraphHealth, GraphSuggestion } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export interface GraphAnalyzePanelProps {
  analyzeError: string | null;
  analysis: GraphAnalysis | null;
  health: GraphHealth | null;
  onFocusFinding: (finding: GraphFinding) => void;
  onLoadSuggestions: () => void;
  suggestions: GraphSuggestion[] | null;
  suggError: string | null;
  suggBusyKey: string | null;
  onDecideSuggestion: (suggestion: GraphSuggestion, accept: boolean) => void;
}

export function GraphAnalyzePanel({
  analyzeError,
  analysis,
  health,
  onFocusFinding,
  onLoadSuggestions,
  suggestions,
  suggError,
  suggBusyKey,
  onDecideSuggestion,
}: GraphAnalyzePanelProps): JSX.Element {
  return (
    <div data-testid="graph-analyze-panel" className="flex flex-col gap-2 text-sm">
      {analyzeError ? (
        <p data-testid="graph-analyze-error" className="text-error">
          {analyzeError}
        </p>
      ) : null}
      {analysis && analysis.findings.length === 0 ? (
        <p data-testid="graph-analyze-empty" style={{ color: "var(--on-surface-variant)" }}>
          No dependency findings — chains, cycles, hubs, orphans, stale links, and coverage gaps are
          clear.
        </p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {(analysis?.findings ?? []).map((f, i) => (
          <li
            key={`${f.kind}-${f.entityIds.join(",")}-${i}`}
            data-testid="graph-analyze-finding"
            data-finding-kind={f.kind}
            className="rounded-lg border border-outline-variant p-2"
          >
            <button
              type="button"
              className="text-left hover:underline"
              onClick={() => onFocusFinding(f)}
            >
              <span className="font-medium">{f.kind.replaceAll("_", " ")}</span>{" "}
              <span style={{ color: "var(--on-surface-variant)" }}>({f.severity})</span> —{" "}
              {f.message}
            </button>
          </li>
        ))}
      </ul>
      {health ? (
        <div
          data-testid="graph-health-dashboard"
          className="mt-2 flex flex-col gap-2 border-t pt-2"
        >
          <p className="font-medium">Graph health</p>
          <p data-testid="graph-health-coverage" className="text-xs">
            Evidence coverage {Math.round(health.coverage.evidenceCoverageRatio * 100)}% · linked{" "}
            {Math.round(health.coverage.linkedRatio * 100)}% · traceability{" "}
            {Math.round(health.coverage.traceabilityRatio * 100)}% · {health.coverage.totalNodes}{" "}
            node(s), {health.coverage.totalEdges} relationship(s), {health.coverage.orphanCount}{" "}
            orphan(s)
          </p>
          <p
            data-testid="graph-health-statistics"
            className="text-xs"
            style={{ color: "var(--on-surface-variant)" }}
          >
            {health.statistics.staleLinks} stale link(s) · {health.statistics.brokenReferences}{" "}
            broken reference(s) · {health.statistics.inferredUnverified} unreviewed inferred ·{" "}
            {health.statistics.hubCount} hub(s)
          </p>
          <ul className="flex flex-col gap-1">
            {health.findings
              .filter((f) =>
                [
                  "TASK_WITHOUT_REQUIREMENT",
                  "DECISION_WITHOUT_RATIONALE",
                  "ROADMAP_ITEM_WITHOUT_GOAL",
                  "BROKEN_REFERENCE",
                  "BOTTLENECK",
                  "UNREVIEWED_INFERRED",
                ].includes(f.kind),
              )
              .map((f, i) => (
                <li
                  key={`health-${f.kind}-${f.entityIds.join(",")}-${i}`}
                  data-testid="graph-health-finding"
                  data-finding-kind={f.kind}
                  className="rounded-lg border border-outline-variant p-2"
                >
                  <button
                    type="button"
                    className="text-left hover:underline"
                    onClick={() => onFocusFinding(f)}
                  >
                    <span className="font-medium">{f.kind.replaceAll("_", " ")}</span>{" "}
                    <span style={{ color: "var(--on-surface-variant)" }}>({f.severity})</span> —{" "}
                    {f.message}
                  </button>
                </li>
              ))}
          </ul>
          <button
            type="button"
            data-testid="graph-health-suggestions-link"
            onClick={() => {
              void onLoadSuggestions();
              document
                .querySelector('[data-testid="graph-suggestions"]')
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            className="self-start rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container"
          >
            Review relationship suggestions
          </button>
          <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Completeness is not product quality: a highly connected graph can still contain
            incorrect or irrelevant relationships. Coverage describes structure, not correctness.
          </p>
        </div>
      ) : null}
      <div data-testid="graph-suggestions" className="mt-2 border-t pt-2">
        <div className="flex items-center gap-2">
          <p className="font-medium">Relationship suggestions</p>
          <button
            type="button"
            data-testid="graph-suggestions-refresh"
            onClick={() => void onLoadSuggestions()}
            className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container"
          >
            Refresh
          </button>
        </div>
        {suggError ? (
          <p data-testid="graph-suggestions-error" className="mt-1 text-error">
            {suggError}
          </p>
        ) : null}
        {suggestions && suggestions.length === 0 ? (
          <p
            data-testid="graph-suggestions-empty"
            className="mt-1"
            style={{ color: "var(--on-surface-variant)" }}
          >
            No missing links found — traceability coverage looks complete.
          </p>
        ) : null}
        <ul className="mt-1 flex flex-col gap-1">
          {(suggestions ?? []).map((s) => (
            <li
              key={s.key}
              data-testid="graph-suggestion"
              data-suggestion-kind={s.kind}
              className="rounded-lg border border-outline-variant p-2"
            >
              <p>
                <span className="font-medium">
                  {s.sourceTitle} {s.type} {s.targetTitle}
                </span>{" "}
                <span style={{ color: "var(--on-surface-variant)" }}>
                  ({s.kind.replaceAll("_", " ")} · {Math.round(s.confidence * 100)}%)
                </span>
              </p>
              <p style={{ color: "var(--on-surface-variant)" }}>{s.evidence.join(" ")}</p>
              {s.narration ? <p>{s.narration}</p> : null}
              <div className="mt-1 flex gap-1">
                <button
                  type="button"
                  data-testid="graph-suggestion-accept"
                  disabled={suggBusyKey === s.key}
                  onClick={() => void onDecideSuggestion(s, true)}
                  className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container disabled:opacity-50"
                >
                  Accept
                </button>
                <button
                  type="button"
                  data-testid="graph-suggestion-reject"
                  disabled={suggBusyKey === s.key}
                  onClick={() => void onDecideSuggestion(s, false)}
                  className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container disabled:opacity-50"
                >
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
