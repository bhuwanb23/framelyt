"use client";

import { useEffect, useState, type JSX } from "react";
import type { LearningDto, MetricDto } from "@onesource/shared";
import {
  approveLearning,
  archiveLearning,
  createLearning,
  listDueLearningReviews,
  listLearnings,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.19: product learning panel — structured record
 * (hypothesis → expected → observed → interpretation with
 * confidence and limitations) drafted against the selected
 * metric, approved into the traceable repository, with
 * due-review reminders. Approval never rewrites evidence.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const btnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function LearningsPanel({ projectId, metric }: Props): JSX.Element {
  const [title, setTitle] = useState("Onboarding completion up, retention flat");
  const [conclusion, setConclusion] = useState(
    "Activation improved after the redesign; seven-day retention was unchanged.",
  );
  const [confidence, setConfidence] = useState<string>("MEDIUM");
  const [reviewDueAt, setReviewDueAt] = useState("2026-03-01T00:00:00.000Z");
  const [decisionId, setDecisionId] = useState("");
  const [learnings, setLearnings] = useState<LearningDto[]>([]);
  const [due, setDue] = useState<LearningDto[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh(): Promise<void> {
    try {
      const [all, dueList] = await Promise.all([
        listLearnings(projectId),
        listDueLearningReviews(projectId),
      ]);
      setLearnings(all);
      setDue(dueList);
    } catch {
      // Panel remains usable without the lists.
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  async function handleCreate(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      await createLearning(projectId, {
        title: title.trim(),
        conclusion: conclusion.trim(),
        metricEntityId: metric.id,
        ...(decisionId.trim() ? { decisionEntityId: decisionId.trim() } : {}),
        confidence: confidence as "LOW" | "MEDIUM" | "HIGH",
        ...(reviewDueAt.trim() ? { reviewDueAt: reviewDueAt.trim() } : {}),
      });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create learning failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTransition(
    learning: LearningDto,
    action: "approve" | "archive",
  ): Promise<void> {
    setBusy(true);
    setError("");
    try {
      if (action === "approve") await approveLearning(projectId, learning.id);
      else await archiveLearning(projectId, learning.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Learning transition failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Product learnings" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Product learnings</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Draft a learning against the selected metric, then approve it into the repository. Approving
        preserves the original evidence and decision untouched.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={labelClass}>
          Title
          <input
            aria-label="Learning title"
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Confidence
          <select
            aria-label="Learning confidence"
            className={inputClass}
            value={confidence}
            onChange={(e) => setConfidence(e.target.value)}
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </label>
        <label className={labelClass}>
          Conclusion
          <input
            aria-label="Learning conclusion"
            className={inputClass}
            value={conclusion}
            onChange={(e) => setConclusion(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Review due (ISO)
          <input
            aria-label="Learning review due"
            className={inputClass}
            value={reviewDueAt}
            onChange={(e) => setReviewDueAt(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Decision entity ID (optional)
          <input
            aria-label="Learning decision ID"
            className={inputClass}
            value={decisionId}
            onChange={(e) => setDecisionId(e.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleCreate()}
        className={`${btnClass} self-start`}
      >
        Draft learning
      </button>

      {due.length ? (
        <div aria-label="Due learning reviews" className="text-sm">
          <p className="font-medium">Due for review</p>
          <ul>
            {due.map((l) => (
              <li key={l.id}>{l.title}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {learnings.length ? (
        <ul aria-label="Learning list" className="flex flex-col gap-1 text-sm">
          {learnings.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <span>
                {l.title} — {l.status}
                {l.confidence ? ` (${l.confidence})` : ""}
              </span>
              {l.status === "DRAFT" ? (
                <button
                  type="button"
                  disabled={busy}
                  className="underline"
                  onClick={() => void handleTransition(l, "approve")}
                >
                  Approve
                </button>
              ) : null}
              {l.status !== "ARCHIVED" ? (
                <button
                  type="button"
                  disabled={busy}
                  className="underline"
                  onClick={() => void handleTransition(l, "archive")}
                >
                  Archive
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
