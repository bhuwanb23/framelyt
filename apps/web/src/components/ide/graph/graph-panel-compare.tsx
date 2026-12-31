"use client";

import type { JSX } from "react";
import type { GraphCompareResult } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export type GraphStateKind = "CURRENT" | "SCENARIO" | "HISTORY";

export interface GraphComparePanelProps {
  cmpA: GraphStateKind;
  onCmpAChange: (value: GraphStateKind) => void;
  cmpB: GraphStateKind;
  onCmpBChange: (value: GraphStateKind) => void;
  onRunCompare: () => void;
  cmpBusy: boolean;
  cmpError: string | null;
  cmpResult: GraphCompareResult | null;
  cmpOverlay: boolean;
  onApplyOverlay: (checked: boolean) => void;
  onClearResult: () => void;
}

export function GraphComparePanel({
  cmpA,
  onCmpAChange,
  cmpB,
  onCmpBChange,
  onRunCompare,
  cmpBusy,
  cmpError,
  cmpResult,
  cmpOverlay,
  onApplyOverlay,
  onClearResult,
}: GraphComparePanelProps): JSX.Element {
  return (
    <div data-testid="graph-compare-panel" className="flex flex-col gap-2 text-sm">
      <p style={{ color: "var(--on-surface-variant)" }}>
        Compare two graph states (current vs scenario; historical refs arrive with time travel).
      </p>
      <label className="flex flex-col gap-1">
        State A
        <select
          data-testid="graph-compare-a"
          value={cmpA}
          onChange={(e) => onCmpAChange(e.target.value as GraphStateKind)}
          className="rounded-lg border border-outline-variant px-2 py-1"
        >
          <option value="CURRENT">Current</option>
          <option value="SCENARIO">Scenario (from Scenario mode ops)</option>
          <option value="HISTORY">History (as-of, from History mode)</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        State B
        <select
          data-testid="graph-compare-b"
          value={cmpB}
          onChange={(e) => onCmpBChange(e.target.value as GraphStateKind)}
          className="rounded-lg border border-outline-variant px-2 py-1"
        >
          <option value="CURRENT">Current</option>
          <option value="SCENARIO">Scenario (from Scenario mode ops)</option>
          <option value="HISTORY">History (as-of, from History mode)</option>
        </select>
      </label>
      <button
        type="button"
        data-testid="graph-compare-run"
        onClick={() => void onRunCompare()}
        disabled={cmpBusy}
        className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
      >
        Compare states
      </button>
      {cmpError ? (
        <p data-testid="graph-compare-error" className="text-error">
          {cmpError}
        </p>
      ) : null}
      {cmpResult ? (
        <div className="flex flex-col gap-2">
          <p data-testid="graph-compare-summary">
            {cmpResult.aLabel} → {cmpResult.bLabel}: +{cmpResult.diff.summary.addedNodes} −
            {cmpResult.diff.summary.removedNodes} ~{cmpResult.diff.summary.modifiedNodes} nodes; +
            {cmpResult.diff.summary.addedEdges} −{cmpResult.diff.summary.removedEdges} ~
            {cmpResult.diff.summary.modifiedEdges} relationships;{" "}
            {cmpResult.diff.summary.statusChanges} status change(s)
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              data-testid="graph-compare-overlay"
              checked={cmpOverlay}
              onChange={(e) => onApplyOverlay(e.target.checked)}
            />
            Overlay highlight on canvas
          </label>
          <ul className="flex flex-col gap-1">
            {cmpResult.diff.addedNodes.map((n) => (
              <li
                key={n.id}
                data-testid="graph-compare-added-node"
                className="rounded-lg border border-outline-variant p-2"
              >
                + {n.kind} {n.title}
              </li>
            ))}
            {cmpResult.diff.removedNodes.map((n) => (
              <li
                key={n.id}
                data-testid="graph-compare-removed-node"
                className="rounded-lg border border-outline-variant p-2"
              >
                − {n.kind} {n.title}
              </li>
            ))}
            {cmpResult.diff.modifiedNodes.map((m) => (
              <li
                key={m.id}
                data-testid="graph-compare-modified-node"
                className="rounded-lg border border-outline-variant p-2"
              >
                ~ {m.title} ({m.changedFields.join(", ")})
              </li>
            ))}
            {cmpResult.diff.statusChanges.map((s) => (
              <li
                key={s.entityId}
                data-testid="graph-compare-status-change"
                className="rounded-lg border border-outline-variant p-2"
              >
                {s.entityId}: {s.from} → {s.to}
              </li>
            ))}
          </ul>
          <button
            type="button"
            data-testid="graph-compare-clear"
            onClick={() => {
              onClearResult();
              onApplyOverlay(false);
            }}
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
          >
            Clear comparison
          </button>
        </div>
      ) : null}
    </div>
  );
}
