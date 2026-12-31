"use client";

import type { JSX } from "react";
import type { GraphScenarioOp, GraphScenarioResult } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export interface GraphScenarioPanelProps {
  scenOpType: string;
  onScenOpTypeChange: (value: string) => void;
  scenTitle: string;
  onScenTitleChange: (value: string) => void;
  scenDays: string;
  onScenDaysChange: (value: string) => void;
  onAddScenarioOp: () => void;
  hasSelection: boolean;
  scenarioOps: GraphScenarioOp[];
  onRemoveScenarioOp: (index: number) => void;
  describeOp: (op: GraphScenarioOp) => string;
  onRunScenario: () => void;
  scenarioBusy: boolean;
  scenarioError: string | null;
  scenarioResult: GraphScenarioResult | null;
  onDiscardScenario: () => void;
}

export function GraphScenarioPanel({
  scenOpType,
  onScenOpTypeChange,
  scenTitle,
  onScenTitleChange,
  scenDays,
  onScenDaysChange,
  onAddScenarioOp,
  hasSelection,
  scenarioOps,
  onRemoveScenarioOp,
  describeOp,
  onRunScenario,
  scenarioBusy,
  scenarioError,
  scenarioResult,
  onDiscardScenario,
}: GraphScenarioPanelProps): JSX.Element {
  return (
    <div data-testid="graph-scenario-panel" className="flex flex-col gap-2 text-sm">
      <p style={{ color: "var(--on-surface-variant)" }}>
        Hypothetical operations on a cloned graph. Canonical product data is never modified; discard
        to return.
      </p>
      <label className="flex flex-col gap-1">
        Operation
        <select
          data-testid="graph-scenario-op-type"
          value={scenOpType}
          onChange={(e) => onScenOpTypeChange(e.target.value)}
          className="rounded-lg border border-outline-variant px-2 py-1"
        >
          <option value="REMOVE_ENTITY">Remove selected entity</option>
          <option value="REVERSE_DECISION">Reverse selected decision</option>
          <option value="DELAY_MILESTONE">Delay selected milestone</option>
          <option value="REPLACE_APPROACH">Replace approach (title below)</option>
          <option value="MODIFY_SCOPE">Modify scope (title below)</option>
          <option value="ADD_ENTITY">Add hypothetical requirement (title below)</option>
          <option value="REMOVE_RELATIONSHIP">
            Remove first outgoing relationship of selected
          </option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Title / scope text
        <input
          data-testid="graph-scenario-title"
          value={scenTitle}
          onChange={(e) => onScenTitleChange(e.target.value)}
          className="rounded-lg border border-outline-variant px-2 py-1"
          placeholder="For replace / modify / add"
        />
      </label>
      <label className="flex flex-col gap-1">
        Delay (days)
        <input
          data-testid="graph-scenario-days"
          value={scenDays}
          onChange={(e) => onScenDaysChange(e.target.value)}
          inputMode="numeric"
          className="rounded-lg border border-outline-variant px-2 py-1"
        />
      </label>
      <button
        type="button"
        data-testid="graph-scenario-add-op"
        onClick={onAddScenarioOp}
        disabled={!hasSelection}
        className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
      >
        Add operation for selected node
      </button>
      <ul className="flex flex-col gap-1">
        {scenarioOps.map((op, i) => (
          <li
            key={i}
            data-testid="graph-scenario-op"
            className="flex items-center justify-between rounded-lg border border-outline-variant p-2"
          >
            <span>{describeOp(op)}</span>
            <button
              type="button"
              data-testid="graph-scenario-remove-op"
              onClick={() => onRemoveScenarioOp(i)}
              className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs hover:bg-surface-container"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-testid="graph-scenario-run"
        onClick={() => void onRunScenario()}
        disabled={scenarioBusy || scenarioOps.length === 0}
        className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
      >
        Run scenario
      </button>
      {scenarioError ? (
        <p data-testid="graph-scenario-error" className="text-error">
          {scenarioError}
        </p>
      ) : null}
      {scenarioResult ? (
        <div data-testid="graph-scenario-result" className="flex flex-col gap-1">
          <p>Applied {scenarioResult.appliedOps.length} operation(s)</p>
          <ul className="flex flex-col gap-1">
            {scenarioResult.appliedOps.map((a) => (
              <li
                key={a.index}
                data-testid="graph-scenario-applied"
                className="rounded-lg border border-outline-variant p-2"
              >
                {a.summary}
              </li>
            ))}
          </ul>
          <ul className="flex flex-col gap-1">
            {scenarioResult.impacts.map((r) => (
              <li
                key={r.entityId}
                data-testid="graph-scenario-impact"
                className="rounded-lg border border-outline-variant p-2"
              >
                {r.entityId}: {r.summary.total} affected ({r.summary.direct} direct)
              </li>
            ))}
          </ul>
          <button
            type="button"
            data-testid="graph-scenario-discard"
            onClick={onDiscardScenario}
            className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
          >
            Discard scenario
          </button>
        </div>
      ) : null}
    </div>
  );
}
