"use client";

import type { JSX } from "react";
import type { GraphEntityTimeline, GraphHistoryResult } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export interface GraphHistoryPanelProps {
  histAtInput: string;
  onHistAtChange: (value: string) => void;
  onLoadHistory: () => void;
  histBusy: boolean;
  histResult: GraphHistoryResult | null;
  onExitHistory: () => void;
  histError: string | null;
  timeline: GraphEntityTimeline | null;
}

export function GraphHistoryPanel({
  histAtInput,
  onHistAtChange,
  onLoadHistory,
  histBusy,
  histResult,
  onExitHistory,
  histError,
  timeline,
}: GraphHistoryPanelProps): JSX.Element {
  return (
    <div data-testid="graph-history-panel" className="flex flex-col gap-2 text-sm">
      <p style={{ color: "var(--on-surface-variant)" }}>
        Time travel: reconstructs the graph as it was at the chosen moment by replaying the change
        audit backwards. Nodes carry an “as-of” badge; nodes changed later are marked “superseded”.
        Canonical data is never modified — exit to return.
      </p>
      <label className="flex flex-col gap-1">
        As of
        <input
          type="datetime-local"
          data-testid="graph-history-at"
          value={histAtInput}
          onChange={(e) => onHistAtChange(e.target.value)}
          className="rounded-lg border border-outline-variant px-2 py-1 text-xs dark:bg-neutral-900"
        />
      </label>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          data-testid="graph-history-load"
          onClick={() => void onLoadHistory()}
          disabled={histBusy}
          className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
        >
          Load as-of graph
        </button>
        {histResult ? (
          <button
            type="button"
            data-testid="graph-history-exit"
            onClick={onExitHistory}
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
          >
            Back to current graph
          </button>
        ) : null}
      </div>
      {histError ? (
        <p data-testid="graph-history-error" className="text-error">
          {histError}
        </p>
      ) : null}
      {histResult ? (
        <>
          <p data-testid="graph-history-summary" className="text-xs">
            As of {histResult.at}: {histResult.projection.nodes.length} node(s),{" "}
            {histResult.projection.edges.length} relationship(s),{" "}
            {histResult.supersededEntityIds.length} superseded entit{" "}
            {histResult.supersededEntityIds.length === 1 ? "y" : "ies"}.
          </p>
          <div data-testid="graph-history-completeness" className="text-xs">
            <p>
              Reconstruction: entities{" "}
              {histResult.completeness.entitiesExact ? "exact" : "best-effort"}
              {" · "}relationships{" "}
              {histResult.completeness.relationshipsExact ? "exact" : "best-effort"}
            </p>
            <ul className="list-disc pl-4" style={{ color: "var(--on-surface-variant)" }}>
              {histResult.completeness.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
      {timeline ? (
        <div data-testid="graph-timeline-panel" className="flex flex-col gap-1">
          <p className="text-xs font-medium">Timeline — selected node</p>
          <ul className="flex flex-col gap-1">
            {timeline.entries.map((e, i) => (
              <li key={i} data-testid="graph-timeline-entry" className="text-xs">
                <span style={{ color: "var(--on-surface-variant)" }}>{e.at}</span> {e.kind}
                {e.versionFrom !== null && e.versionTo !== null
                  ? ` (v${e.versionFrom} → v${e.versionTo})`
                  : ""}
                {e.fields.length > 0
                  ? `: ${e.fields
                      .map(
                        (f) => `${f.path} ${JSON.stringify(f.before)} → ${JSON.stringify(f.after)}`,
                      )
                      .join("; ")}`
                  : ""}
                {e.reason ? ` — ${e.reason}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : histResult ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Select a node to see its change timeline.
        </p>
      ) : null}
    </div>
  );
}
