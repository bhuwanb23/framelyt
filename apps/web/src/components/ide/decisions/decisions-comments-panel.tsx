"use client";

import { useCallback, useEffect, useState } from "react";
import type { DecisionComment, DecisionDto } from "@onesource/shared";
import { createDecisionComment, listDecisionComments } from "../../../lib/api/decisions";

export function DecisionsCommentsPanel({
  decision,
  onChanged,
}: {
  decision: DecisionDto;
  onChanged: () => void;
}) {
  const [comments, setComments] = useState<DecisionComment[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setComments(await listDecisionComments(decision.id));
    } catch {
      setComments([]);
    }
  }, [decision.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await createDecisionComment(decision.id, { body: body.trim() });
      setBody("");
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Comment failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Decision comments" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Comments</h3>
        <p className="text-xs text-muted-foreground">
          Mention teammates with @email to notify them. The decision owner and reviewer are notified
          of new comments.
        </p>
      </div>
      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No comments yet.</p>
      ) : (
        <ul className="space-y-2">
          {comments.map((c) => (
            <li key={c.id} className="rounded-md border p-3 text-sm">
              <p>{c.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(c.createdAt).toLocaleString()}
                {c.mentions.length > 0 ? ` · mentions: ${c.mentions.length}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-xs">
          New comment
          <input
            aria-label="Comment body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a comment…"
            className="rounded-md border px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={() => void submit()}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          Comment
        </button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
