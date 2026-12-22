"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { ClarifyOutput, Idea, IdeaDetail } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import {
  clarifyPreview,
  createIdea,
  getIdeaDetail,
  listIdeas,
  updateIdea,
} from "@/lib/api/ideation";
import { IdeationBranchPanel } from "./ideation-branch-panel";
import { IdeationConceptsPanel } from "./ideation-concepts-panel";
import { IdeationEvaluatePanel } from "./ideation-evaluate-panel";
import { IdeationHistoryPanel } from "./ideation-history-panel";
import { IdeationIntegrationsPanel } from "./ideation-integrations-panel";
import { IdeationValidationPanel } from "./ideation-validation-panel";

/**
 * Stage 3.7.3/3.7.4: Ideation workspace — capture raw ideas, clarify them with
 * an AI preview the user answers and saves explicitly. Concepts, branching,
 * challenge, comparison, and validation land in later waves on this shell.
 */
export function IdeationWorkspace(): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<IdeaDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [rawDescription, setRawDescription] = useState("");
  const [problemArea, setProblemArea] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [constraintsText, setConstraintsText] = useState("");

  const [preview, setPreview] = useState<ClarifyOutput | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);

  const refreshList = useCallback(async () => {
    if (!projectId) return;
    try {
      const rows = await listIdeas(projectId);
      setIdeas(rows);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load ideas");
    }
  }, [projectId]);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    getIdeaDetail(selectedId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load idea");
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  async function onCapture(): Promise<void> {
    if (!projectId || !title.trim() || !rawDescription.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createIdea(projectId, {
        title: title.trim(),
        rawDescription: rawDescription.trim(),
        problemArea: problemArea.trim() || undefined,
        targetAudience: targetAudience.trim() || undefined,
        constraints: constraintsText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 24),
      });
      setTitle("");
      setRawDescription("");
      setProblemArea("");
      setTargetAudience("");
      setConstraintsText("");
      setPreview(null);
      setSelectedId(created.id);
      await refreshList();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not capture idea");
    } finally {
      setBusy(false);
    }
  }

  async function onClarify(): Promise<void> {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      const out = await clarifyPreview(selectedId);
      setPreview(out);
      setAnswers(out.questions.map(() => ""));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Clarify preview failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveAnswers(): Promise<void> {
    if (!detail || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateIdea(detail.idea.id, {
        clarifications: preview.questions.map((question, i) => ({
          question,
          answer: answers[i] ?? "",
        })),
        expectedVersion: detail.idea.version,
      });
      setDetail((d) => (d ? { ...d, idea: updated } : d));
      setPreview(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save answers");
    } finally {
      setBusy(false);
    }
  }

  const idea = detail?.idea ?? null;

  return (
    <div aria-label="Ideation workspace" className="flex min-h-0 flex-1 text-sm">
      <div
        aria-label="Ideation navigator"
        className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-r p-3"
        style={{ borderColor: "var(--border)" }}
      >
        <h2 className="text-base font-semibold">Ideation Studio</h2>
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Capture a raw idea, then clarify it before exploring directions.
        </p>
        {error ? (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        ) : null}
        <label className="flex flex-col gap-1 text-xs">
          Idea title
          <input
            aria-label="Idea title"
            className="rounded border px-2 py-1 text-sm"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Raw description
          <textarea
            aria-label="Raw description"
            className="min-h-20 rounded border px-2 py-1 text-sm"
            value={rawDescription}
            onChange={(e) => setRawDescription(e.target.value)}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Problem area
          <input
            aria-label="Problem area"
            className="rounded border px-2 py-1 text-sm"
            value={problemArea}
            onChange={(e) => setProblemArea(e.target.value)}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Target audience
          <input
            aria-label="Target audience"
            className="rounded border px-2 py-1 text-sm"
            value={targetAudience}
            onChange={(e) => setTargetAudience(e.target.value)}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Constraints (one per line)
          <textarea
            aria-label="Idea constraints"
            className="min-h-14 rounded border px-2 py-1 text-sm"
            value={constraintsText}
            onChange={(e) => setConstraintsText(e.target.value)}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <button
          type="button"
          aria-label="Capture idea"
          disabled={busy || !title.trim() || !rawDescription.trim()}
          onClick={() => void onCapture()}
          className="rounded bg-neutral-900 px-3 py-1.5 text-white disabled:opacity-50"
        >
          Capture idea
        </button>
        <div className="flex flex-col gap-1" aria-label="Idea list">
          {ideas.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              No ideas yet. Capture your first raw idea above.
            </p>
          ) : (
            ideas.map((row) => (
              <button
                key={row.id}
                type="button"
                aria-label={`Open idea ${row.title}`}
                aria-pressed={selectedId === row.id}
                onClick={() => {
                  setPreview(null);
                  setSelectedId(row.id);
                }}
                className="rounded border px-2 py-1.5 text-left"
                style={{
                  borderColor: "var(--border)",
                  background: selectedId === row.id ? "var(--accent-soft, transparent)" : undefined,
                }}
              >
                <span className="block truncate font-medium">{row.title}</span>
                <span className="block text-xs" style={{ color: "var(--muted)" }}>
                  {row.status}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      <div aria-label="Ideation workbench" className="min-w-0 flex-1 overflow-y-auto p-4">
        {!idea ? (
          <p style={{ color: "var(--muted)" }}>
            Select an idea from the navigator, or capture a new one to begin.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold">{idea.title}</h3>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Status: {idea.status} · Version {idea.version}
            </p>
            <p className="whitespace-pre-wrap">{idea.rawDescription}</p>
            {idea.problemArea ? <p>Problem area: {idea.problemArea}</p> : null}
            {idea.targetAudience ? <p>Target audience: {idea.targetAudience}</p> : null}
            {idea.constraints.length > 0 ? (
              <div aria-label="Idea constraints list">
                <p className="font-medium">Constraints</p>
                <ul className="list-disc pl-5">
                  {idea.constraints.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {idea.clarifications.length > 0 ? (
              <div aria-label="Saved clarifications">
                <p className="font-medium">Clarifications</p>
                <ul className="flex flex-col gap-1">
                  {idea.clarifications.map((c, i) => (
                    <li key={`${c.question}-${i}`}>
                      <span className="font-medium">{c.question}</span>{" "}
                      <span>{c.answer || "(no answer yet)"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <button
                type="button"
                aria-label="Clarify with AI"
                disabled={busy}
                onClick={() => void onClarify()}
                className="rounded bg-neutral-900 px-3 py-1.5 text-white disabled:opacity-50"
              >
                Clarify with AI
              </button>
            </div>
            {preview ? (
              <div
                aria-label="Clarification preview"
                className="flex flex-col gap-3 rounded border p-3"
                style={{ borderColor: "var(--border)" }}
              >
                <p className="font-medium">Clarification preview (not saved yet)</p>
                {preview.restatedProblem ? <p>{preview.restatedProblem}</p> : null}
                {preview.questions.map((question, i) => (
                  <label key={`${question}-${i}`} className="flex flex-col gap-1 text-xs">
                    {question}
                    <textarea
                      aria-label={`Answer ${i + 1}`}
                      className="min-h-12 rounded border px-2 py-1 text-sm"
                      value={answers[i] ?? ""}
                      onChange={(e) =>
                        setAnswers((prev) => prev.map((a, j) => (j === i ? e.target.value : a)))
                      }
                      style={{ borderColor: "var(--border)" }}
                    />
                  </label>
                ))}
                {preview.assumptions.length > 0 ? (
                  <div aria-label="Preview assumptions">
                    <p className="font-medium">Assumptions this idea seems to make</p>
                    <ul className="list-disc pl-5">
                      {preview.assumptions.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <button
                  type="button"
                  aria-label="Save answers"
                  disabled={busy}
                  onClick={() => void onSaveAnswers()}
                  className="self-start rounded border px-3 py-1.5 disabled:opacity-50"
                >
                  Save answers
                </button>
              </div>
            ) : null}
            <IdeationConceptsPanel
              idea={idea}
              concepts={detail?.concepts ?? []}
              onChanged={() => {
                if (selectedId) {
                  void getIdeaDetail(selectedId)
                    .then(setDetail)
                    .catch(() => undefined);
                }
              }}
            />
            <IdeationBranchPanel
              idea={idea}
              concepts={detail?.concepts ?? []}
              onChanged={() => {
                if (selectedId) {
                  void getIdeaDetail(selectedId)
                    .then(setDetail)
                    .catch(() => undefined);
                }
              }}
            />
            <IdeationEvaluatePanel idea={idea} concepts={detail?.concepts ?? []} />
            <IdeationValidationPanel
              concepts={detail?.concepts ?? []}
              onChanged={() => {
                if (selectedId) {
                  void getIdeaDetail(selectedId)
                    .then(setDetail)
                    .catch(() => undefined);
                }
              }}
            />
            <IdeationIntegrationsPanel
              idea={idea}
              concepts={detail?.concepts ?? []}
              onChanged={() => {
                if (selectedId) {
                  void getIdeaDetail(selectedId)
                    .then(setDetail)
                    .catch(() => undefined);
                }
              }}
            />
            <IdeationHistoryPanel
              idea={idea}
              concepts={detail?.concepts ?? []}
              onChanged={() => {
                if (selectedId) {
                  void getIdeaDetail(selectedId)
                    .then(setDetail)
                    .catch(() => undefined);
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
