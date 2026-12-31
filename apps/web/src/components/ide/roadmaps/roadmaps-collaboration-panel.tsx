"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RoadmapActivityEntry,
  RoadmapCommentDto,
  RoadmapDto,
  RoadmapItemDto,
} from "@onesource/shared";
import {
  bulkUpdateRoadmapItems,
  createRoadmapBranch,
  createRoadmapComment,
  getRoadmapActivity,
  listRoadmapComments,
  resolveRoadmapComment,
} from "../../../lib/api/roadmaps";

/**
 * Stage 3.9.20: collaboration panel — threaded comments with stored-only
 * mentions, bulk item updates with per-item outcomes, named branches with
 * lineage, and the unified activity timeline.
 */

const sectionStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
const labelStyle: React.CSSProperties = { fontSize: 12, color: "var(--on-surface-variant)" };
const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 13,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

export function RoadmapsCollaborationPanel({
  roadmapId,
  items,
  roadmaps,
  onChanged,
}: {
  roadmapId: string | null;
  items: RoadmapItemDto[];
  roadmaps: RoadmapDto[];
  onChanged: () => void | Promise<void>;
}) {
  const [comments, setComments] = useState<RoadmapCommentDto[]>([]);
  const [activity, setActivity] = useState<RoadmapActivityEntry[]>([]);
  const [body, setBody] = useState("");
  const [itemId, setItemId] = useState("");
  const [mentionsInput, setMentionsInput] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [bulkSelection, setBulkSelection] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("PLANNED");
  const [bulkResult, setBulkResult] = useState("");
  const [branchName, setBranchName] = useState("");
  const [branchMessage, setBranchMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!roadmapId) return;
    try {
      const [list, act] = await Promise.all([
        listRoadmapComments(roadmapId),
        getRoadmapActivity(roadmapId),
      ]);
      setComments(list);
      setActivity(act);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load collaboration data");
    }
  }, [roadmapId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!roadmapId) return null;

  const postComment = async () => {
    try {
      const mentionUserIds = mentionsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await createRoadmapComment(roadmapId, {
        body: body.trim(),
        itemId: itemId || null,
        mentionUserIds: mentionUserIds.length > 0 ? mentionUserIds : undefined,
      });
      setBody("");
      setMentionsInput("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to post comment");
    }
  };

  const postReply = async (parentId: string) => {
    try {
      await createRoadmapComment(roadmapId, { body: replyBody.trim(), parentId });
      setReplyTo(null);
      setReplyBody("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to post reply");
    }
  };

  const resolve = async (commentId: string) => {
    try {
      await resolveRoadmapComment(roadmapId, commentId);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to resolve comment");
    }
  };

  const applyBulk = async () => {
    try {
      const updates = items
        .filter((i) => bulkSelection.has(i.id))
        .map((i) => ({
          itemId: i.id,
          expectedVersion: i.version,
          fields: { planningStatus: bulkStatus as never },
        }));
      if (updates.length === 0) {
        setBulkResult("Select at least one item.");
        return;
      }
      const result = await bulkUpdateRoadmapItems(roadmapId, { updates });
      setBulkResult(
        `Updated ${result.updated.length} item(s); skipped ${result.skipped.length}.` +
          (result.skipped.length > 0
            ? ` Skipped: ${result.skipped.map((s) => `${s.itemId}: ${s.reason}`).join("; ")}`
            : ""),
      );
      await onChanged();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bulk update failed");
    }
  };

  const createBranch = async () => {
    try {
      const branch = await createRoadmapBranch(roadmapId, { name: branchName.trim() });
      setBranchMessage(`Branch "${branch.title}" created.`);
      setBranchName("");
      await onChanged();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create branch");
    }
  };

  const branches = roadmaps.filter((r) => r.lineage?.sourceRoadmapId === roadmapId);
  const renderComment = (c: RoadmapCommentDto, indent: boolean) => (
    <div
      key={c.id}
      style={{
        marginLeft: indent ? 24 : 0,
        borderLeft: indent ? "2px solid var(--outline-variant)" : undefined,
        paddingLeft: indent ? 8 : 0,
        display: "flex",
        flexDirection: "column",
        gap: 2,
      }}
    >
      <span style={labelStyle}>
        {c.authorId} · {new Date(c.createdAt).toLocaleString()}
        {c.resolvedAt ? " · resolved" : ""}
        {c.itemId ? ` · item ${c.itemId}` : ""}
      </span>
      <span>{c.body}</span>
      {c.mentions.length > 0 ? (
        <span style={labelStyle}>Mentions: {c.mentions.join(", ")}</span>
      ) : null}
      {!indent ? (
        <span className="flex gap-2">
          <button type="button" style={btnStyle} onClick={() => void resolve(c.id)}>
            Resolve
          </button>
          <button
            type="button"
            style={btnStyle}
            onClick={() => {
              setReplyTo(replyTo === c.id ? null : c.id);
              setReplyBody("");
            }}
          >
            Reply
          </button>
        </span>
      ) : null}
      {replyTo === c.id ? (
        <span className="flex gap-2" style={{ alignItems: "center" }}>
          <input
            aria-label="Reply body"
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
            placeholder="Write a reply…"
            style={{ flex: 1 }}
          />
          <button type="button" style={btnStyle} onClick={() => void postReply(c.id)}>
            Post reply
          </button>
        </span>
      ) : null}
      {c.replies.map((r) => renderComment(r, true))}
    </div>
  );

  return (
    <section aria-label="Roadmap collaboration" style={sectionStyle}>
      <h3 style={{ margin: 0, fontSize: 15 }}>Collaboration</h3>
      {error ? (
        <p role="alert" className="text-sm" style={{ color: "var(--error)" }}>
          {error}
        </p>
      ) : null}

      <h4 style={{ margin: "4px 0 0", fontSize: 13 }}>Comments</h4>
      <label style={labelStyle} htmlFor="collab-comment-body">
        New comment
      </label>
      <textarea
        id="collab-comment-body"
        aria-label="Comment body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={2}
      />
      <span className="flex gap-2" style={{ alignItems: "center", flexWrap: "wrap" }}>
        <select
          aria-label="Comment item"
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
        >
          <option value="">No item (roadmap-level)</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.title}
            </option>
          ))}
        </select>
        <input
          aria-label="Mention user ids"
          value={mentionsInput}
          onChange={(e) => setMentionsInput(e.target.value)}
          placeholder="Mention user ids (comma separated)"
        />
        <button type="button" style={btnStyle} onClick={() => void postComment()}>
          Post comment
        </button>
      </span>
      <div className="flex flex-col gap-3">
        {comments.length === 0 ? (
          <p style={labelStyle}>No comments yet.</p>
        ) : (
          comments.map((c) => renderComment(c, false))
        )}
      </div>

      <h4 style={{ margin: "4px 0 0", fontSize: 13 }}>Bulk update items</h4>
      <select
        aria-label="Bulk planning status"
        value={bulkStatus}
        onChange={(e) => setBulkStatus(e.target.value)}
      >
        {["PROPOSED", "PLANNED", "IN_PROGRESS", "BLOCKED", "COMPLETED", "CANCELLED"].map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <div className="flex flex-col gap-1">
        {items.slice(0, 20).map((i) => (
          <label key={i.id} className="text-sm flex gap-2" style={{ alignItems: "center" }}>
            <input
              type="checkbox"
              aria-label={`Bulk select ${i.title}`}
              checked={bulkSelection.has(i.id)}
              onChange={(e) => {
                const next = new Set(bulkSelection);
                if (e.target.checked) next.add(i.id);
                else next.delete(i.id);
                setBulkSelection(next);
              }}
            />
            {i.title} · {i.planningStatus} · v{i.version}
          </label>
        ))}
      </div>
      <button type="button" style={btnStyle} onClick={() => void applyBulk()}>
        Apply bulk update
      </button>
      {bulkResult ? <p style={labelStyle}>{bulkResult}</p> : null}

      <h4 style={{ margin: "4px 0 0", fontSize: 13 }}>Branches</h4>
      <span className="flex gap-2" style={{ alignItems: "center" }}>
        <input
          aria-label="Branch name"
          value={branchName}
          onChange={(e) => setBranchName(e.target.value)}
          placeholder="Branch name"
          style={{ flex: 1 }}
        />
        <button type="button" style={btnStyle} onClick={() => void createBranch()}>
          Create branch
        </button>
      </span>
      {branchMessage ? <p style={labelStyle}>{branchMessage}</p> : null}
      {branches.length > 0 ? (
        <ul className="text-sm" style={{ margin: 0, paddingLeft: 18 }}>
          {branches.map((b) => (
            <li key={b.id}>
              {b.title} (branch of {b.lineage?.sourceRoadmapId})
            </li>
          ))}
        </ul>
      ) : (
        <p style={labelStyle}>No branches yet.</p>
      )}

      <h4 style={{ margin: "4px 0 0", fontSize: 13 }}>Activity</h4>
      {activity.length === 0 ? (
        <p style={labelStyle}>No activity yet.</p>
      ) : (
        <ul className="text-sm" style={{ margin: 0, paddingLeft: 18 }}>
          {activity.slice(0, 15).map((a, idx) => (
            <li key={`${a.refId}-${idx}`}>
              {a.kind}: {a.summary} ({new Date(a.at).toLocaleString()})
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
