"use client";

import type { JSX } from "react";
import type { GraphProjection, GraphTraceResult } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export interface GraphTracePanelProps {
  projection: GraphProjection | null;
  traceFromId: string;
  onTraceFromChange: (value: string) => void;
  traceToId: string;
  onTraceToChange: (value: string) => void;
  traceBusy: boolean;
  onRunTrace: () => void;
  traceError: string | null;
  traceResult: GraphTraceResult | null;
  onSelect: (id: string) => void;
}

export function GraphTracePanel({
  projection,
  traceFromId,
  onTraceFromChange,
  traceToId,
  onTraceToChange,
  traceBusy,
  onRunTrace,
  traceError,
  traceResult,
  onSelect,
}: GraphTracePanelProps): JSX.Element {
  return (
    <div data-testid="graph-trace-panel" className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1">
          From
          <select
            data-testid="graph-trace-from"
            value={traceFromId}
            onChange={(e) => onTraceFromChange(e.target.value)}
            className="rounded-lg border border-outline-variant px-1 py-0.5"
          >
            <option value="">Select source</option>
            {(projection?.nodes ?? []).map((n) => (
              <option key={n.id} value={n.id}>
                {n.title} ({n.kind})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          To
          <select
            data-testid="graph-trace-to"
            value={traceToId}
            onChange={(e) => onTraceToChange(e.target.value)}
            className="rounded-lg border border-outline-variant px-1 py-0.5"
          >
            <option value="">Select target</option>
            {(projection?.nodes ?? []).map((n) => (
              <option key={n.id} value={n.id}>
                {n.title} ({n.kind})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          data-testid="graph-trace-run"
          disabled={!traceFromId || !traceToId || traceBusy}
          onClick={() => void onRunTrace()}
          className="rounded-lg border border-outline-variant px-2 py-1 hover:bg-surface-container disabled:opacity-50"
        >
          Find path
        </button>
      </div>
      {traceError ? (
        <p data-testid="graph-trace-error" className="text-error">
          {traceError}
        </p>
      ) : null}
      {traceResult && !traceResult.found ? (
        <p data-testid="graph-trace-none" style={{ color: "var(--on-surface-variant)" }}>
          No recorded path connects the selected entities — traceability is incomplete here.
        </p>
      ) : null}
      {traceResult?.found ? (
        <ol className="flex flex-col gap-1">
          {traceResult.hops.map((hop) => (
            <li
              key={hop.entityId}
              data-testid="graph-trace-hop"
              className="rounded-lg border border-outline-variant p-2"
            >
              <button
                type="button"
                className="font-medium hover:underline"
                onClick={() => onSelect(hop.entityId)}
              >
                {hop.title} <span style={{ color: "var(--on-surface-variant)" }}>({hop.kind})</span>
              </button>
              {hop.via ? (
                <span style={{ color: "var(--on-surface-variant)" }}>
                  {" "}
                  via {hop.via} ({hop.direction === "IN" ? "upstream" : "downstream"})
                </span>
              ) : null}
              {hop.missingEvidence ? (
                <span
                  data-testid="graph-trace-missing"
                  className="ml-2 text-amber-600 dark:text-amber-400"
                >
                  no evidence attached
                </span>
              ) : (
                <ul className="ml-4 list-disc">
                  {hop.evidence.map((ev) => (
                    <li key={ev.id} data-testid="graph-trace-evidence">
                      <span>{ev.sourceLocation}</span>
                      {ev.excerpt ? (
                        <span style={{ color: "var(--on-surface-variant)" }}> — {ev.excerpt}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
