"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { ApprovalDto, ApprovalHistoryEventDto } from "@onesource/shared";
import {
  applyApproval,
  approveApproval,
  getApproval,
  getApprovalHistory,
  listApprovals,
  rejectApproval,
  requestRevisionApproval,
  submitApproval,
} from "@/lib/api/approvals";
import { cn } from "@/lib/utils";

/**
 * 3.2.11: in-panel proposed-change review card. Shows the before/after
 * diff, the affected artifact, and the same Stage 2 approval actions the
 * Overview workflow uses. Approval stays bound to the proposal's base
 * version; a stale base surfaces as a refresh-and-retry notice.
 */
export function ApprovalCard({
  approvalId,
  projectId,
  onOpenArtifact,
  onPreviewArtifact,
  onChanged,
}: {
  approvalId: string;
  projectId?: string;
  onOpenArtifact?: (artifactId: string, title: string) => void;
  onPreviewArtifact?: (artifactId: string, title: string) => void;
  onChanged?: () => void;
}): JSX.Element {
  const [approval, setApproval] = useState<ApprovalDto | null>(null);
  const [history, setHistory] = useState<ApprovalHistoryEventDto[] | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (): Promise<void> => {
    try {
      let dto: ApprovalDto;
      try {
        dto = await getApproval(approvalId);
      } catch {
        // The run metadata may carry a staged-change id instead of the
        // approval id (older update_draft path). Resolve via the list.
        if (!projectId) throw new Error("Approval not found");
        const rows = await listApprovals(projectId);
        const found = rows.find((r) => r.id === approvalId || r.stagedChangeId === approvalId);
        if (!found) throw new Error("Approval not found");
        dto = found;
      }
      setApproval(dto);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the proposed change");
    }
  }, [approvalId, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (
    kind: "submit" | "approve" | "apply" | "reject" | "revision",
  ): Promise<void> => {
    if (!approval || busy) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "submit") await submitApproval(approval.id);
      else if (kind === "approve") await approveApproval(approval.id, approval.baseVersion, note);
      else if (kind === "apply") await applyApproval(approval.id);
      else if (kind === "reject") await rejectApproval(approval.id, note);
      else await requestRevisionApproval(approval.id, note);
      setNote("");
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const toggleHistory = async (): Promise<void> => {
    if (!approval) return;
    const next = !showHistory;
    setShowHistory(next);
    if (next && history === null) {
      try {
        setHistory(await getApprovalHistory(approval.id));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load history");
      }
    }
  };

  if (error && !approval) {
    return (
      <div
        className="mt-2 rounded-lg border border-outline-variant p-2 text-xs"
        style={{ borderColor: "var(--outline-variant)" }}
      >
        <span className="font-semibold">Proposed change</span>{" "}
        <span style={{ color: "var(--on-surface-variant)" }}>could not be loaded ({error}).</span>{" "}
        <button type="button" className="underline" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }
  if (!approval) {
    return <p className="mt-2 text-xs">Loading the proposed change…</p>;
  }

  const stale = /stale|version|conflict/i.test(error);
  const terminal = ["APPLIED", "REJECTED", "CANCELLED"].includes(approval.state);

  return (
    <div
      className="mt-2 rounded-lg border border-outline-variant p-2"
      style={{ borderColor: "var(--outline-variant)" }}
      aria-label="Proposed change review"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold">Proposed change</span>
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[11px] font-medium",
            approval.state === "APPLIED"
              ? "bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100"
              : approval.state === "REJECTED" || approval.state === "CANCELLED"
                ? "bg-error-container text-on-error-container"
                : "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
          )}
        >
          {approval.state.replace(/_/g, " ")}
        </span>
        <span className="text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          based on v{approval.baseVersion}
        </span>
      </div>

      <p className="mt-1 text-xs">
        Affected artifact:{" "}
        {onOpenArtifact ? (
          <button
            type="button"
            className="underline"
            aria-label={`Open affected artifact ${approval.targetTitle}`}
            onClick={() => onOpenArtifact(approval.targetArtifactId, approval.targetTitle)}
          >
            {approval.targetTitle}
          </button>
        ) : (
          approval.targetTitle
        )}{" "}
        {onPreviewArtifact ? (
          <button
            type="button"
            className="rounded-lg border border-outline-variant px-1.5 py-0.5 text-[11px] hover:bg-surface-container"
            aria-label={`Preview affected artifact ${approval.targetTitle}`}
            onClick={() => onPreviewArtifact(approval.targetArtifactId, approval.targetTitle)}
          >
            Preview
          </button>
        ) : null}
      </p>
      {approval.preview ? (
        <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
          {approval.preview}
        </p>
      ) : null}
      {approval.note ? (
        <p className="mt-1 text-xs">
          Note: <span style={{ color: "var(--on-surface-variant)" }}>{approval.note}</span>
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-1">
        <button
          type="button"
          className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
          onClick={() => setShowDiff((v) => !v)}
          aria-expanded={showDiff}
        >
          {showDiff ? "Hide before / after" : "Before / after"}
        </button>
        <button
          type="button"
          className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
          onClick={() => void toggleHistory()}
          aria-expanded={showHistory}
        >
          {showHistory ? "Hide history" : "History"}
        </button>
      </div>

      {showDiff ? (
        <div className="mt-2 grid gap-2">
          <div>
            <p className="text-[11px] font-semibold" style={{ color: "var(--on-surface-variant)" }}>
              Before (v{approval.baseVersion})
            </p>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-surface-container p-2 text-[11px]">
              {approval.beforeContent || "(empty)"}
            </pre>
          </div>
          <div>
            <p className="text-[11px] font-semibold" style={{ color: "var(--on-surface-variant)" }}>
              Proposed
            </p>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-surface-container p-2 text-[11px]">
              {approval.afterContent || "(empty)"}
            </pre>
          </div>
          {approval.textDiff.removedLines.length > 0 || approval.textDiff.addedLines.length > 0 ? (
            <div className="text-[11px]">
              {approval.textDiff.removedLines.map((line, i) => (
                <p key={`r-${i}`} className="text-error">
                  − {line}
                </p>
              ))}
              {approval.textDiff.addedLines.map((line, i) => (
                <p key={`a-${i}`} className="text-emerald-600 dark:text-emerald-400">
                  + {line}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {showHistory ? (
        <ul className="mt-2 space-y-1 text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          {(history ?? []).map((h) => (
            <li key={h.id}>
              {h.action} · {new Date(h.at).toLocaleString()}
              {h.actorId ? ` · by ${h.actorId.slice(0, 8)}` : ""}
            </li>
          ))}
          {history !== null && history.length === 0 ? <li>No history yet.</li> : null}
        </ul>
      ) : null}

      {!terminal ? (
        <div className="mt-2">
          <label
            className="text-[11px]"
            style={{ color: "var(--on-surface-variant)" }}
            htmlFor={`approval-note-${approval.id}`}
          >
            Decision note (optional)
          </label>
          <input
            id={`approval-note-${approval.id}`}
            className="mt-1 w-full rounded-lg border border-outline-variant px-2 py-1 text-xs"
            style={{ borderColor: "var(--outline-variant)" }}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why approve, reject, or revise?"
          />
          <div className="mt-2 flex flex-wrap gap-1">
            {approval.state === "DRAFT" ? (
              <button
                type="button"
                className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
                disabled={busy}
                onClick={() => void act("submit")}
              >
                Submit for review
              </button>
            ) : null}
            {approval.state === "SUBMITTED" || approval.state === "UNDER_REVIEW" ? (
              <>
                <button
                  type="button"
                  className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
                  disabled={busy}
                  onClick={() => void act("approve")}
                >
                  Approve &amp; apply
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
                  disabled={busy}
                  onClick={() => void act("reject")}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
                  disabled={busy}
                  onClick={() => void act("revision")}
                >
                  Request revision
                </button>
              </>
            ) : null}
            {approval.state === "APPROVED" ? (
              <button
                type="button"
                className="rounded-lg bg-primary px-2 py-1 text-xs font-medium text-on-primary hover:bg-primary/90"
                disabled={busy}
                onClick={() => void act("apply")}
              >
                Apply approved change
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-[11px]" style={{ color: "var(--on-surface-variant)" }}>
          {approval.state === "APPLIED"
            ? "Applied. The artifact has a new version; this record is its history."
            : "Closed without applying. Canonical state was not changed."}
        </p>
      )}

      {error ? (
        <div role="alert" className="mt-2">
          <p className="text-xs text-error">{error}</p>
          {stale ? (
            <p className="mt-1 text-xs">
              This proposal is based on an older version.{" "}
              <button type="button" className="underline" onClick={() => void load()}>
                Refresh to see the current state
              </button>{" "}
              before deciding.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
