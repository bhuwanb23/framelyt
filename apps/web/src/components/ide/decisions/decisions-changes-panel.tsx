"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CHANGE_REQUEST_TRANSITIONS,
  type ChangeRequestDto,
  type ChangeRequestStatus,
  type DecisionDto,
} from "@onesource/shared";
import {
  createChangeRequest,
  listChangeRequests,
  transitionChangeRequest,
} from "../../../lib/api/decisions";

/**
 * Stage 3.11.12 change requests panel: create drafts, track the
 * lifecycle (submit → analyze → review → approve/reject …) with
 * guarded transitions. Operations are recorded, never applied
 * (application arrives in 3.11.13+).
 */

const NEXT_LABELS: Record<ChangeRequestStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submit",
  ANALYZING: "Analyze",
  READY_FOR_REVIEW: "Ready for review",
  APPROVED: "Approve",
  REJECTED: "Reject",
  APPLYING: "Apply",
  APPLIED: "Mark applied",
  FAILED: "Mark failed",
  CANCELLED: "Cancel",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--border, #e4e4e7)",
  borderRadius: 6,
  padding: "4px 8px",
  background: "transparent",
  color: "inherit",
  fontSize: 14,
  width: "100%",
};

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--border, #e4e4e7)",
  borderRadius: 6,
  padding: "2px 8px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

export function DecisionsChangesPanel({
  projectId,
  decision,
}: {
  projectId: string;
  decision: DecisionDto | null;
}) {
  const [requests, setRequests] = useState<ChangeRequestDto[]>([]);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setRequests(await listChangeRequests(projectId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load change requests");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!projectId || !title.trim() || !reason.trim()) return;
    try {
      await createChangeRequest(projectId, {
        title: title.trim(),
        reason: reason.trim(),
        initiatingDecisionId: decision?.id ?? null,
      });
      setTitle("");
      setReason("");
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create change request");
    }
  };

  const transition = async (req: ChangeRequestDto, action: ChangeRequestStatus) => {
    try {
      await transitionChangeRequest(req.id, { action, expectedVersion: req.version });
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transition failed");
    }
  };

  return (
    <section
      aria-label="Change requests"
      style={{
        border: "1px solid var(--border, #e4e4e7)",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Change requests
      </h4>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "#dc2626", margin: 0 }}>
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <span className="text-sm">
              {r.changeKey ?? "CHG-?"} · {r.title} · {r.status} · v{r.version}
            </span>
            {(CHANGE_REQUEST_TRANSITIONS[r.status] ?? []).map((action) => (
              <button
                key={action}
                type="button"
                style={btnStyle}
                onClick={() => void transition(r, action)}
              >
                {NEXT_LABELS[action]}
              </button>
            ))}
          </li>
        ))}
      </ul>
      {requests.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--muted)", margin: 0 }}>
          No change requests yet.
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <input
          aria-label="Change request title"
          style={inputStyle}
          placeholder="Change request title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          aria-label="Change request reason"
          style={inputStyle}
          placeholder="Reason for change"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button
          type="button"
          disabled={!title.trim() || !reason.trim()}
          onClick={() => void create()}
          style={{
            ...btnStyle,
            alignSelf: "flex-start",
            fontSize: 14,
            opacity: title.trim() && reason.trim() ? 1 : 0.55,
          }}
        >
          Create change request
        </button>
      </div>
    </section>
  );
}
