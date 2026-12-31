"use client";

import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import type { CommentDto, MemberSuggestionDto } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { useSession } from "@/lib/auth-client";
import {
  createComment,
  deleteComment,
  type CollabTarget,
  listComments,
  listMentionSuggestions,
  listWorkspaceMembers,
  updateComment,
} from "@/lib/api/collaboration";
import { CollaborationClient } from "@/lib/realtime/collaboration-client";

// Stage 3.15.11: unified discussion thread for the active artifact.
// Comments arrive via the API (create/list/update/delete) and live
// updates land through the realtime gateway's `event` broadcasts
// (comment.created / comment.resolved) on the artifact room.
// Anchors (document block ids / canvas element ids) are focusable:
// clicking an anchor scrolls + focuses the anchored node when present.

function focusAnchor(anchorId: string): void {
  try {
    const escaped = window.CSS?.escape ? window.CSS.escape(anchorId) : anchorId;
    const el =
      document.querySelector(`[data-element-id="${escaped}"]`) ??
      document.getElementById(anchorId) ??
      document.querySelector(`[data-id="${escaped}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    (el as HTMLElement | null)?.focus?.({ preventScroll: true });
  } catch {
    // Anchor focus is best-effort navigation sugar.
  }
}

function authorLabel(c: CommentDto, currentUserId: string | null): string {
  if (currentUserId && c.authorId === currentUserId) return "You";
  return c.authorId.slice(0, 8);
}

export function CollaborationComments({ target }: { target: CollabTarget | null }): JSX.Element {
  const artifactId = target?.targetId ?? null;
  const ide = useIde();
  const session = useSession();
  const currentUserId = session.data?.user?.id ?? null;
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<MemberSuggestionDto[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const bump = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!artifactId) {
      setComments([]);
      return;
    }
    let cancelled = false;
    listComments(ide.workspaceId, target?.targetType ?? "ARTIFACT", artifactId)
      .then((list) => {
        if (!cancelled) setComments(list);
      })
      .catch(() => {
        if (!cancelled) setComments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [artifactId, ide.workspaceId, reloadKey]);

  // Live updates over the target room's event broadcasts (artifact
  // room for artifacts, workspace room for entity/task targets).
  useEffect(() => {
    if (!target) return;
    const client = new CollaborationClient(target.room);
    client.connect();
    const off = client.on("event", (message) => {
      const payload = (message.payload ?? {}) as { targetId?: string };
      if (payload.targetId === artifactId) bump();
    });
    return () => {
      off();
      client.dispose();
    };
  }, [artifactId, bump]);

  // Member name map for @mention rendering (@userId → @Name).
  useEffect(() => {
    let cancelled = false;
    listWorkspaceMembers(ide.workspaceId)
      .then((members) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const m of members) map[m.userId] = m.name;
        setMemberNames(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ide.workspaceId]);

  // @-trigger suggestions for the root composer (permission-aware
  // server endpoint; only workspace members are ever returned).
  useEffect(() => {
    const m = draft.match(/(?:^|\s)@([\w.-]*)$/);
    if (!m) {
      setSuggestOpen(false);
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    listMentionSuggestions(ide.workspaceId, m[1] ?? "")
      .then((list) => {
        if (cancelled) return;
        setSuggestions(list);
        setSuggestOpen(list.length > 0);
      })
      .catch(() => {
        if (!cancelled) setSuggestOpen(false);
      });
    return () => {
      cancelled = true;
    };
  }, [draft, ide.workspaceId]);

  const insertMention = (userId: string): void => {
    setDraft((d) => d.replace(/@([\w.-]*)$/, `@${userId} `));
    setSuggestOpen(false);
  };

  const roots = useMemo(() => comments.filter((c) => !c.parentId), [comments]);
  const repliesOf = useCallback(
    (parentId: string) => comments.filter((c) => c.parentId === parentId),
    [comments],
  );
  const targetMissing = comments[0]?.targetMissing ?? false;

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      setError(null);
      await fn();
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  };

  const postRoot = (): void => {
    if (!artifactId || !draft.trim()) return;
    void run(async () => {
      await createComment(ide.workspaceId, {
        targetType: (target?.targetType ?? "ARTIFACT") as never,
        targetId: artifactId,
        body: draft.trim(),
        sourceRefs: [],
      });
      setDraft("");
    });
  };

  const postReply = (parentId: string): void => {
    if (!artifactId || !replyDraft.trim()) return;
    void run(async () => {
      await createComment(ide.workspaceId, {
        targetType: (target?.targetType ?? "ARTIFACT") as never,
        targetId: artifactId,
        parentId,
        body: replyDraft.trim(),
        sourceRefs: [],
      });
      setReplyDraft("");
      setReplyTo(null);
    });
  };

  // Render @userId tokens as @Name when the user is a known member.
  const renderBody = (body: string): JSX.Element[] =>
    body.split(/(@[A-Za-z0-9_-]{6,})/g).map((part, i) => {
      const m = part.match(/^@([A-Za-z0-9_-]{6,})$/);
      const name = m ? memberNames[m[1]!] : undefined;
      if (m && name) {
        return (
          <span key={i} data-mention-id={m[1]} className="font-medium">
            @{name}
          </span>
        );
      }
      return <span key={i}>{part}</span>;
    });

  const renderComment = (c: CommentDto, isReply: boolean): JSX.Element => (
    <div
      key={c.id}
      data-testid="collab-comment-item"
      data-comment-id={c.id}
      className={isReply ? "ml-4 border-l pl-2" : "border-b pb-2"}
      style={{ borderColor: "var(--outline-variant)" }}
    >
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        <span className="font-medium">{authorLabel(c, currentUserId)}</span>{" "}
        {new Date(c.createdAt).toLocaleString()}
        {c.resolvedAt ? <span> · Resolved</span> : null}
      </p>
      <p
        className="text-sm"
        style={
          c.deletedAt || c.resolvedAt
            ? {
                color: "var(--on-surface-variant)",
                textDecoration: c.resolvedAt ? "line-through" : undefined,
              }
            : undefined
        }
      >
        {c.deletedAt ? "This comment was deleted" : renderBody(c.body)}
      </p>
      {!c.deletedAt ? (
        <div className="mt-1 flex flex-wrap gap-2 text-xs">
          {!isReply ? (
            <>
              <button
                type="button"
                data-testid="collab-comment-reply"
                className="underline"
                onClick={() => {
                  setReplyTo(replyTo === c.id ? null : c.id);
                  setReplyDraft("");
                }}
              >
                Reply
              </button>
              <button
                type="button"
                data-testid="collab-comment-resolve"
                className="underline"
                onClick={() =>
                  void run(() => updateComment(ide.workspaceId, c.id, { resolved: !c.resolvedAt }))
                }
              >
                {c.resolvedAt ? "Reopen" : "Resolve"}
              </button>
            </>
          ) : null}
          {currentUserId && c.authorId === currentUserId ? (
            <button
              type="button"
              data-testid="collab-comment-delete"
              className="underline"
              onClick={() => void run(() => deleteComment(ide.workspaceId, c.id))}
            >
              Delete
            </button>
          ) : null}
          {c.anchorId ? (
            <button
              type="button"
              data-testid="collab-comment-anchor"
              className="underline"
              onClick={() => focusAnchor(c.anchorId as string)}
            >
              Jump to anchor
            </button>
          ) : null}
        </div>
      ) : null}
      {replyTo === c.id ? (
        <div className="mt-1 flex gap-1">
          <input
            aria-label={`Reply to comment ${c.id.slice(0, 6)}`}
            data-testid="collab-comment-reply-input"
            className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-transparent px-1 py-0.5 text-xs"
            style={{ borderColor: "var(--outline-variant)" }}
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            placeholder="Write a reply…"
          />
          <button
            type="button"
            data-testid="collab-comment-reply-post"
            className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--outline-variant)" }}
            onClick={() => postReply(c.id)}
          >
            Post
          </button>
        </div>
      ) : null}
    </div>
  );

  if (!artifactId) {
    return (
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Open an artifact to discuss it here.
      </p>
    );
  }

  return (
    <div data-testid="collab-comments" className="flex flex-col gap-2">
      {targetMissing ? (
        <p data-testid="collab-comments-target-missing" className="text-xs text-warning">
          The item this discussion was attached to no longer exists. The thread is kept for
          reference.
        </p>
      ) : null}
      {roots.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No comments yet. Start the discussion below.
        </p>
      ) : (
        roots.map((root) => (
          <div key={root.id} className="flex flex-col gap-1">
            {renderComment(root, false)}
            {repliesOf(root.id).map((reply) => renderComment(reply, true))}
          </div>
        ))
      )}
      {error ? (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      <div className="relative">
        <div className="flex gap-1">
          <input
            aria-label="New comment"
            data-testid="collab-comment-input"
            className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-transparent px-1 py-0.5 text-xs"
            style={{ borderColor: "var(--outline-variant)" }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Comment on this artifact… (@ to mention)"
          />
          <button
            type="button"
            data-testid="collab-comment-post"
            className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--outline-variant)" }}
            onClick={postRoot}
          >
            Post
          </button>
        </div>
        {suggestOpen ? (
          <ul
            data-testid="mention-suggestions"
            className="absolute left-0 right-0 top-full z-10 mt-1 flex flex-col rounded-lg border border-outline-variant bg-background shadow"
            style={{ borderColor: "var(--outline-variant)" }}
          >
            {suggestions.map((s) => (
              <li key={s.userId}>
                <button
                  type="button"
                  data-testid="mention-suggestion"
                  data-user-id={s.userId}
                  className="block w-full px-2 py-1 text-left text-xs"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertMention(s.userId)}
                >
                  {s.name} <span style={{ color: "var(--on-surface-variant)" }}>{s.email}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
