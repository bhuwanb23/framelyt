"use client";

import { useEffect, useState, type JSX } from "react";
import {
  EXPERIMENT_TRANSITIONS,
  type AnalyticsExperimentStatus,
  type ExperimentDto,
  type ExperimentResultDto,
  type ExperimentEvaluation,
  type MetricDto,
} from "@onesource/shared";
import {
  createExperiment,
  createExperimentResult,
  evaluateExperiment,
  listExperimentResults,
  listExperiments,
  transitionExperiment,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.15: experiments panel — planning form (the
 * selected metric becomes the primary metric), lifecycle
 * transitions with optimistic status checks, and variant
 * result recording. The predefined plan is frozen at
 * creation; there is no edit path.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const btnClass =
  "self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function ExperimentsPanel({ projectId, metric }: Props): JSX.Element {
  const [expKey, setExpKey] = useState("onboarding_v2");
  const [expName, setExpName] = useState("Onboarding v2");
  const [hypothesis, setHypothesis] = useState("Simplified onboarding lifts activation.");
  const [variantsText, setVariantsText] = useState("control=Control\ntreatment=Treatment");
  const [controlKey, setControlKey] = useState("control");
  const [experiments, setExperiments] = useState<ExperimentDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [results, setResults] = useState<ExperimentResultDto[]>([]);
  const [resultVariant, setResultVariant] = useState("control");
  const [resultSample, setResultSample] = useState("100");
  const [resultNumerator, setResultNumerator] = useState("20");
  const [resultValue, setResultValue] = useState("0.2");
  const [evaluation, setEvaluation] = useState<ExperimentEvaluation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh(): Promise<void> {
    try {
      const list = await listExperiments(projectId);
      setExperiments(list);
      if (list.length && !selectedId) setSelectedId(list[list.length - 1]!.id);
    } catch {
      // Panel remains usable without the list.
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (!selectedId) {
      setResults([]);
      return;
    }
    void listExperimentResults(projectId, selectedId)
      .then(setResults)
      .catch(() => setResults([]));
  }, [projectId, selectedId]);

  async function handleCreate(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      const variants = variantsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [key, name] = line.split("=");
          return { key: (key ?? "").trim(), name: (name ?? key ?? "").trim() };
        })
        .filter((v) => v.key);
      const created = await createExperiment(projectId, {
        key: expKey.trim(),
        name: expName.trim(),
        hypothesis: hypothesis.trim(),
        variants,
        controlKey: controlKey.trim() || undefined,
        primaryMetricId: metric.id,
        metricId: metric.id,
      });
      setSelectedId(created.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create experiment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTransition(
    exp: ExperimentDto,
    to: AnalyticsExperimentStatus,
  ): Promise<void> {
    setBusy(true);
    setError("");
    try {
      await transitionExperiment(projectId, exp.id, { toStatus: to, expectedStatus: exp.status });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transition failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddResult(): Promise<void> {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      await createExperimentResult(projectId, selectedId, {
        variantKey: resultVariant.trim(),
        sampleSize: Number(resultSample) || 0,
        numerator: resultNumerator.trim() ? Number(resultNumerator) : undefined,
        value: Number(resultValue) || 0,
      });
      setResults(await listExperimentResults(projectId, selectedId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Record result failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEvaluate(): Promise<void> {
    if (!selectedId) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await evaluateExperiment(projectId, selectedId, {});
      setEvaluation(outcome);
      setResults(await listExperimentResults(projectId, selectedId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Experiments" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Experiments</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Predefined hypothesis, variants, and metrics are frozen at creation; lifecycle moves forward
        only. Analysis only — no traffic allocation.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-4">
        <label className={labelClass}>
          Experiment key
          <input
            aria-label="Experiment key"
            className={inputClass}
            value={expKey}
            onChange={(e) => setExpKey(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Experiment name
          <input
            aria-label="Experiment name"
            className={inputClass}
            value={expName}
            onChange={(e) => setExpName(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Hypothesis
          <input
            aria-label="Experiment hypothesis"
            className={inputClass}
            value={hypothesis}
            onChange={(e) => setHypothesis(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Control variant key
          <input
            aria-label="Control variant key"
            className={inputClass}
            value={controlKey}
            onChange={(e) => setControlKey(e.target.value)}
          />
        </label>
      </div>
      <label className={labelClass}>
        Variants (key=Name, one per line)
        <textarea
          aria-label="Experiment variants"
          className={inputClass}
          value={variantsText}
          onChange={(e) => setVariantsText(e.target.value)}
          rows={2}
        />
      </label>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleCreate()}
        className={btnClass}
      >
        Create experiment
      </button>

      {experiments.length ? (
        <ul aria-label="Experiment list" className="flex flex-col gap-1 text-sm">
          {experiments.map((exp) => (
            <li key={exp.id} className="flex flex-wrap items-center gap-2">
              <button type="button" className="underline" onClick={() => setSelectedId(exp.id)}>
                {exp.name}
              </button>
              <span>{exp.status}</span>
              {EXPERIMENT_TRANSITIONS[exp.status]
                .filter((to) => to !== "ARCHIVED")
                .map((to) => (
                  <button
                    key={to}
                    type="button"
                    disabled={busy}
                    className="underline"
                    onClick={() => void handleTransition(exp, to)}
                  >
                    → {to}
                  </button>
                ))}
            </li>
          ))}
        </ul>
      ) : null}

      {selectedId ? (
        <div className="flex flex-col gap-2">
          <div className="grid gap-2 sm:grid-cols-4">
            <label className={labelClass}>
              Result variant key
              <input
                aria-label="Result variant key"
                className={inputClass}
                value={resultVariant}
                onChange={(e) => setResultVariant(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Sample size
              <input
                aria-label="Result sample size"
                type="number"
                className={inputClass}
                value={resultSample}
                onChange={(e) => setResultSample(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Numerator
              <input
                aria-label="Result numerator"
                type="number"
                className={inputClass}
                value={resultNumerator}
                onChange={(e) => setResultNumerator(e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Value
              <input
                aria-label="Result value"
                type="number"
                step="any"
                className={inputClass}
                value={resultValue}
                onChange={(e) => setResultValue(e.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAddResult()}
            className={btnClass}
          >
            Record result
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleEvaluate()}
            className={btnClass}
          >
            Evaluate treatment vs control
          </button>
          {evaluation ? (
            <div aria-label="Experiment evaluation" className="flex flex-col gap-1 text-sm">
              <p>
                Verdict: {evaluation.verdict} · difference {evaluation.absDifference} (95% CI{" "}
                {evaluation.ciLower}…{evaluation.ciUpper}) · p={evaluation.pValue}
              </p>
              {evaluation.warnings.map((w) => (
                <p key={w} className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  {w}
                </p>
              ))}
            </div>
          ) : null}
          {results.length ? (
            <ul aria-label="Experiment results" className="text-sm">
              {results.map((r) => (
                <li key={r.id}>
                  {r.variantKey}: n={r.sampleSize}, value={r.value}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
