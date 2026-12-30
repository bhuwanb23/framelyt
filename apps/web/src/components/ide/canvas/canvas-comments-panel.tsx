"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import {
  elementLabel,
  type CanvasActivityEntry,
  type CanvasCommentDto,
  type CanvasDocument,
} from "@onesource/shared";
import {
  createCanvasComment,
  listCanvasActivity,
  listCanvasComments,
  replyCanvasComment,
  resolveCanvasComment,
} from "@/lib/api/canvas";

/**
 * 3.6.16 comments panel: threaded discussion anchored to elements,
 * with an activity tab fed by the canvas audit stream. Mentions are
 * user ids (the review-request seam); posting is member-gated
 * server-side.
 */

function parseMentions(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .slice(0, 20);
}

function CommentThread({
  comment,
  depth,
  onReply,
  onResolve,
}: {
  comment: CanvasCommentDto;
  depth: number;
  onReply: (parentId: string, body: string, mentions: string[]) => void;
  onResolve: (commentId: string, resolved: boolean) => void;
}): JSX.Element {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  return (
    <div className={depth > 0 ? "ml-4 border-l pl-2" : ""}>
      <div className="rounded border p-2">
        <p className="text-xs">
          <span className="font-semibold">{comment.authorName}</span>
          {comment.elementLabel ? (
            <span style={{ color: "var(--muted)" }}> on {comment.elementLabel}</span>
          ) : null}
          <span style={{ color: "var(--muted)" }}>
            {" "}
            · {new Date(comment.createdAt).toLocaleString()}
          </span>
        </p>
        <p className="mt-1 text-xs">{comment.body}</p>
        {comment.mentions.length > 0 ? (
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Mentions: {comment.mentions.join(", ")}
          </p>
        ) : null}
        <div className="mt-1 flex gap-2 text-xs">
          <button
            type="button"
            className="rounded border px-1.5 py-0.5"
            onClick={() => setReplyOpen((open) => !open)}
          >
            Reply
          </button>
          <button
            type="button"
            className="rounded border px-1.5 py-0.5"
            onClick={() => onResolve(comment.id, comment.resolvedAt === null)}
          >
            {comment.resolvedAt ? "Reopen" : "Resolve"}
          </button>
          {comment.resolvedAt ? (
            <span className="py-0.5" style={{ color: "var(--muted)" }}>
              Resolved
            </span>
          ) : null}
        </div>
        {replyOpen ? (
          <div className="mt-2">
            <textarea
              aria-label="Reply text"
              className="w-full rounded border bg-transparent p-1.5 text-xs"
              rows={2}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
            />
            <button
              type="button"
              className="mt-1 rounded border bg-primary px-2 py-0.5 text-xs font-medium text-on-primary"
              disabled={!replyBody.trim()}
              onClick={() => {
                onReply(comment.id, replyBody.trim(), []);
                setReplyBody("");
                setReplyOpen(false);
              }}
            >
              Post reply
            </button>
          </div>
        ) : null}
      </div>
      {(comment.replies ?? []).map((reply) => (
        <CommentThread
          key={reply.id}
          comment={reply}
          depth={depth + 1}
          onReply={onReply}
          onResolve={onResolve}
        />
      ))}
    </div>
  );
}

export function CanvasCommentsPanel({
  canvasId,
  document,
  selectedIds,
  onClose,
}: {
  canvasId: string;
  document: CanvasDocument;
  selectedIds: string[];
  onClose: () => void;
}): JSX.Element {
  const [tab, setTab] = useState<"comments" | "activity">("comments");
  const [comments, setComments] = useState<CanvasCommentDto[]>([]);
  const [activity, setActivity] = useState<CanvasActivityEntry[]>([]);
  const [body, setBody] = useState("");
  const [mentionsRaw, setMentionsRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showResolved, setShowResolved] = useState(true);

  const load = useCallback(async () => {
    try {
      const [list, feed] = await Promise.all([
        listCanvasComments(canvasId),
        listCanvasActivity(canvasId),
      ]);
      setComments(list);
      setActivity(feed);
      setError(null);
    } catch {
      setError("Could not load comments.");
    }
  }, [canvasId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const anchorId = selectedIds[0] ?? null;
  const anchorLabel = anchorId
    ? (document.elements.find((el) => el.id === anchorId) ?? null)
    : null;

  const onPost = () =>
    void run(async () => {
      const text = body.trim();
      if (!text) return;
      await createCanvasComment(canvasId, {
        elementId: anchorId,
        body: text,
        mentions: parseMentions(mentionsRaw),
      });
      setBody("");
      setMentionsRaw("");
    }, "Could not post the comment.");

  const onReply = (parentId: string, text: string, mentions: string[]) =>
    void run(async () => {
      await replyCanvasComment(canvasId, parentId, { body: text, mentions });
    }, "Could not post the reply.");

  const onResolve = (commentId: string, resolved: boolean) =>
    void run(async () => {
      await resolveCanvasComment(canvasId, commentId, { resolved });
    }, "Could not update the comment.");

  const visible = showResolved ? comments : comments.filter((c) => c.resolvedAt === null);

  return (
    <aside
      aria-label="Canvas comments"
      className="absolute right-2 top-2 z-20 max-h-[85%] w-96 overflow-y-auto rounded border bg-background p-3 shadow-lg"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Comments</h2>
        <button
          type="button"
          aria-label="Close comments panel"
          className="rounded border px-2 py-0.5 text-xs"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div className="mt-2 flex gap-2 text-xs">
        <button
          type="button"
          className="rounded border px-2 py-1"
          onClick={() => setTab("comments")}
          aria-pressed={tab === "comments"}
        >
          Comments
        </button>
        <button
          type="button"
          className="rounded border px-2 py-1"
          onClick={() => setTab("activity")}
          aria-pressed={tab === "activity"}
        >
          Activity
        </button>
        {tab === "comments" ? (
          <label className="ml-auto flex items-center gap-1">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
            />
            Show resolved
          </label>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-error">
          {error}
        </p>
      ) : null}
      {tab === "activity" ? (
        <ul className="mt-2 space-y-1 text-xs">
          {activity.length === 0 ? (
            <li>No activity yet.</li>
          ) : (
            activity.map((entry) => (
              <li key={entry.id}>
                <span className="font-medium">{entry.action}</span>{" "}
                <span style={{ color: "var(--muted)" }}>
                  {new Date(entry.createdAt).toLocaleString()}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : (
        <>
          <div className="mt-2 rounded border p-2">
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              {anchorLabel
                ? `Commenting on: ${elementLabel(anchorLabel)}`
                : "Commenting on the canvas as a whole (select an element to anchor)."}
            </p>
            <textarea
              aria-label="Comment text"
              className="mt-1 w-full rounded border bg-transparent p-1.5 text-xs"
              rows={3}
              value={body}
              placeholder="Add a comment…"
              onChange={(e) => setBody(e.target.value)}
            />
            <input
              aria-label="Mention user IDs"
              className="mt-1 w-full rounded border bg-transparent px-1.5 py-1 text-xs"
              value={mentionsRaw}
              placeholder="Mention user IDs, comma-separated (optional)"
              onChange={(e) => setMentionsRaw(e.target.value)}
            />
            <button
              type="button"
              className="mt-2 rounded border bg-primary px-2 py-1 text-xs font-medium text-on-primary"
              disabled={busy || !body.trim()}
              onClick={onPost}
            >
              Post comment
            </button>
          </div>
          <div className="mt-2 space-y-2">
            {visible.length === 0 ? (
              <p className="text-xs">No comments yet.</p>
            ) : (
              visible.map((comment) => (
                <CommentThread
                  key={comment.id}
                  comment={comment}
                  depth={0}
                  onReply={onReply}
                  onResolve={onResolve}
                />
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
