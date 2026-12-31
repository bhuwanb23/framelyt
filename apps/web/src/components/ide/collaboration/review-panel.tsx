"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { MemberDto, ReviewRequestDto } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { useSession } from "@/lib/auth-client";
import {
  actOnReview,
  createReview,
  type CollabTarget,
  listReviews,
  listWorkspaceMembers,
} from "@/lib/api/collaboration";
import { CollaborationClient } from "@/lib/realtime/collaboration-client";

// Stage 3.15.13–3.15.14: structured review requests for the active
// artifact. Lifecycle + governance live server-side (ReviewsService);
// this panel renders status, reviewer responses, and the legal actions
// for the current user. Stale reviews (target moved past baseVersion)
// are flagged and submission re-pins the version.

export function ReviewPanel({ target }: { target: CollabTarget | null }): JSX.Element {
  const artifactId = target?.targetId ?? null;
  const ide = useIde();
  const workspaceId = ide.workspaceId;
  const session = useSession();
  const currentUserId = session.data?.user?.id ?? null;
  const [reviews, setReviews] = useState<ReviewRequestDto[]>([]);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const bump = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!workspaceId) return;
    listWorkspaceMembers(workspaceId)
      .then(setMembers)
      .catch(() => setMembers([]));
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId || !artifactId) {
      setReviews([]);
      return;
    }
    let cancelled = false;
    listReviews(workspaceId, target?.targetType ?? "ARTIFACT", artifactId)
      .then((rows) => {
        if (!cancelled) setReviews(rows);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load reviews");
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, artifactId, reloadKey]);

  // Live updates: review.created / review.requested / review.decided are
  // broadcast to the artifact room.
  useEffect(() => {
    if (!target) return;
    const client = new CollaborationClient(target.room);
    client.connect();
    const off = client.on("event", (message) => {
      const payload = (message.payload ?? {}) as { type?: string; targetId?: string };
      if (
        typeof payload.type === "string" &&
        payload.type.startsWith("review.") &&
        payload.targetId === artifactId
      ) {
        bump();
      }
    });
    return () => {
      off();
      client.dispose();
    };
  }, [artifactId, bump]);

  const nameOf = useCallback(
    (userId: string): string => {
      if (userId === currentUserId) return "You";
      const m = members.find((mm) => mm.userId === userId);
      return m?.name ?? userId.slice(0, 8);
    },
    [members, currentUserId],
  );

  async function act(reviewId: string, action: string, note?: string): Promise<void> {
    if (!workspaceId) return;
    setError(null);
    try {
      await actOnReview(workspaceId, reviewId, {
        action: action as never,
        ...(note ? { note } : {}),
      });
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function submitCreate(): Promise<void> {
    if (!workspaceId || !artifactId || !title.trim() || selected.length === 0) return;
    setError(null);
    try {
      await createReview(workspaceId, {
        targetType: (target?.targetType ?? "ARTIFACT") as never,
        targetId: artifactId,
        title: title.trim(),
        reviewerIds: selected,
      });
      setTitle("");
      setSelected([]);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create review");
    }
  }

  if (!artifactId) {
    return (
      <p
        data-testid="review-panel-empty"
        className="text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        Open an artifact to request reviews.
      </p>
    );
  }

  return (
    <div data-testid="review-panel" className="flex flex-col gap-2">
      {error ? (
        <p data-testid="review-error" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      <ul data-testid="review-list" className="flex flex-col gap-2">
        {reviews.map((review) => {
          const mine = review.reviewers.find((r) => r.userId === currentUserId);
          const isRequester = review.requesterId === currentUserId;
          const terminal = ["APPROVED", "REJECTED", "CANCELLED"].includes(review.status);
          return (
            <li
              key={review.id}
              data-testid="review-item"
              data-review-id={review.id}
              data-status={review.status}
              className="rounded-lg border border-outline-variant p-2 text-xs"
              style={{ borderColor: "var(--outline-variant)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{review.title}</span>
                <span data-testid="review-status">{review.status}</span>
              </div>
              {review.stale ? (
                <p data-testid="review-stale" className="text-warning">
                  Target changed since this review was pinned (v{review.baseVersion} → v
                  {review.currentVersion}). Resubmit to revalidate.
                </p>
              ) : null}
              {review.decisionNote ? <p>{review.decisionNote}</p> : null}
              <ul
                className="mt-1 flex flex-col gap-0.5"
                style={{ color: "var(--on-surface-variant)" }}
              >
                {review.reviewers.map((r) => (
                  <li key={r.userId} data-testid="review-reviewer" data-user-id={r.userId}>
                    {nameOf(r.userId)}: {r.state}
                    {r.note ? ` — ${r.note}` : ""}
                  </li>
                ))}
              </ul>
              {!terminal ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {isRequester &&
                  (review.status === "DRAFT" || review.status === "CHANGES_REQUESTED") ? (
                    <button
                      type="button"
                      data-testid="review-submit"
                      className="rounded-lg border border-outline-variant px-2 py-0.5"
                      onClick={() => void act(review.id, "submit")}
                    >
                      Submit for review
                    </button>
                  ) : null}
                  {mine && mine.state === "PENDING" && review.status === "REQUESTED" ? (
                    <button
                      type="button"
                      data-testid="review-start"
                      className="rounded-lg border border-outline-variant px-2 py-0.5"
                      onClick={() => void act(review.id, "start")}
                    >
                      Start review
                    </button>
                  ) : null}
                  {mine &&
                  mine.state === "PENDING" &&
                  (review.status === "REQUESTED" || review.status === "IN_REVIEW") ? (
                    <>
                      <button
                        type="button"
                        data-testid="review-approve"
                        className="rounded-lg border border-outline-variant px-2 py-0.5"
                        onClick={() => void act(review.id, "approve")}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        data-testid="review-changes"
                        className="rounded-lg border border-outline-variant px-2 py-0.5"
                        onClick={() => {
                          const note = window.prompt("What needs to change?");
                          if (note) void act(review.id, "request_changes", note);
                        }}
                      >
                        Request changes
                      </button>
                      <button
                        type="button"
                        data-testid="review-reject"
                        className="rounded-lg border border-outline-variant px-2 py-0.5"
                        onClick={() => {
                          const note = window.prompt("Rejection reason (required)?");
                          if (note) void act(review.id, "reject", note);
                        }}
                      >
                        Reject
                      </button>
                    </>
                  ) : null}
                  {isRequester && review.status !== "DRAFT" ? (
                    <button
                      type="button"
                      data-testid="review-cancel"
                      className="rounded-lg border border-outline-variant px-2 py-0.5"
                      onClick={() => void act(review.id, "cancel")}
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-1">
        <input
          data-testid="review-title-input"
          aria-label="Review title"
          className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
          placeholder="Review title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="flex flex-wrap gap-1" data-testid="review-reviewer-picker">
          {members
            .filter((m) => m.userId !== currentUserId)
            .map((m) => {
              const on = selected.includes(m.userId);
              return (
                <button
                  key={m.userId}
                  type="button"
                  data-testid="review-reviewer-option"
                  data-user-id={m.userId}
                  aria-pressed={on}
                  className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
                  style={on ? { borderColor: "var(--accent, #2563eb)" } : undefined}
                  onClick={() =>
                    setSelected((prev) =>
                      on ? prev.filter((id) => id !== m.userId) : [...prev, m.userId],
                    )
                  }
                >
                  {m.name}
                </button>
              );
            })}
        </div>
        <button
          type="button"
          data-testid="review-create"
          className="rounded-lg border border-outline-variant px-2 py-1 text-xs"
          disabled={!title.trim() || selected.length === 0}
          onClick={() => void submitCreate()}
        >
          Create review draft
        </button>
      </div>
    </div>
  );
}
