"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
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

  // Prototype funnel header (ideation_studio.html): stage chips reflect
  // real state only — counts the workspace already has. Evaluation and
  // validation counts live inside their panels, so those chips carry no
  // number rather than an invented one.
  const funnelStages: { label: string; count: number | null }[] = [
    { label: "Capture", count: ideas.length },
    { label: "Clarify", count: idea?.clarifications.length ?? 0 },
    { label: "Concepts", count: detail?.concepts.length ?? 0 },
    { label: "Evaluate", count: null },
    { label: "Validate", count: null },
  ];
  const funnelCurrent = !idea
    ? 0
    : (idea.clarifications.length ?? 0) === 0
      ? 1
      : (detail?.concepts.length ?? 0) === 0
        ? 2
        : 3;

  return (
    <div aria-label="Ideation workspace" className="flex min-h-0 flex-1 flex-col text-sm">
      <div
        aria-label="Ideation funnel"
        className="flex flex-wrap items-center gap-1.5 border-b border-outline-variant bg-surface-container-lowest px-4 py-3"
      >
        <span className="mr-1 font-headline text-title-md text-on-surface">Ideation funnel</span>
        {funnelStages.map((stage, index) => (
          <span key={stage.label} className="flex items-center gap-1.5">
            {index > 0 ? (
              <ChevronRight size={14} aria-hidden="true" className="text-outline" />
            ) : null}
            <span
              aria-current={index === funnelCurrent ? "step" : undefined}
              className={cn(
                "rounded-full px-2.5 py-1 font-label text-label-md",
                index === funnelCurrent
                  ? "bg-primary font-medium text-on-primary"
                  : index < funnelCurrent
                    ? "bg-secondary-container text-on-secondary-container"
                    : "bg-surface-container-low text-on-surface-variant",
              )}
            >
              {stage.label}
              {stage.count !== null ? ` · ${stage.count}` : ""}
            </span>
          </span>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
        <div
          aria-label="Ideation navigator"
          className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-r border-outline-variant bg-surface-container-lowest p-3"
        >
          <h2 className="font-headline text-title-md text-on-surface">Ideation Studio</h2>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Capture a raw idea, then clarify it before exploring directions.
          </p>
          {error ? (
            <p role="alert" className="text-xs text-error">
              {error}
            </p>
          ) : null}
          <label className="flex flex-col gap-1 text-xs">
            Idea title
            <input
              aria-label="Idea title"
              className="rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-sm text-on-surface"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Raw description
            <textarea
              aria-label="Raw description"
              className="min-h-20 rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-sm text-on-surface"
              value={rawDescription}
              onChange={(e) => setRawDescription(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Problem area
            <input
              aria-label="Problem area"
              className="rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-sm text-on-surface"
              value={problemArea}
              onChange={(e) => setProblemArea(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Target audience
            <input
              aria-label="Target audience"
              className="rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-sm text-on-surface"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            Constraints (one per line)
            <textarea
              aria-label="Idea constraints"
              className="min-h-14 rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-sm text-on-surface"
              value={constraintsText}
              onChange={(e) => setConstraintsText(e.target.value)}
            />
          </label>
          <button
            type="button"
            aria-label="Capture idea"
            disabled={busy || !title.trim() || !rawDescription.trim()}
            onClick={() => void onCapture()}
            className="rounded-lg bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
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
                  className={cn(
                    "rounded-lg border px-2.5 py-2 text-left",
                    selectedId === row.id
                      ? "border-outline bg-secondary-container text-on-secondary-container"
                      : "border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low",
                  )}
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
              <h3 className="font-headline text-headline-md text-on-surface">{idea.title}</h3>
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
                  className="rounded-lg bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
                >
                  Clarify with AI
                </button>
              </div>
              {preview ? (
                <div
                  aria-label="Clarification preview"
                  className="flex flex-col gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm"
                >
                  <p className="font-medium">Clarification preview (not saved yet)</p>
                  {preview.restatedProblem ? <p>{preview.restatedProblem}</p> : null}
                  {preview.questions.map((question, i) => (
                    <label key={`${question}-${i}`} className="flex flex-col gap-1 text-xs">
                      {question}
                      <textarea
                        aria-label={`Answer ${i + 1}`}
                        className="min-h-12 rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-sm text-on-surface"
                        value={answers[i] ?? ""}
                        onChange={(e) =>
                          setAnswers((prev) => prev.map((a, j) => (j === i ? e.target.value : a)))
                        }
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
                    className="self-start rounded-lg border border-outline-variant bg-surface-container-low px-3 py-1.5 font-medium text-on-surface hover:bg-surface-container-high disabled:opacity-50"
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
    </div>
  );
}
