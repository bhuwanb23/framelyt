"use client";

import { useEffect, useState, type JSX } from "react";
import type {
  BrainstormOutput,
  Concept,
  ConceptDraft,
  ConceptStatus,
  ExploreOutput,
  Idea,
} from "@onesource/shared";
import {
  brainstormPreview,
  bulkCreateConcepts,
  createConcept,
  explorePreview,
  updateConcept,
} from "@/lib/api/ideation";

const CONCEPT_STATUSES: ConceptStatus[] = [
  "DRAFT",
  "DEVELOPING",
  "UNDER_REVIEW",
  "VALIDATING",
  "SELECTED",
  "REJECTED",
  "ARCHIVED",
];

interface DraftForm {
  title: string;
  problem: string;
  targetUsers: string;
  solution: string;
  valueProposition: string;
  capabilitiesText: string;
  differentiation: string;
  risksText: string;
  openQuestionsText: string;
}

const EMPTY_DRAFT: DraftForm = {
  title: "",
  problem: "",
  targetUsers: "",
  solution: "",
  valueProposition: "",
  capabilitiesText: "",
  differentiation: "",
  risksText: "",
  openQuestionsText: "",
};

function lines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 24);
}

function toDraft(form: DraftForm): ConceptDraft {
  return {
    title: form.title.trim(),
    problem: form.problem.trim(),
    targetUsers: form.targetUsers.trim(),
    solution: form.solution.trim(),
    valueProposition: form.valueProposition.trim(),
    capabilities: lines(form.capabilitiesText),
    differentiation: form.differentiation.trim(),
    risks: lines(form.risksText),
    openQuestions: lines(form.openQuestionsText),
  };
}

function fromConcept(concept: Concept): DraftForm {
  return {
    title: concept.title,
    problem: concept.problem,
    targetUsers: concept.targetUsers,
    solution: concept.solution,
    valueProposition: concept.valueProposition,
    capabilitiesText: concept.capabilities.join("\n"),
    differentiation: concept.differentiation,
    risksText: concept.risks.join("\n"),
    openQuestionsText: concept.openQuestions.join("\n"),
  };
}

/**
 * Stage 3.7.5–3.7.7 workbench panel: explore preview, brainstorm preview with
 * selectable apply, manual concept creation, and version-checked editing.
 * AI output is a preview until the user applies it.
 */
export function IdeationConceptsPanel({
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
  const [explore, setExplore] = useState<ExploreOutput | null>(null);
  const [brainstorm, setBrainstorm] = useState<BrainstormOutput | null>(null);
  const [selectedDrafts, setSelectedDrafts] = useState<number[]>([]);
  const [draft, setDraft] = useState<DraftForm>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<ConceptStatus>("DRAFT");

  useEffect(() => {
    setExplore(null);
    setBrainstorm(null);
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
  }, [idea.id]);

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

  function setField(key: keyof DraftForm, value: string): void {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  async function onExplore(): Promise<void> {
    await run(async () => {
      const out = await explorePreview(idea.id, {});
      setExplore(out);
    });
  }

  async function onBrainstorm(): Promise<void> {
    await run(async () => {
      const out = await brainstormPreview(idea.id, { count: 3 });
      setBrainstorm(out);
      setSelectedDrafts(out.concepts.map((_, i) => i));
    });
  }

  async function onApplyBrainstorm(): Promise<void> {
    if (!brainstorm) return;
    await run(async () => {
      const drafts = brainstorm.concepts.filter((_, i) => selectedDrafts.includes(i));
      if (drafts.length === 0) return;
      await bulkCreateConcepts(idea.id, { drafts });
      setBrainstorm(null);
      onChanged();
    });
  }

  async function onCreateOrSave(): Promise<void> {
    await run(async () => {
      if (editingId) {
        const current = concepts.find((c) => c.id === editingId);
        if (!current) return;
        const d = toDraft(draft);
        await updateConcept(editingId, {
          title: d.title,
          problem: d.problem,
          targetUsers: d.targetUsers,
          solution: d.solution,
          valueProposition: d.valueProposition,
          capabilities: d.capabilities,
          differentiation: d.differentiation,
          risks: d.risks,
          openQuestions: d.openQuestions,
          ...(editStatus !== current.status ? { status: editStatus } : {}),
          expectedVersion: current.version,
        });
      } else {
        await createConcept(idea.id, { draft: toDraft(draft) });
      }
      setEditingId(null);
      setDraft(EMPTY_DRAFT);
      onChanged();
    });
  }

  function startEdit(concept: Concept): void {
    setEditingId(concept.id);
    setEditStatus(concept.status);
    setDraft(fromConcept(concept));
  }

  const inputCls = "rounded border px-2 py-1 text-sm";
  const inputStyle = { borderColor: "var(--border)" };

  return (
    <div aria-label="Idea concepts" className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-label="Explore with AI"
          disabled={busy}
          onClick={() => void onExplore()}
          className="rounded bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
        >
          Explore with AI
        </button>
        <button
          type="button"
          aria-label="Brainstorm alternatives"
          disabled={busy}
          onClick={() => void onBrainstorm()}
          className="rounded border px-3 py-1.5 disabled:opacity-50"
          style={inputStyle}
        >
          Brainstorm alternatives
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}

      {explore ? (
        <div aria-label="Explore preview" className="rounded border p-3" style={inputStyle}>
          <p className="font-medium">Explore directions (preview)</p>
          <ul className="flex flex-col gap-2">
            {explore.directions.map((d) => (
              <li key={d.title}>
                <span className="font-medium">{d.title}.</span> {d.summary}{" "}
                <span style={{ color: "var(--muted)" }}>{d.rationale}</span>
              </li>
            ))}
          </ul>
          {explore.questions.length > 0 ? (
            <List title="Open questions" items={explore.questions} />
          ) : null}
          {explore.assumptions.length > 0 ? (
            <List title="Assumptions to test" items={explore.assumptions} />
          ) : null}
        </div>
      ) : null}

      {brainstorm ? (
        <div aria-label="Brainstorm preview" className="rounded border p-3" style={inputStyle}>
          <p className="font-medium">Brainstorm alternatives (preview)</p>
          <div className="flex flex-col gap-2">
            {brainstorm.concepts.map((c, i) => (
              <label key={c.title} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  aria-label={`Select alternative ${c.title}`}
                  checked={selectedDrafts.includes(i)}
                  onChange={(e) =>
                    setSelectedDrafts((prev) =>
                      e.target.checked ? [...prev, i] : prev.filter((j) => j !== i),
                    )
                  }
                  className="mt-1"
                />
                <span>
                  <span className="font-medium">{c.title}.</span> {c.solution}{" "}
                  <span style={{ color: "var(--muted)" }}>{c.valueProposition}</span>
                </span>
              </label>
            ))}
          </div>
          <button
            type="button"
            aria-label="Create selected concepts"
            disabled={busy || selectedDrafts.length === 0}
            onClick={() => void onApplyBrainstorm()}
            className="mt-2 rounded bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
          >
            Create selected concepts
          </button>
        </div>
      ) : null}

      <div aria-label="Concept list">
        <p className="font-medium">Concepts {concepts.length > 0 ? `(${concepts.length})` : ""}</p>
        {concepts.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            No concepts yet. Explore, brainstorm, or write one below.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {concepts.map((c) => (
              <li key={c.id} className="rounded border p-2" style={inputStyle}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{c.title}</span>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {c.status} · v{c.version}
                  </span>
                </div>
                <p>{c.solution}</p>
                <button
                  type="button"
                  aria-label={`Edit concept ${c.title}`}
                  onClick={() => startEdit(c)}
                  className="mt-1 rounded border px-2 py-0.5 text-xs"
                  style={inputStyle}
                >
                  Edit
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        aria-label={editingId ? "Edit concept form" : "New concept form"}
        className="flex flex-col gap-2"
      >
        <p className="font-medium">{editingId ? "Edit concept" : "New concept"}</p>
        <DraftFields
          draft={draft}
          setField={setField}
          inputCls={inputCls}
          inputStyle={inputStyle}
        />
        {editingId ? (
          <label className="flex flex-col gap-1 text-xs">
            Status
            <select
              aria-label="Concept status"
              className={inputCls}
              style={inputStyle}
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as ConceptStatus)}
            >
              {CONCEPT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex gap-2">
          <button
            type="button"
            aria-label={editingId ? "Save concept" : "Create concept"}
            disabled={
              busy || !draft.title.trim() || !draft.problem.trim() || !draft.solution.trim()
            }
            onClick={() => void onCreateOrSave()}
            className="rounded bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
          >
            {editingId ? "Save concept" : "Create concept"}
          </button>
          {editingId ? (
            <button
              type="button"
              aria-label="Cancel edit"
              onClick={() => {
                setEditingId(null);
                setDraft(EMPTY_DRAFT);
              }}
              className="rounded border px-3 py-1.5"
              style={inputStyle}
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }): JSX.Element {
  return (
    <div className="mt-2">
      <p className="font-medium">{title}</p>
      <ul className="list-disc pl-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function DraftFields({
  draft,
  setField,
  inputCls,
  inputStyle,
}: {
  draft: DraftForm;
  setField: (key: keyof DraftForm, value: string) => void;
  inputCls: string;
  inputStyle: { borderColor: string };
}): JSX.Element {
  const fields: Array<{ key: keyof DraftForm; label: string; multiline?: boolean }> = [
    { key: "title", label: "Concept title" },
    { key: "problem", label: "Problem", multiline: true },
    { key: "targetUsers", label: "Target users" },
    { key: "solution", label: "Solution", multiline: true },
    { key: "valueProposition", label: "Value proposition" },
    { key: "capabilitiesText", label: "Capabilities (one per line)", multiline: true },
    { key: "differentiation", label: "Differentiation" },
    { key: "risksText", label: "Risks (one per line)", multiline: true },
    { key: "openQuestionsText", label: "Open questions (one per line)", multiline: true },
  ];
  return (
    <>
      {fields.map((f) => (
        <label key={f.key} className="flex flex-col gap-1 text-xs">
          {f.label}
          {f.multiline ? (
            <textarea
              aria-label={f.label}
              className={`${inputCls} min-h-14`}
              style={inputStyle}
              value={draft[f.key]}
              onChange={(e) => setField(f.key, e.target.value)}
            />
          ) : (
            <input
              aria-label={f.label}
              className={inputCls}
              style={inputStyle}
              value={draft[f.key]}
              onChange={(e) => setField(f.key, e.target.value)}
            />
          )}
        </label>
      ))}
    </>
  );
}
