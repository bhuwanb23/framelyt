"use client";

import type { JSX } from "react";
import type { GraphChangeProposal, GraphCompareResult } from "@onesource/shared";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): JSX moved verbatim; state stays in GraphExplorer, threaded via
// props.
export type GraphProposalAction = "submit" | "approve" | "reject" | "cancel" | "apply";

export interface GraphProposalsPanelProps {
  propError: string | null;
  propList: GraphChangeProposal[];
  propSelectedId: string | null;
  onSelectProposal: (id: string) => void;
  propSelected: GraphChangeProposal | null;
  propApprovedOps: number[];
  onToggleOp: (index: number, checked: boolean) => void;
  propBusy: boolean;
  onPreviewProposal: () => void;
  onRunProposalAction: (action: GraphProposalAction) => void;
  propPreview: GraphCompareResult | null;
}

export function GraphProposalsPanel({
  propError,
  propList,
  propSelectedId,
  onSelectProposal,
  propSelected,
  propApprovedOps,
  onToggleOp,
  propBusy,
  onPreviewProposal,
  onRunProposalAction,
  propPreview,
}: GraphProposalsPanelProps): JSX.Element {
  return (
    <div data-testid="graph-proposals-panel" className="flex flex-col gap-2 text-sm">
      <p style={{ color: "var(--on-surface-variant)" }}>
        Graph change proposals: a member prepares updates, an owner/admin approves (the proposer
        cannot approve their own), and applying executes each approved operation through the owning
        product-brain/relationship services. Nothing changes in the canonical graph until approval +
        apply.
      </p>
      {propError ? (
        <p data-testid="graph-proposals-error" className="text-error">
          {propError}
        </p>
      ) : null}
      {propList.length === 0 ? (
        <p data-testid="graph-proposals-empty" style={{ color: "var(--on-surface-variant)" }}>
          No proposals yet. Select a node and use “Prepare updates for related artifacts”.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {propList.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                data-testid={`graph-proposal-item-${i}`}
                onClick={() => onSelectProposal(p.id)}
                className={`w-full rounded-lg border border-outline-variant px-2 py-1 text-left text-xs hover:bg-surface-container ${
                  p.id === propSelectedId ? "border-blue-400" : ""
                }`}
              >
                {p.title} · {p.status} · {p.ops.length} op(s) · {p.affected.length} affected
              </button>
            </li>
          ))}
        </ul>
      )}
      {propSelected ? (
        <div data-testid="graph-proposal-detail" className="flex flex-col gap-2">
          <p className="text-xs">
            <strong>{propSelected.title}</strong> · status {propSelected.status} · proposed by{" "}
            {propSelected.proposedBy.slice(0, 8)}
            {propSelected.decidedBy ? ` · decided by ${propSelected.decidedBy.slice(0, 8)}` : ""}
          </p>
          <ul className="flex flex-col gap-1">
            {propSelected.ops.map((op, i) => {
              const label =
                op.type === "UPDATE_ENTITY"
                  ? `Update ${op.entityId.slice(0, 8)}${op.title ? `: title "${op.title}"` : ""}${op.status ? `: status ${op.status}` : ""}`
                  : op.type === "ARCHIVE_ENTITY"
                    ? `Archive ${op.entityId.slice(0, 8)}`
                    : op.type === "ADD_RELATIONSHIP"
                      ? `Link ${op.sourceId.slice(0, 8)} → ${op.targetId.slice(0, 8)} (${op.relationshipType})`
                      : `Unlink relationship ${op.edgeId.slice(0, 8)}`;
              return (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    data-testid={`graph-proposal-op-${i}`}
                    checked={propApprovedOps.includes(i)}
                    disabled={propSelected.status !== "PENDING" || propBusy}
                    onChange={(e) => onToggleOp(i, e.target.checked)}
                  />
                  <span>{label}</span>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              data-testid="graph-proposal-preview"
              onClick={() => void onPreviewProposal()}
              disabled={propBusy}
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
            >
              Preview diff
            </button>
            {propSelected.status === "DRAFT" ? (
              <button
                type="button"
                data-testid="graph-proposal-submit"
                onClick={() => void onRunProposalAction("submit")}
                disabled={propBusy}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
              >
                Submit for review
              </button>
            ) : null}
            {propSelected.status === "PENDING" ? (
              <>
                <button
                  type="button"
                  data-testid="graph-proposal-approve"
                  onClick={() => void onRunProposalAction("approve")}
                  disabled={propBusy}
                  className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
                >
                  Approve selected
                </button>
                <button
                  type="button"
                  data-testid="graph-proposal-reject"
                  onClick={() => void onRunProposalAction("reject")}
                  disabled={propBusy}
                  className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
                >
                  Reject
                </button>
              </>
            ) : null}
            {propSelected.status === "DRAFT" || propSelected.status === "PENDING" ? (
              <button
                type="button"
                data-testid="graph-proposal-cancel"
                onClick={() => void onRunProposalAction("cancel")}
                disabled={propBusy}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
              >
                Cancel
              </button>
            ) : null}
            {propSelected.status === "APPROVED" || propSelected.status === "PARTIALLY_APPLIED" ? (
              <button
                type="button"
                data-testid="graph-proposal-apply"
                onClick={() => void onRunProposalAction("apply")}
                disabled={propBusy}
                className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container disabled:opacity-50"
              >
                {propSelected.status === "PARTIALLY_APPLIED"
                  ? "Retry failed operations"
                  : "Apply approved operations"}
              </button>
            ) : null}
          </div>
          {propPreview ? (
            <p data-testid="graph-proposal-preview-summary" className="text-xs">
              Preview vs current: +{propPreview.diff.summary.addedNodes} −
              {propPreview.diff.summary.removedNodes} ~{propPreview.diff.summary.modifiedNodes}{" "}
              nodes · +{propPreview.diff.summary.addedEdges} −
              {propPreview.diff.summary.removedEdges} ~{propPreview.diff.summary.modifiedEdges}{" "}
              relationships · {propPreview.diff.summary.statusChanges} status change(s)
            </p>
          ) : null}
          {propSelected.applyReport && propSelected.applyReport.results.length > 0 ? (
            <ul data-testid="graph-proposal-results" className="flex flex-col gap-1 text-xs">
              {propSelected.applyReport.results.map((r) => (
                <li key={r.index} className={r.ok ? "" : "text-error"}>
                  #{r.index} {r.type}:{" "}
                  {r.ok ? (r.skipped ? "skipped (already in desired state)" : "applied") : "failed"}
                  {r.error ? ` — ${r.error}` : ""}
                  {r.skipped && !r.ok ? " (not approved)" : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
