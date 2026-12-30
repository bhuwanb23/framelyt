"use client";

import { useEffect, useState, type JSX } from "react";
import type {
  ActivityItem,
  Concept,
  ConceptDecision,
  DecisionOutcome,
  Idea,
  IdeationComment,
  RevisionDiffItem,
  RevisionSummary,
} from "@onesource/shared";
import {
  createDecision,
  createIdeaComment,
  diffConceptRevisions,
  diffIdeaRevisions,
  listConceptDecisions,
  listConceptRevisions,
  listIdeaActivity,
  listIdeaComments,
  listIdeaRevisions,
  resolveComment,
  restoreConceptRevision,
  restoreIdeaRevision,
  updateIdea,
} from "@/lib/api/ideation";

const inputCls = "rounded border px-2 py-1 text-sm";
const inputStyle = { borderColor: "var(--border)" };
const IDEA_STATUSES = [
  "RAW",
  "EXPLORING",
  "STRUCTURED",
  "UNDER_REVIEW",
  "VALIDATING",
  "SELECTED",
  "REJECTED",
  "ARCHIVED",
] as const;

/**
 * Stage 3.7.17–3.7.18: evolution history (revisions, diffs, copy-forward
 * restore), concept decisions with rationale, collaboration (comments,
 * resolve) and the audit-projected activity feed. Idea status select drives
 * the review flow.
 */
export function IdeationHistoryPanel({
  idea,
  concepts,
  onChanged,
}: {
  idea: Idea;
  concepts: Concept[];
  onChanged: () => void;
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ideaRevisions, setIdeaRevisions] = useState<RevisionSummary[]>([]);
  const [ideaDiff, setIdeaDiff] = useState<RevisionDiffItem[]>([]);
  const [conceptRevisions, setConceptRevisions] = useState<Record<string, RevisionSummary[]>>({});
  const [conceptDiff, setConceptDiff] = useState<Record<string, RevisionDiffItem[]>>({});
  const [decisions, setDecisions] = useState<Record<string, ConceptDecision[]>>({});
  const [decisionOutcome, setDecisionOutcome] = useState<Record<string, DecisionOutcome>>({});
  const [decisionRationale, setDecisionRationale] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<IdeationComment[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [ideaStatus, setIdeaStatus] = useState<Idea["status"]>(idea.status);

  async function refreshAll(): Promise<void> {
    try {
      const [revs, cmts, acts] = await Promise.all([
        listIdeaRevisions(idea.id),
        listIdeaComments(idea.id),
        listIdeaActivity(idea.id),
      ]);
      setIdeaRevisions(revs);
      setComments(cmts);
      setActivity(acts);
      for (const concept of concepts) {
        const [crevs, cdecs] = await Promise.all([
          listConceptRevisions(concept.id),
          listConceptDecisions(concept.id),
        ]);
        setConceptRevisions((prev) => ({ ...prev, [concept.id]: crevs }));
        setDecisions((prev) => ({ ...prev, [concept.id]: cdecs }));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load history");
    }
  }

  useEffect(() => {
    setIdeaStatus(idea.status);
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id, idea.version, concepts.map((c) => `${c.id}:${c.version}`).join(",")]);

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function onSetIdeaStatus(): Promise<void> {
    await run(async () => {
      await updateIdea(idea.id, { status: ideaStatus, expectedVersion: idea.version });
      onChanged();
    });
  }

  async function onDiffIdea(): Promise<void> {
    if (ideaRevisions.length < 2) return;
    const sorted = [...ideaRevisions].sort((a, b) => a.version - b.version);
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    await run(async () => {
      setIdeaDiff(await diffIdeaRevisions(idea.id, first.version, last.version));
    });
  }

  async function onRestoreIdea(version: number): Promise<void> {
    await run(async () => {
      await restoreIdeaRevision(idea.id, version);
      onChanged();
    });
  }

  async function onDiffConcept(concept: Concept): Promise<void> {
    const revs = [...(conceptRevisions[concept.id] ?? [])].sort((a, b) => a.version - b.version);
    if (revs.length < 2) return;
    await run(async () => {
      const diff = await diffConceptRevisions(
        concept.id,
        revs[0]!.version,
        revs[revs.length - 1]!.version,
      );
      setConceptDiff((prev) => ({ ...prev, [concept.id]: diff }));
    });
  }

  async function onRestoreConcept(concept: Concept, version: number): Promise<void> {
    await run(async () => {
      await restoreConceptRevision(concept.id, version);
      onChanged();
    });
  }

  async function onDecide(concept: Concept): Promise<void> {
    const outcome = decisionOutcome[concept.id] ?? "SELECTED";
    const rationale = (decisionRationale[concept.id] ?? "").trim();
    if (!rationale) return;
    await run(async () => {
      await createDecision(concept.id, { outcome, rationale });
      onChanged();
    });
  }

  async function onComment(): Promise<void> {
    if (!commentBody.trim()) return;
    await run(async () => {
      await createIdeaComment(idea.id, { ideaId: idea.id, body: commentBody.trim(), mentions: [] });
      setCommentBody("");
      await refreshAll();
    });
  }

  async function onResolve(comment: IdeationComment): Promise<void> {
    await run(async () => {
      await resolveComment(comment.id, comment.resolvedAt === null);
      await refreshAll();
    });
  }

  return (
    <div aria-label="History, decisions and collaboration" className="flex flex-col gap-4">
      <p className="font-medium">History, decisions &amp; collaboration</p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}

      <div aria-label="Review status" className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          Idea status
          <select
            aria-label="Idea review status"
            className={inputCls}
            style={inputStyle}
            value={ideaStatus}
            onChange={(e) => setIdeaStatus(e.target.value as Idea["status"])}
          >
            {IDEA_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-label="Save idea status"
          disabled={busy || ideaStatus === idea.status}
          onClick={() => void onSetIdeaStatus()}
          className="rounded border px-2 py-1 text-xs disabled:opacity-50"
          style={inputStyle}
        >
          Save status
        </button>
      </div>

      <div aria-label="Idea revisions" className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">Idea evolution ({ideaRevisions.length})</p>
          <button
            type="button"
            aria-label="Diff idea revisions"
            disabled={busy || ideaRevisions.length < 2}
            onClick={() => void onDiffIdea()}
            className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
            style={inputStyle}
          >
            Diff first→last
          </button>
        </div>
        <ul className="flex flex-col gap-1">
          {ideaRevisions.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <span>v{r.version}</span>
              <button
                type="button"
                aria-label={`Restore idea revision v${r.version}`}
                disabled={busy}
                onClick={() => void onRestoreIdea(r.version)}
                className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                style={inputStyle}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
        {ideaDiff.length > 0 ? (
          <ul aria-label="Idea revision diff" className="flex flex-col gap-0.5">
            {ideaDiff.map((d) => (
              <li key={d.field} className="text-sm">
                <span className="font-medium">{d.field}:</span> “{d.from}” → “{d.to}”
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {concepts.map((concept) => (
        <div
          key={concept.id}
          className="rounded border p-2"
          style={inputStyle}
          aria-label={`History for ${concept.title}`}
        >
          <p className="text-sm font-medium">{concept.title}</p>
          <div aria-label={`Revisions for ${concept.title}`} className="mt-1 flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Revisions: {(conceptRevisions[concept.id] ?? []).length}
              </span>
              <button
                type="button"
                aria-label={`Diff revisions for ${concept.title}`}
                disabled={busy || (conceptRevisions[concept.id] ?? []).length < 2}
                onClick={() => void onDiffConcept(concept)}
                className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                style={inputStyle}
              >
                Diff
              </button>
              {(conceptRevisions[concept.id] ?? []).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-label={`Restore ${concept.title} revision v${r.version}`}
                  disabled={busy}
                  onClick={() => void onRestoreConcept(concept, r.version)}
                  className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                  style={inputStyle}
                >
                  v{r.version}
                </button>
              ))}
            </div>
            {(conceptDiff[concept.id] ?? []).length > 0 ? (
              <ul aria-label={`Diff for ${concept.title}`} className="flex flex-col gap-0.5">
                {(conceptDiff[concept.id] ?? []).map((d) => (
                  <li key={d.field} className="text-sm">
                    <span className="font-medium">{d.field}:</span> “{d.from}” → “{d.to}”
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div aria-label={`Decisions for ${concept.title}`} className="mt-2 flex flex-col gap-1">
            <p className="text-sm font-medium">Decisions</p>
            <ul className="flex flex-col gap-0.5">
              {(decisions[concept.id] ?? []).map((d) => (
                <li key={d.id} className="text-sm">
                  <span className="font-medium">{d.outcome}.</span> {d.rationale}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={`Decision outcome for ${concept.title}`}
                className={inputCls}
                style={inputStyle}
                value={decisionOutcome[concept.id] ?? "SELECTED"}
                onChange={(e) =>
                  setDecisionOutcome((prev) => ({
                    ...prev,
                    [concept.id]: e.target.value as DecisionOutcome,
                  }))
                }
              >
                <option value="SELECTED">SELECTED</option>
                <option value="REJECTED">REJECTED</option>
                <option value="DEFERRED">DEFERRED</option>
              </select>
              <input
                aria-label={`Decision rationale for ${concept.title}`}
                className={`${inputCls} min-w-52 flex-1`}
                style={inputStyle}
                placeholder="Why? (required)"
                value={decisionRationale[concept.id] ?? ""}
                onChange={(e) =>
                  setDecisionRationale((prev) => ({ ...prev, [concept.id]: e.target.value }))
                }
              />
              <button
                type="button"
                aria-label={`Record decision for ${concept.title}`}
                disabled={busy || !(decisionRationale[concept.id] ?? "").trim()}
                onClick={() => void onDecide(concept)}
                className="rounded bg-primary px-3 py-1 text-xs font-medium text-on-primary disabled:opacity-50"
              >
                Record decision
              </button>
            </div>
          </div>
        </div>
      ))}

      <div aria-label="Comments" className="flex flex-col gap-1">
        <p className="text-sm font-medium">Comments ({comments.length})</p>
        <ul className="flex flex-col gap-1">
          {comments.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{c.body}</span>
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {c.resolvedAt ? "Resolved" : "Open"}
              </span>
              <button
                type="button"
                aria-label={`${c.resolvedAt ? "Reopen" : "Resolve"} comment ${c.body.slice(0, 30)}`}
                disabled={busy}
                onClick={() => void onResolve(c)}
                className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                style={inputStyle}
              >
                {c.resolvedAt ? "Reopen" : "Resolve"}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="New comment"
            className={`${inputCls} min-w-52 flex-1`}
            style={inputStyle}
            placeholder="Add a comment for reviewers…"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
          />
          <button
            type="button"
            aria-label="Post comment"
            disabled={busy || !commentBody.trim()}
            onClick={() => void onComment()}
            className="rounded bg-primary px-3 py-1 text-xs font-medium text-on-primary disabled:opacity-50"
          >
            Post comment
          </button>
        </div>
      </div>

      <div aria-label="Activity feed" className="flex flex-col gap-1">
        <p className="text-sm font-medium">Activity ({activity.length})</p>
        <ul className="flex flex-col gap-0.5">
          {activity.slice(0, 12).map((a) => (
            <li key={a.id} className="text-sm" style={{ color: "var(--muted)" }}>
              {String(a.createdAt).slice(0, 16).replace("T", " ")} · {a.action}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
