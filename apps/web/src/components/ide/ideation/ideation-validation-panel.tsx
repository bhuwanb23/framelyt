"use client";

import { useEffect, useState, type JSX } from "react";
import type {
  Assumption,
  AssumptionsOutput,
  Concept,
  Experiment,
  Hypothesis,
  ValidationPlanOutput,
} from "@onesource/shared";
import {
  assumptionsPreview,
  bulkCreateAssumptions,
  bulkCreateExperiments,
  createAssumptionForConcept,
  createHypothesis,
  listAssumptions,
  listExperiments,
  listHypotheses,
  updateAssumption,
  updateExperiment,
  updateHypothesis,
  validationPreview,
} from "@/lib/api/ideation";

const inputCls = "rounded border px-2 py-1 text-sm";
const inputStyle = { borderColor: "var(--border)" };
const UNCERTAINTY_STATUSES = ["OPEN", "TESTING", "VALIDATED", "INVALIDATED"] as const;
const EXPERIMENT_STATUSES = ["PROPOSED", "RUNNING", "COMPLETED", "ABANDONED"] as const;

/**
 * Stage 3.7.12–3.7.13: assumptions, hypotheses, validation experiments.
 * AI extraction/planning are previews applied explicitly; statuses and
 * learnings are always human-entered.
 */
export function IdeationValidationPanel({
  concepts,
  onChanged,
}: {
  concepts: Concept[];
  onChanged: () => void;
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assumptions, setAssumptions] = useState<Record<string, Assumption[]>>({});
  const [hypotheses, setHypotheses] = useState<Record<string, Hypothesis[]>>({});
  const [experiments, setExperiments] = useState<Record<string, Experiment[]>>({});
  const [extractPreview, setExtractPreview] = useState<Record<string, AssumptionsOutput>>({});
  const [extractSelected, setExtractSelected] = useState<Record<string, number[]>>({});
  const [planPreview, setPlanPreview] = useState<Record<string, ValidationPlanOutput>>({});
  const [planSelected, setPlanSelected] = useState<Record<string, number[]>>({});
  const [newAssumption, setNewAssumption] = useState<Record<string, string>>({});
  const [newHypothesis, setNewHypothesis] = useState<Record<string, string>>({});
  const [learningDrafts, setLearningDrafts] = useState<Record<string, string>>({});

  async function refreshConcept(conceptId: string): Promise<void> {
    try {
      const [a, h, e] = await Promise.all([
        listAssumptions(conceptId),
        listHypotheses(conceptId),
        listExperiments(conceptId),
      ]);
      setAssumptions((prev) => ({ ...prev, [conceptId]: a }));
      setHypotheses((prev) => ({ ...prev, [conceptId]: h }));
      setExperiments((prev) => ({ ...prev, [conceptId]: e }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load validation data");
    }
  }

  useEffect(() => {
    for (const concept of concepts) void refreshConcept(concept.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concepts.map((c) => c.id).join(",")]);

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

  return (
    <div aria-label="Validate concepts" className="flex flex-col gap-4">
      <p className="font-medium">Assumptions, hypotheses &amp; validation</p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      {concepts.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Create a concept first — assumptions and experiments attach to concepts.
        </p>
      ) : null}
      {concepts.map((concept) => (
        <ConceptValidationBlock
          key={concept.id}
          concept={concept}
          assumptions={assumptions[concept.id] ?? []}
          hypotheses={hypotheses[concept.id] ?? []}
          experiments={experiments[concept.id] ?? []}
          extractPreview={extractPreview[concept.id] ?? null}
          extractSelected={extractSelected[concept.id] ?? []}
          planPreview={planPreview[concept.id] ?? null}
          planSelected={planSelected[concept.id] ?? []}
          newAssumption={newAssumption[concept.id] ?? ""}
          newHypothesis={newHypothesis[concept.id] ?? ""}
          learningDrafts={learningDrafts}
          busy={busy}
          run={run}
          refresh={() => refreshConcept(concept.id)}
          onChanged={onChanged}
          setExtractPreview={(out) => setExtractPreview((prev) => ({ ...prev, [concept.id]: out }))}
          setExtractSelected={(idx) =>
            setExtractSelected((prev) => ({ ...prev, [concept.id]: idx }))
          }
          setPlanPreview={(out) => setPlanPreview((prev) => ({ ...prev, [concept.id]: out }))}
          setPlanSelected={(idx) => setPlanSelected((prev) => ({ ...prev, [concept.id]: idx }))}
          setNewAssumption={(v) => setNewAssumption((prev) => ({ ...prev, [concept.id]: v }))}
          setNewHypothesis={(v) => setNewHypothesis((prev) => ({ ...prev, [concept.id]: v }))}
          setLearning={(experimentId, v) =>
            setLearningDrafts((prev) => ({ ...prev, [experimentId]: v }))
          }
        />
      ))}
    </div>
  );
}

interface BlockProps {
  concept: Concept;
  assumptions: Assumption[];
  hypotheses: Hypothesis[];
  experiments: Experiment[];
  extractPreview: AssumptionsOutput | null;
  extractSelected: number[];
  planPreview: ValidationPlanOutput | null;
  planSelected: number[];
  newAssumption: string;
  newHypothesis: string;
  learningDrafts: Record<string, string>;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  onChanged: () => void;
  setExtractPreview: (out: AssumptionsOutput) => void;
  setExtractSelected: (idx: number[]) => void;
  setPlanPreview: (out: ValidationPlanOutput) => void;
  setPlanSelected: (idx: number[]) => void;
  setNewAssumption: (v: string) => void;
  setNewHypothesis: (v: string) => void;
  setLearning: (experimentId: string, v: string) => void;
}

function ConceptValidationBlock(p: BlockProps): JSX.Element {
  const { concept } = p;
  return (
    <div
      className="rounded border p-3"
      style={inputStyle}
      aria-label={`Validation for ${concept.title}`}
    >
      <p className="font-medium">{concept.title}</p>

      <div aria-label={`Assumptions for ${concept.title}`} className="mt-2 flex flex-col gap-1">
        <p className="text-sm font-medium">Assumptions</p>
        <ul className="flex flex-col gap-1">
          {(p.assumptions ?? []).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{a.statement}</span>
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {a.status}
                {a.category ? ` · ${a.category}` : ""}
              </span>
              <select
                aria-label={`Assumption status for ${a.statement}`}
                className={inputCls}
                style={inputStyle}
                value={a.status}
                disabled={p.busy}
                onChange={(e) =>
                  void p.run(async () => {
                    await updateAssumption(a.id, {
                      status: e.target.value as Assumption["status"],
                      expectedVersion: a.version,
                    });
                    await p.refresh();
                  })
                }
              >
                {UNCERTAINTY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={`New assumption for ${concept.title}`}
            className={`${inputCls} min-w-56 flex-1`}
            style={inputStyle}
            placeholder="An assumption this concept depends on…"
            value={p.newAssumption}
            onChange={(e) => p.setNewAssumption(e.target.value)}
          />
          <button
            type="button"
            aria-label={`Add assumption to ${concept.title}`}
            disabled={p.busy || !p.newAssumption.trim()}
            onClick={() =>
              void p.run(async () => {
                await createAssumptionForConcept(concept.id, {
                  conceptId: concept.id,
                  statement: p.newAssumption.trim(),
                });
                p.setNewAssumption("");
                await p.refresh();
              })
            }
            className="rounded border px-2 py-1 text-xs disabled:opacity-50"
            style={inputStyle}
          >
            Add
          </button>
          <button
            type="button"
            aria-label={`Extract assumptions for ${concept.title}`}
            disabled={p.busy}
            onClick={() =>
              void p.run(async () => {
                const out = await assumptionsPreview(concept.id);
                p.setExtractPreview(out);
                p.setExtractSelected(out.assumptions.map((_, i) => i));
              })
            }
            className="rounded border px-2 py-1 text-xs disabled:opacity-50"
            style={inputStyle}
          >
            Extract with AI
          </button>
        </div>
        {p.extractPreview ? (
          <div
            aria-label={`Assumption extraction preview for ${concept.title}`}
            className="rounded border p-2"
            style={inputStyle}
          >
            <p className="text-sm font-medium">Extracted assumptions (preview)</p>
            {p.extractPreview.assumptions.map((item, i) => (
              <label key={item.statement} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  aria-label={`Select extracted assumption ${item.statement}`}
                  className="mt-1"
                  checked={p.extractSelected.includes(i)}
                  onChange={(e) =>
                    p.setExtractSelected(
                      e.target.checked
                        ? [...p.extractSelected, i]
                        : p.extractSelected.filter((j) => j !== i),
                    )
                  }
                />
                <span>
                  {item.statement} <span style={{ color: "var(--muted)" }}>{item.category}</span>
                </span>
              </label>
            ))}
            <button
              type="button"
              aria-label={`Save extracted assumptions for ${concept.title}`}
              disabled={p.busy || p.extractSelected.length === 0}
              onClick={() =>
                void p.run(async () => {
                  const items = p.extractPreview!.assumptions.filter((_, i) =>
                    p.extractSelected.includes(i),
                  );
                  await bulkCreateAssumptions(concept.id, { items });
                  await p.refresh();
                })
              }
              className="mt-1 rounded bg-primary px-3 py-1 text-xs font-medium text-on-primary disabled:opacity-50"
            >
              Save selected
            </button>
          </div>
        ) : null}
      </div>

      <div aria-label={`Hypotheses for ${concept.title}`} className="mt-3 flex flex-col gap-1">
        <p className="text-sm font-medium">Hypotheses</p>
        <ul className="flex flex-col gap-1">
          {(p.hypotheses ?? []).map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{h.statement}</span>
              <select
                aria-label={`Hypothesis status for ${h.statement}`}
                className={inputCls}
                style={inputStyle}
                value={h.status}
                disabled={p.busy}
                onChange={(e) =>
                  void p.run(async () => {
                    await updateHypothesis(h.id, {
                      status: e.target.value as Hypothesis["status"],
                      expectedVersion: h.version,
                    });
                    await p.refresh();
                    p.onChanged();
                  })
                }
              >
                {UNCERTAINTY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={`New hypothesis for ${concept.title}`}
            className={`${inputCls} min-w-56 flex-1`}
            style={inputStyle}
            placeholder="If we build X, then Y will happen because Z…"
            value={p.newHypothesis}
            onChange={(e) => p.setNewHypothesis(e.target.value)}
          />
          <button
            type="button"
            aria-label={`Add hypothesis to ${concept.title}`}
            disabled={p.busy || !p.newHypothesis.trim()}
            onClick={() =>
              void p.run(async () => {
                await createHypothesis(concept.id, { statement: p.newHypothesis.trim() });
                p.setNewHypothesis("");
                await p.refresh();
              })
            }
            className="rounded border px-2 py-1 text-xs disabled:opacity-50"
            style={inputStyle}
          >
            Add hypothesis
          </button>
        </div>
      </div>

      <div aria-label={`Experiments for ${concept.title}`} className="mt-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">Validation experiments</p>
          <button
            type="button"
            aria-label={`Plan validation for ${concept.title}`}
            disabled={p.busy}
            onClick={() =>
              void p.run(async () => {
                const out = await validationPreview(concept.id, {});
                p.setPlanPreview(out);
                p.setPlanSelected(out.experiments.map((_, i) => i));
              })
            }
            className="rounded border px-2 py-1 text-xs disabled:opacity-50"
            style={inputStyle}
          >
            Plan with AI
          </button>
        </div>
        {p.planPreview ? (
          <div
            aria-label={`Validation plan preview for ${concept.title}`}
            className="rounded border p-2"
            style={inputStyle}
          >
            <p className="text-sm font-medium">Proposed experiments (preview)</p>
            {p.planPreview.experiments.map((exp, i) => (
              <label key={exp.title} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  aria-label={`Select experiment ${exp.title}`}
                  className="mt-1"
                  checked={p.planSelected.includes(i)}
                  onChange={(e) =>
                    p.setPlanSelected(
                      e.target.checked
                        ? [...p.planSelected, i]
                        : p.planSelected.filter((j) => j !== i),
                    )
                  }
                />
                <span>
                  <span className="font-medium">{exp.title}.</span> {exp.method}{" "}
                  <span style={{ color: "var(--muted)" }}>
                    Success: {exp.successMetric} · Effort: {exp.effort} · Risk: {exp.risk}
                  </span>
                </span>
              </label>
            ))}
            <button
              type="button"
              aria-label={`Save planned experiments for ${concept.title}`}
              disabled={p.busy || p.planSelected.length === 0}
              onClick={() =>
                void p.run(async () => {
                  const items = p.planPreview!.experiments.filter((_, i) =>
                    p.planSelected.includes(i),
                  );
                  await bulkCreateExperiments(concept.id, { items });
                  await p.refresh();
                })
              }
              className="mt-1 rounded bg-primary px-3 py-1 text-xs font-medium text-on-primary disabled:opacity-50"
            >
              Save selected experiments
            </button>
          </div>
        ) : null}
        <ul className="flex flex-col gap-2">
          {(p.experiments ?? []).map((exp) => (
            <li key={exp.id} className="rounded border p-2" style={inputStyle}>
              <p className="text-sm">
                <span className="font-medium">{exp.title}</span>{" "}
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  {exp.status}
                </span>
              </p>
              <p className="text-sm">{exp.method}</p>
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Success: {exp.successMetric}
                {exp.effort ? ` · Effort: ${exp.effort}` : ""}
                {exp.risk ? ` · Risk: ${exp.risk}` : ""}
              </p>
              {exp.learning ? (
                <p className="text-sm">
                  <span className="font-medium">Learning:</span> {exp.learning}
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Experiment status for ${exp.title}`}
                  className={inputCls}
                  style={inputStyle}
                  value={exp.status}
                  disabled={p.busy}
                  onChange={(e) =>
                    void p.run(async () => {
                      await updateExperiment(exp.id, {
                        status: e.target.value as Experiment["status"],
                        expectedVersion: exp.version,
                      });
                      await p.refresh();
                      p.onChanged();
                    })
                  }
                >
                  {EXPERIMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Learning for ${exp.title}`}
                  className={`${inputCls} min-w-52 flex-1`}
                  style={inputStyle}
                  placeholder="What did we learn?"
                  value={p.learningDrafts[exp.id] ?? ""}
                  onChange={(e) => p.setLearning(exp.id, e.target.value)}
                />
                <button
                  type="button"
                  aria-label={`Save learning for ${exp.title}`}
                  disabled={p.busy || !(p.learningDrafts[exp.id] ?? "").trim()}
                  onClick={() =>
                    void p.run(async () => {
                      await updateExperiment(exp.id, {
                        learning: (p.learningDrafts[exp.id] ?? "").trim(),
                        expectedVersion: exp.version,
                      });
                      await p.refresh();
                      p.onChanged();
                    })
                  }
                  className="rounded border px-2 py-1 text-xs disabled:opacity-50"
                  style={inputStyle}
                >
                  Save learning
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
