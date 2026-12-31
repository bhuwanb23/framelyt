"use client";

import { useEffect, useState, type JSX } from "react";
import type {
  AnalyticsBookmarkDto,
  CommentDto,
  MetricDto,
  NotebookEntryDto,
} from "@onesource/shared";
import {
  createAnalyticsBookmark,
  createAnalyticsComment,
  createNotebookEntry,
  deleteAnalyticsBookmark,
  listAnalyticsBookmarks,
  listAnalyticsComments,
  listNotebookEntries,
  requestAnalyticsReview,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.22: collaboration panel — comments + review
 * requests on analyses/dashboards (Stage 3.15 unified
 * services), personal bookmarks, and the Analysis Notebook.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const btnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function CollabPanel({ projectId, metric }: Props): JSX.Element {
  const [targetType, setTargetType] = useState<string>("ANALYSIS");
  const [targetId, setTargetId] = useState("");
  const [body, setBody] = useState("Please review the activation trend.");
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [bookmarks, setBookmarks] = useState<AnalyticsBookmarkDto[]>([]);
  const [reviewerIds, setReviewerIds] = useState("");
  const [reviewTitle, setReviewTitle] = useState("Activation analysis review");
  const [question, setQuestion] = useState("Did activation really rise?");
  const [interpretation, setInterpretation] = useState("");
  const [entries, setEntries] = useState<NotebookEntryDto[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refreshBookmarksAndNotebook(): Promise<void> {
    try {
      const [bm, nb] = await Promise.all([
        listAnalyticsBookmarks(projectId),
        listNotebookEntries(projectId),
      ]);
      setBookmarks(bm);
      setEntries(nb);
    } catch {
      // Panel remains usable without the lists.
    }
  }

  useEffect(() => {
    void refreshBookmarksAndNotebook();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  async function handleLoadComments(): Promise<void> {
    if (!targetId.trim()) return;
    setError("");
    try {
      setComments(
        await listAnalyticsComments(projectId, targetType as "ANALYSIS", targetId.trim()),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load comments failed.");
    }
  }

  async function handlePostComment(): Promise<void> {
    if (!targetId.trim()) return;
    setBusy(true);
    setError("");
    try {
      await createAnalyticsComment(projectId, {
        targetType: targetType as "ANALYSIS" | "DASHBOARD",
        targetId: targetId.trim(),
        body: body.trim(),
      });
      await handleLoadComments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Post comment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleBookmarkTarget(): Promise<void> {
    const id = targetId.trim() || metric?.id || "";
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await createAnalyticsBookmark(projectId, {
        targetType: (targetId.trim() ? targetType : "METRIC") as AnalyticsBookmarkDto["targetType"],
        targetId: id,
      });
      await refreshBookmarksAndNotebook();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bookmark failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveBookmark(bm: AnalyticsBookmarkDto): Promise<void> {
    setError("");
    try {
      await deleteAnalyticsBookmark(projectId, bm.targetType, bm.targetId);
      await refreshBookmarksAndNotebook();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Remove bookmark failed.");
    }
  }

  async function handleRequestReview(): Promise<void> {
    if (!targetId.trim()) return;
    const ids = reviewerIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ids.length) {
      setError("Add at least one reviewer user ID.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const review = await requestAnalyticsReview(projectId, {
        targetType: targetType as "ANALYSIS" | "DASHBOARD",
        targetId: targetId.trim(),
        title: reviewTitle.trim(),
        reviewerIds: ids,
      });
      setNote(`Review requested: ${review.title} (${review.status}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request review failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddNotebookEntry(): Promise<void> {
    setBusy(true);
    setError("");
    try {
      await createNotebookEntry(projectId, {
        question: question.trim(),
        ...(metric ? { metricId: metric.id } : {}),
        ...(interpretation.trim() ? { interpretation: interpretation.trim() } : {}),
      });
      await refreshBookmarksAndNotebook();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Add notebook entry failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Analytics collaboration" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Collaboration &amp; notebook</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Comment on and request reviews of saved analyses/dashboards; bookmark anything for quick
        access; keep a persistent question notebook.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      {note ? (
        <p aria-label="Collab result" className="text-sm">
          {note}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={labelClass}>
          Target type
          <select
            aria-label="Collab target type"
            className={inputClass}
            value={targetType}
            onChange={(e) => setTargetType(e.target.value)}
          >
            <option value="ANALYSIS">Analysis</option>
            <option value="DASHBOARD">Dashboard</option>
          </select>
        </label>
        <label className={labelClass}>
          Target ID
          <input
            aria-label="Collab target ID"
            className={inputClass}
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Comment
          <input
            aria-label="Collab comment body"
            className={inputClass}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Reviewer user IDs (comma-separated)
          <input
            aria-label="Reviewer user IDs"
            className={inputClass}
            value={reviewerIds}
            onChange={(e) => setReviewerIds(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Review title
          <input
            aria-label="Review request title"
            className={inputClass}
            value={reviewTitle}
            onChange={(e) => setReviewTitle(e.target.value)}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!targetId.trim() || busy}
          onClick={() => void handlePostComment()}
          className={btnClass}
        >
          Post comment
        </button>
        <button
          type="button"
          disabled={!targetId.trim() || busy}
          onClick={() => void handleLoadComments()}
          className={btnClass}
        >
          Load comments
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleBookmarkTarget()}
          className={btnClass}
        >
          Bookmark target
        </button>
        <button
          type="button"
          disabled={!targetId.trim() || busy}
          onClick={() => void handleRequestReview()}
          className={btnClass}
        >
          Request review
        </button>
      </div>

      {comments.length ? (
        <ul aria-label="Collab comment list" className="flex flex-col gap-1 text-sm">
          {comments.map((c) => (
            <li key={c.id}>{c.body}</li>
          ))}
        </ul>
      ) : null}

      {bookmarks.length ? (
        <ul aria-label="Bookmark list" className="flex flex-col gap-1 text-sm">
          {bookmarks.map((bm) => (
            <li key={bm.id} className="flex flex-wrap items-center gap-2">
              <span>
                {bm.targetType} {bm.targetId}
              </span>
              <button
                type="button"
                className="underline"
                onClick={() => void handleRemoveBookmark(bm)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <h4 className="text-sm font-medium">Analysis Notebook</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={labelClass}>
          Notebook question
          <input
            aria-label="Notebook question"
            className={inputClass}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Interpretation (optional)
          <input
            aria-label="Notebook interpretation"
            className={inputClass}
            value={interpretation}
            onChange={(e) => setInterpretation(e.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleAddNotebookEntry()}
        className={`${btnClass} self-start`}
      >
        Add notebook entry
      </button>
      {entries.length ? (
        <ul aria-label="Notebook entry list" className="flex flex-col gap-1 text-sm">
          {entries.map((n) => (
            <li key={n.id}>
              {n.question} — {n.resultSummary}
              {n.interpretation ? ` (${n.interpretation})` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
