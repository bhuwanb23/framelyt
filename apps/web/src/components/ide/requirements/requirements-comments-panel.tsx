"use client";

import { useCallback, useEffect, useState } from "react";
import type { RequirementCommentDto, RequirementDto } from "@onesource/shared";
import { createComment, listComments, resolveComment } from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";
const btnCls = "rounded border px-2.5 py-1 text-xs";

interface Props {
  requirement: RequirementDto | null;
}

/**
 * Stage 3.8.20 comments: async threads on the selected requirement.
 * @mentions in the body are stored with the comment (no notification
 * delivery exists yet). Resolve is idempotent; history is preserved.
 */
export function RequirementsCommentsPanel({ requirement }: Props) {
  const [comments, setComments] = useState<RequirementCommentDto[]>([]);
  const [body, setBody] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reqId = requirement?.id;
  const load = useCallback(async () => {
    if (!reqId) return;
    try {
      setComments(await listComments(reqId));
    } catch {
      setComments([]);
    }
  }, [reqId]);

  useEffect(() => {
    void load();
    setParentId(null);
  }, [load]);

  if (!requirement) {
    return <p className="text-sm text-muted-foreground">Select a requirement to comment.</p>;
  }
  const req = requirement;

  async function submit() {
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createComment(req.id, { body: body.trim(), parentId });
      setBody("");
      setParentId(null);
      await load();
    } catch {
      setError("Could not post the comment — try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resolve(id: string) {
    setError(null);
    try {
      await resolveComment(req.id, id);
      await load();
    } catch {
      setError("Could not resolve the comment — try again.");
    }
  }

  const parent = parentId ? comments.find((c) => c.id === parentId) : null;

  return (
    <div aria-label="Requirement comments" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Comments</h3>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {comments.length === 0 ? (
        <p className="text-xs text-muted-foreground">No comments yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {comments.map((c) => (
            <li
              key={c.id}
              className={`rounded border p-2 text-sm ${c.parentId ? "ml-4" : ""} ${c.resolvedAt ? "opacity-60" : ""}`}
            >
              <p>{c.body}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(c.createdAt).toLocaleDateString()}
                {c.mentions.length > 0
                  ? ` · mentions ${c.mentions.map((m) => `@${m}`).join(", ")}`
                  : ""}
                {c.resolvedAt ? " · resolved" : ""}
              </p>
              <div className="mt-1 flex gap-2">
                {!c.resolvedAt ? (
                  <button
                    type="button"
                    className={btnCls}
                    aria-label={`Resolve comment ${c.id}`}
                    onClick={() => void resolve(c.id)}
                  >
                    Resolve
                  </button>
                ) : null}
                <button
                  type="button"
                  className={btnCls}
                  aria-label={`Reply to comment ${c.id}`}
                  onClick={() => setParentId(c.id)}
                >
                  Reply
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {parent ? (
        <p className="text-xs text-muted-foreground">
          Replying to: “{parent.body.slice(0, 60)}”{" "}
          <button type="button" className="underline" onClick={() => setParentId(null)}>
            cancel reply
          </button>
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-comment-body">
        Comment text
      </label>
      <textarea
        id="req-comment-body"
        className={inputCls}
        rows={2}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Discuss this requirement… (@mention by user id)"
      />
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        disabled={busy || !body.trim()}
        onClick={() => void submit()}
      >
        {busy ? "Posting…" : "Add comment"}
      </button>
    </div>
  );
}
