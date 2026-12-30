"use client";

import { useState, type JSX } from "react";
import type { Concept, Evaluation, Idea, PriorityRanking } from "@onesource/shared";
import { listPriorities, overrideScore, runChallenge, runComparison } from "@/lib/api/ideation";

const inputCls = "rounded border px-2 py-1 text-sm";
const inputStyle = { borderColor: "var(--border)" };

/**
 * Stage 3.7.9–3.7.11: Challenge Mode, comparison, prioritization.
 * Findings and scores are candidates with provenance — humans override
 * scores, and the priority order is computed server-side from shown inputs.
 */
export function IdeationEvaluatePanel({
  idea,
  concepts,
}: {
  idea: Idea;
  concepts: Concept[];
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challengeByConcept, setChallengeByConcept] = useState<Record<string, Evaluation>>({});
  const [compareSelection, setCompareSelection] = useState<string[]>([]);
  const [criteriaText, setCriteriaText] = useState("");
  const [comparisons, setComparisons] = useState<Evaluation[]>([]);
  const [priorities, setPriorities] = useState<PriorityRanking[] | null>(null);
  const [humanScores, setHumanScores] = useState<Record<string, string>>({});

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

  async function onChallenge(concept: Concept): Promise<void> {
    await run(async () => {
      const evaluation = await runChallenge(concept.id);
      setChallengeByConcept((prev) => ({ ...prev, [concept.id]: evaluation }));
    });
  }

  async function onCompare(): Promise<void> {
    await run(async () => {
      const criteria = criteriaText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 12);
      const out = await runComparison(idea.id, {
        conceptIds: compareSelection,
        ...(criteria.length > 0 ? { criteria } : {}),
      });
      setComparisons(out);
    });
  }

  async function onOverride(evaluation: Evaluation, criterion: string): Promise<void> {
    const key = `${evaluation.id}:${criterion}`;
    const raw = humanScores[key] ?? "";
    const value = raw.trim() === "" ? null : Number(raw);
    if (value !== null && (Number.isNaN(value) || value < 0 || value > 10)) {
      setError("Human score must be a number from 0 to 10 (or empty to clear).");
      return;
    }
    await run(async () => {
      const updated = await overrideScore(evaluation.id, {
        criterion,
        humanScore: value,
        rationale: "",
      });
      setComparisons((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    });
  }

  async function onPriorities(): Promise<void> {
    await run(async () => {
      setPriorities(await listPriorities(idea.id));
    });
  }

  const titleOf = (conceptId: string) =>
    concepts.find((c) => c.id === conceptId)?.title ?? conceptId;

  return (
    <div aria-label="Evaluate concepts" className="flex flex-col gap-4">
      <p className="font-medium">Challenge, compare &amp; prioritize</p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}

      <div aria-label="Challenge mode" className="flex flex-col gap-2">
        <p className="text-sm font-medium">Challenge Mode</p>
        {concepts.map((concept) => {
          const evaluation = challengeByConcept[concept.id];
          return (
            <div key={concept.id} className="rounded border p-2" style={inputStyle}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{concept.title}</span>
                <button
                  type="button"
                  aria-label={`Challenge ${concept.title}`}
                  disabled={busy}
                  onClick={() => void onChallenge(concept)}
                  className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                  style={inputStyle}
                >
                  Challenge
                </button>
              </div>
              {evaluation ? (
                <div aria-label={`Challenge findings for ${concept.title}`} className="mt-1">
                  <ul className="flex flex-col gap-1">
                    {evaluation.findings.map((f) => (
                      <li key={`${f.title}-${f.source}`} className="text-sm">
                        <span className="font-medium">{f.title}</span>{" "}
                        <span className="text-xs" style={{ color: "var(--muted)" }}>
                          {f.severity} · {f.source}
                        </span>{" "}
                        {f.detail}
                      </li>
                    ))}
                  </ul>
                  {evaluation.summary ? (
                    <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
                      {evaluation.summary}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div aria-label="Comparison" className="flex flex-col gap-2">
        <p className="text-sm font-medium">Compare concepts</p>
        <div className="flex flex-col gap-1">
          {concepts.map((concept) => (
            <label key={concept.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                aria-label={`Compare ${concept.title}`}
                checked={compareSelection.includes(concept.id)}
                onChange={(e) =>
                  setCompareSelection((prev) =>
                    e.target.checked
                      ? [...prev, concept.id].slice(0, 6)
                      : prev.filter((id) => id !== concept.id),
                  )
                }
              />
              {concept.title}
            </label>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-xs">
          Criteria (one per line; blank uses defaults)
          <textarea
            aria-label="Comparison criteria"
            className={`${inputCls} min-h-14`}
            style={inputStyle}
            value={criteriaText}
            onChange={(e) => setCriteriaText(e.target.value)}
          />
        </label>
        <button
          type="button"
          aria-label="Run comparison"
          disabled={busy || compareSelection.length < 2}
          onClick={() => void onCompare()}
          className="self-start rounded bg-primary px-3 py-1.5 font-medium text-on-primary disabled:opacity-50"
        >
          Run comparison
        </button>
        {comparisons.length > 0 ? (
          <div aria-label="Comparison results" className="flex flex-col gap-2">
            {comparisons.map((evaluation) => (
              <div key={evaluation.id} className="rounded border p-2" style={inputStyle}>
                <p className="font-medium">{titleOf(evaluation.conceptId)}</p>
                <ul className="flex flex-col gap-1">
                  {evaluation.scores.map((score) => {
                    const key = `${evaluation.id}:${score.criterion}`;
                    return (
                      <li
                        key={score.criterion}
                        className="flex flex-wrap items-center gap-2 text-sm"
                      >
                        <span className="font-medium">{score.criterion}:</span>
                        <span>
                          AI {score.aiScore ?? "—"}
                          {score.humanScore !== null ? ` · You ${score.humanScore}` : ""}
                        </span>
                        <input
                          aria-label={`Human score for ${score.criterion} on ${titleOf(evaluation.conceptId)}`}
                          className={`${inputCls} w-20`}
                          style={inputStyle}
                          inputMode="decimal"
                          placeholder="0–10"
                          value={humanScores[key] ?? ""}
                          onChange={(e) =>
                            setHumanScores((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          aria-label={`Save human score for ${score.criterion} on ${titleOf(evaluation.conceptId)}`}
                          disabled={busy}
                          onClick={() => void onOverride(evaluation, score.criterion)}
                          className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                          style={inputStyle}
                        >
                          Save
                        </button>
                        <span style={{ color: "var(--muted)" }}>{score.rationale}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div aria-label="Prioritization" className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">Evidence-aware priorities</p>
          <button
            type="button"
            aria-label="Refresh priorities"
            disabled={busy}
            onClick={() => void onPriorities()}
            className="rounded border px-2 py-0.5 text-xs disabled:opacity-50"
            style={inputStyle}
          >
            Refresh
          </button>
        </div>
        {priorities ? (
          <ol aria-label="Priority ranking" className="flex flex-col gap-1">
            {priorities.map((p, i) => (
              <li key={p.conceptId} className="rounded border px-2 py-1 text-sm" style={inputStyle}>
                <span className="font-medium">
                  {i + 1}. {p.title} — {p.priority}/100
                </span>{" "}
                <span style={{ color: "var(--muted)" }}>{p.drivers.join("; ")}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Run a comparison or challenge first, then refresh to see the deterministic ranking.
          </p>
        )}
      </div>
    </div>
  );
}
