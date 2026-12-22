"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  MemberDto,
  RequirementDto,
  RequirementReviewAction,
  RequirementReviewDto,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import {
  listReviews,
  listWorkspaceMembers,
  recordReview,
  updateRequirement,
} from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";
const btnCls = "rounded border px-2.5 py-1 text-xs";

interface Props {
  requirement: RequirementDto | null;
  onChanged: (dto: RequirementDto) => void;
}

const ACTIONS: Array<{ action: RequirementReviewAction; label: string; from: string[] }> = [
  { action: "SUBMITTED", label: "Submit for review", from: ["DRAFT"] },
  { action: "APPROVED", label: "Approve", from: ["IN_REVIEW"] },
  { action: "CHANGES_REQUESTED", label: "Request changes", from: ["IN_REVIEW"] },
  { action: "REJECTED", label: "Reject", from: ["IN_REVIEW"] },
  { action: "SUPERSEDED", label: "Supersede", from: ["APPROVED"] },
];

/**
 * Stage 3.8.15 review & approval: lifecycle actions with rationale and
 * optional reviewer, immutable review history below. Approval is gated
 * server-side (criteria or recorded exception required).
 */
export function RequirementsReviewPanel({ requirement, onChanged }: Props) {
  const [rationale, setRationale] = useState("");
  const [reviewerId, setReviewerId] = useState("");
  const [reviews, setReviews] = useState<RequirementReviewDto[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [assigning, setAssigning] = useState(false);
  const { workspaceId } = useIde();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await listWorkspaceMembers(workspaceId);
        if (!cancelled) setMembers(rows);
      } catch {
        if (!cancelled) setMembers([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const reqId = requirement?.id;
  const version = requirement?.version;
  const load = useCallback(async () => {
    if (!reqId) return;
    try {
      setReviews(await listReviews(reqId));
    } catch {
      setReviews([]);
    }
  }, [reqId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  if (!requirement) {
    return <p className="text-sm text-muted-foreground">Select a requirement to review it.</p>;
  }
  const req = requirement;
  const gated = req.acceptanceCriteria.length === 0 && !req.criteriaException;

  async function act(action: RequirementReviewAction) {
    setBusy(action);
    setError(null);
    try {
      const res = await recordReview(req.id, {
        action,
        ...(rationale.trim() ? { rationale: rationale.trim() } : {}),
        ...(reviewerId.trim() ? { reviewerId: reviewerId.trim() } : {}),
      });
      onChanged(res.requirement);
      setRationale("");
      await load();
    } catch {
      setError(
        "Could not record the review action — lifecycle, role, or the approval gate rejected it.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function assignReviewer(userId: string) {
    setAssigning(true);
    setError(null);
    try {
      onChanged(
        await updateRequirement(req.id, {
          assignedReviewerId: userId || null,
          expectedVersion: req.version,
        }),
      );
    } catch {
      setError("Could not assign the reviewer — reload and try again.");
    } finally {
      setAssigning(false);
    }
  }

  const assigneeOptions = req.assignedReviewerId
    ? members.some((m) => m.userId === req.assignedReviewerId)
      ? members
      : [{ userId: req.assignedReviewerId, name: "Assigned user", email: "" }, ...members]
    : members;

  return (
    <div aria-label="Requirement review" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Review &amp; approval</h3>
      <p className="text-xs text-muted-foreground">
        Lifecycle: {req.lifecycle}
        {req.lifecycle === "SUBMITTED"
          ? " — a reviewer moves it to IN_REVIEW from the editor lifecycle select."
          : ""}
      </p>
      <label className={labelCls} htmlFor="req-assigned-reviewer">
        Assigned reviewer
      </label>
      <select
        id="req-assigned-reviewer"
        className={inputCls}
        value={req.assignedReviewerId ?? ""}
        disabled={assigning}
        onChange={(e) => void assignReviewer(e.target.value)}
      >
        <option value="">(unassigned)</option>
        {assigneeOptions.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.name}
            {m.email ? ` (${m.email})` : ""}
          </option>
        ))}
      </select>
      {req.lifecycle === "IN_REVIEW" && gated ? (
        <p className="text-xs text-destructive">
          Approval is gated: add acceptance criteria or record the exception first.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-review-rationale">
        Review rationale
      </label>
      <textarea
        id="req-review-rationale"
        className={inputCls}
        rows={2}
        value={rationale}
        onChange={(e) => setRationale(e.target.value)}
        placeholder="Why this decision — recorded immutably with the action."
      />
      <label className={labelCls} htmlFor="req-review-reviewer">
        Reviewer user ID (optional)
      </label>
      <input
        id="req-review-reviewer"
        className={inputCls}
        value={reviewerId}
        onChange={(e) => setReviewerId(e.target.value)}
        placeholder="Assigned reviewer"
      />
      <div className="flex flex-wrap gap-2">
        {ACTIONS.filter((a) => a.from.includes(req.lifecycle)).map((a) => (
          <button
            key={a.action}
            type="button"
            className={btnCls}
            disabled={busy !== null}
            onClick={() => void act(a.action)}
          >
            {busy === a.action ? "Recording…" : a.label}
          </button>
        ))}
      </div>
      {reviews.length > 0 ? (
        <ul aria-label="Review history" className="flex flex-col gap-1">
          {reviews.map((r) => (
            <li key={r.id} className="text-sm">
              <span className="font-medium">{r.action}</span>{" "}
              <span className="text-xs text-muted-foreground">
                {new Date(r.createdAt).toLocaleDateString()}
                {r.reviewerId ? ` · reviewer ${r.reviewerId}` : ""}
              </span>
              {r.rationale ? <span className="block text-xs">{r.rationale}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No review actions recorded yet.</p>
      )}
    </div>
  );
}
