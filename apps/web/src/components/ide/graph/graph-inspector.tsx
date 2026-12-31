"use client";

import type { JSX } from "react";
import type {
  GraphChangeProposal,
  GraphEdgeDto,
  GraphImpactChangeType,
  GraphImpactReport,
  GraphNodeDto,
} from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export interface GraphInspectorProps {
  selected: GraphNodeDto | null;
  onFocusEntity: (id: string) => void;
  simChangeType: GraphImpactChangeType;
  onSimChangeTypeChange: (value: GraphImpactChangeType) => void;
  onRunSimulation: () => void;
  simBusy: boolean;
  simReport: GraphImpactReport | null;
  onClearSimulation: () => void;
  simError: string | null;
  prepTitle: string;
  onPrepTitleChange: (value: string) => void;
  prepStatus: string;
  onPrepStatusChange: (value: string) => void;
  prepArchive: boolean;
  onPrepArchiveChange: (value: boolean) => void;
  onPrepareProposal: () => void;
  prepBusy: boolean;
  prepError: string | null;
  prepProposal: GraphChangeProposal | null;
  onSelect: (id: string) => void;
  outgoing: GraphEdgeDto[];
  incoming: GraphEdgeDto[];
  nodesById: Map<string, GraphNodeDto>;
}

export function GraphInspector({
  selected,
  onFocusEntity,
  simChangeType,
  onSimChangeTypeChange,
  onRunSimulation,
  simBusy,
  simReport,
  onClearSimulation,
  simError,
  prepTitle,
  onPrepTitleChange,
  prepStatus,
  onPrepStatusChange,
  prepArchive,
  onPrepArchiveChange,
  onPrepareProposal,
  prepBusy,
  prepError,
  prepProposal,
  onSelect,
  outgoing,
  incoming,
  nodesById,
}: GraphInspectorProps): JSX.Element {
  return (
    <aside
      data-testid="graph-inspector"
      className="w-64 shrink-0 rounded-lg border border-outline-variant p-3 text-sm"
    >
      {selected ? (
        <div>
          <p data-testid="graph-inspector-title" className="font-semibold">
            {selected.title}
          </p>
          <p className="mt-1" style={{ color: "var(--on-surface-variant)" }}>
            {selected.kind} · {selected.status}
          </p>
          <p className="mt-1" style={{ color: "var(--on-surface-variant)" }}>
            Depth {selected.depth} · Evidence {selected.evidenceCount}
            {selected.stale ? " · Stale" : ""}
          </p>
          <div className="mt-2">
            <button
              type="button"
              data-testid="graph-inspector-expand"
              onClick={() => void onFocusEntity(selected.id)}
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
            >
              Expand around
            </button>
          </div>
          <div className="mt-3 border-t pt-2" data-testid="graph-inspector-simulate">
            <p className="font-medium">Simulate change</p>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <select
                data-testid="graph-inspector-simulate-type"
                value={simChangeType}
                onChange={(e) => onSimChangeTypeChange(e.target.value as GraphImpactChangeType)}
                className="rounded-lg border border-outline-variant px-1 py-0.5 text-xs"
              >
                <option value="REMOVE">Remove</option>
                <option value="UPDATE">Update</option>
                <option value="ARCHIVE">Archive</option>
              </select>
              <button
                type="button"
                data-testid="graph-inspector-simulate-run"
                disabled={simBusy}
                onClick={() => void onRunSimulation()}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
              >
                Simulate
              </button>
              {simReport ? (
                <button
                  type="button"
                  data-testid="graph-impact-clear"
                  onClick={onClearSimulation}
                  className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
                >
                  Clear simulation
                </button>
              ) : null}
            </div>
            {simError ? (
              <p data-testid="graph-impact-error" className="mt-1 text-error">
                {simError}
              </p>
            ) : null}
            <div data-testid="graph-prepare-panel" className="mt-2 flex flex-col gap-1">
              <p style={{ color: "var(--on-surface-variant)" }}>
                Prepare updates for related artifacts
              </p>
              <input
                data-testid="graph-prepare-title"
                value={prepTitle}
                onChange={(e) => onPrepTitleChange(e.target.value)}
                placeholder="New title (optional)"
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
              />
              <select
                data-testid="graph-prepare-status"
                value={prepStatus}
                onChange={(e) => onPrepStatusChange(e.target.value)}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
              >
                <option value="">No status change</option>
                <option value="DRAFT">DRAFT</option>
                <option value="ACTIVE">ACTIVE</option>
              </select>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  data-testid="graph-prepare-archive"
                  checked={prepArchive}
                  onChange={(e) => onPrepArchiveChange(e.target.checked)}
                />
                Archive entity
              </label>
              <button
                type="button"
                data-testid="graph-prepare-run"
                onClick={() => void onPrepareProposal()}
                disabled={prepBusy}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
              >
                Prepare change proposal
              </button>
              {prepError ? (
                <p data-testid="graph-prepare-error" className="text-error">
                  {prepError}
                </p>
              ) : null}
              {prepProposal ? (
                <p
                  data-testid="graph-proposal-card"
                  className="rounded-lg border border-outline-variant p-2"
                >
                  Proposal {prepProposal.id.slice(0, 8)} · {prepProposal.status} ·{" "}
                  {prepProposal.ops.length} op(s) · {prepProposal.affected.length} affected — review
                  and approval happen in the proposal panel; nothing is applied yet.
                </p>
              ) : null}
            </div>
            {simReport && simReport.entityId === selected.id ? (
              <div data-testid="graph-impact-panel" className="mt-2">
                <p style={{ color: "var(--on-surface-variant)" }}>
                  {simReport.summary.total} affected ({simReport.summary.direct} direct,{" "}
                  {simReport.summary.transitive} transitive)
                </p>
                {simReport.affectedNodes.length === 0 ? (
                  <p
                    data-testid="graph-impact-empty"
                    style={{ color: "var(--on-surface-variant)" }}
                  >
                    Nothing else is affected.
                  </p>
                ) : (
                  <ul className="mt-1 flex flex-col gap-1">
                    {simReport.affectedNodes.map((n) => (
                      <li
                        key={n.entityId}
                        data-testid="graph-impact-node"
                        className="rounded-lg border border-outline-variant p-1.5"
                      >
                        <button
                          type="button"
                          className="hover:underline"
                          onClick={() => onSelect(n.entityId)}
                        >
                          {n.title}
                        </button>{" "}
                        <span style={{ color: "var(--on-surface-variant)" }}>
                          ({n.kind} · depth {n.depth} · {n.direct ? "direct" : "transitive"} ·{" "}
                          {n.certainty})
                        </span>
                        <span className="block" style={{ color: "var(--on-surface-variant)" }}>
                          {n.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
          <p className="mt-2 font-medium">Depends on / leads to ({outgoing.length})</p>
          <ul className="mt-1 flex flex-col gap-1">
            {outgoing.map((e) => (
              <li key={e.id} data-testid="graph-inspector-outgoing" className="text-xs">
                {e.type} → {nodesById.get(e.targetId)?.title ?? e.targetId}
              </li>
            ))}
          </ul>
          <p className="mt-2 font-medium">Linked from ({incoming.length})</p>
          <ul className="mt-1 flex flex-col gap-1">
            {incoming.map((e) => (
              <li key={e.id} data-testid="graph-inspector-incoming" className="text-xs">
                {nodesById.get(e.sourceId)?.title ?? e.sourceId} —{e.type}→ {selected.title}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p style={{ color: "var(--on-surface-variant)" }}>Select a node to inspect it.</p>
      )}
    </aside>
  );
}
