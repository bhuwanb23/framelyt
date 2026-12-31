"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { PresentationActivityEntry, PresentationComment } from "@onesource/shared";
import {
  createPresentationComment,
  getPresentationActivity,
  listPresentationComments,
  resolvePresentationComment,
  transitionPresentation,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.19: review panel — threaded comments anchored to
 * the selected slide, @mention support via the body text,
 * resolve/reopen, deck activity trail, and request-review via
 * the existing lifecycle transition (submit -> IN_REVIEW).
 * Review-workflow scope only: no realtime co-editing.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  width: "100%",
  background: "transparent",
  color: "inherit",
};

interface CommentsPanelProps {
  deckId: string;
  deckVersion: number;
  deckStatus: string;
  selectedSlideId: string;
  onSelectSlide: (slideId: string) => void;
  onChanged: () => void;
  onNotice: (message: string) => void;
}

export function CommentsPanel({
  deckId,
  deckVersion,
  deckStatus,
  selectedSlideId,
  onSelectSlide,
  onChanged,
  onNotice,
}: CommentsPanelProps): JSX.Element {
  const [comments, setComments] = useState<PresentationComment[]>([]);
  const [activity, setActivity] = useState<PresentationActivityEntry[]>([]);
  const [body, setBody] = useState("");
  const [attachToSlide, setAttachToSlide] = useState(true);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [rows, trail] = await Promise.all([
        listPresentationComments(deckId),
        getPresentationActivity(deckId),
      ]);
      setComments(rows);
      setActivity(trail);
    } catch {
      setComments([]);
      setActivity([]);
    }
  }, [deckId]);

  useEffect(() => {
    setBody("");
    setReplyToId(null);
    void reload();
  }, [reload]);

  const run = async (action: () => Promise<unknown>, notice: string) => {
    setBusyLocal(true);
    setError(null);
    try {
      await action();
      onNotice(notice);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const submit = () =>
    void run(async () => {
      await createPresentationComment(deckId, {
        body: body.trim(),
        slideId: attachToSlide && selectedSlideId ? selectedSlideId : null,
        parentId: replyToId,
      });
      setBody("");
      setReplyToId(null);
    }, "Comment posted.");

  const toggleResolve = (comment: PresentationComment) =>
    void run(
      async () => {
        await resolvePresentationComment(deckId, comment.id, {
          resolved: comment.resolvedAt === null,
        });
      },
      comment.resolvedAt === null ? "Comment resolved." : "Comment reopened.",
    );

  const requestReview = () =>
    void run(async () => {
      await transitionPresentation(deckId, {
        action: "submit",
        expectedVersion: deckVersion,
      });
      onChanged();
    }, "Review requested.");

  const byId = new Map(comments.map((c) => [c.id, c]));
  const roots = comments.filter((c) => c.parentId === null || !byId.has(c.parentId));
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id);

  const renderComment = (comment: PresentationComment, isReply: boolean): JSX.Element => (
    <div key={comment.id} className={isReply ? "pl-4" : ""}>
      <p
        className="text-xs"
        style={comment.resolvedAt ? { color: "var(--on-surface-variant)" } : undefined}
      >
        {comment.body}
      </p>
      <div
        className="flex flex-wrap items-center gap-1 text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        {comment.slideId ? (
          <button
            type="button"
            style={btnStyle}
            aria-label={`Go to slide ${comment.slideId}`}
            onClick={() => onSelectSlide(comment.slideId ?? "")}
          >
            Slide {comment.slideId.slice(0, 8)}...
          </button>
        ) : null}
        {comment.elementId ? <span>element {comment.elementId}</span> : null}
        {comment.mentions.length > 0 ? <span>{comment.mentions.length} mentioned</span> : null}
        {comment.resolvedAt ? <span style={{ color: "#15803d" }}>resolved</span> : null}
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal}
          aria-label={`Reply to comment ${comment.id}`}
          onClick={() => setReplyToId(comment.id)}
        >
          Reply
        </button>
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal}
          aria-label={`${comment.resolvedAt ? "Reopen" : "Resolve"} comment ${comment.id}`}
          onClick={() => toggleResolve(comment)}
        >
          {comment.resolvedAt ? "Reopen" : "Resolve"}
        </button>
      </div>
      {repliesOf(comment.id).map((reply) => renderComment(reply, true))}
    </div>
  );

  return (
    <section aria-label="Review comments" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        REVIEW &amp; COMMENTS
      </h3>

      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal || deckStatus !== "DRAFT"}
          aria-label="Request review"
          onClick={requestReview}
        >
          Request review
        </button>
      </div>

      {replyToId ? (
        <div className="flex items-center gap-2 text-xs">
          <span>Replying to a comment</span>
          <button
            type="button"
            style={btnStyle}
            aria-label="Cancel reply"
            onClick={() => setReplyToId(null)}
          >
            Cancel reply
          </button>
        </div>
      ) : null}

      <textarea
        aria-label="Comment body"
        style={inputStyle}
        rows={3}
        placeholder="Add a comment... (@handle mentions a teammate)"
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          aria-label="Attach comment to selected slide"
          checked={attachToSlide}
          disabled={!selectedSlideId}
          onChange={(e) => setAttachToSlide(e.target.checked)}
        />
        Attach to selected slide
      </label>
      <div>
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal || !body.trim()}
          aria-label="Post comment"
          onClick={submit}
        >
          Post comment
        </button>
      </div>

      {comments.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No comments yet — start the review thread.
        </p>
      ) : (
        <div className="flex flex-col gap-2">{roots.map((root) => renderComment(root, false))}</div>
      )}

      {activity.length > 0 ? (
        <div>
          <h4 className="text-xs font-medium" style={{ color: "var(--on-surface-variant)" }}>
            ACTIVITY
          </h4>
          <ul className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            {activity.slice(0, 20).map((entry) => (
              <li key={entry.id}>
                {entry.action} · {entry.createdAt.slice(0, 16).replace("T", " ")}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p className="text-xs" role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
