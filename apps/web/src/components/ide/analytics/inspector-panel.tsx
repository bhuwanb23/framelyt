"use client";

import { useState, type JSX } from "react";
import type { ExplainChartResult, MetricDto, MetricInspectorDto } from "@onesource/shared";
import { explainMetricChart, getMetricInspector } from "@/lib/api/analytics";

/**
 * Stage 3.14.22: Metric Inspector (definition, calculation,
 * source, freshness, goals, version history, ownership) and
 * Explain This Chart with evidence-grounded prose.
 */

const btnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function InspectorPanel({ projectId, metric }: Props): JSX.Element {
  const [inspector, setInspector] = useState<MetricInspectorDto | null>(null);
  const [explanation, setExplanation] = useState<ExplainChartResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleInspect(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      setInspector(await getMetricInspector(projectId, metric.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inspect failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExplain(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      setExplanation(await explainMetricChart(projectId, metric.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Explain failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Metric inspector" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Metric Inspector</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Definition, calculation, source, freshness, goals, and version history for the selected
        metric in one place.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!metric || busy}
          onClick={() => void handleInspect()}
          className={btnClass}
        >
          Inspect metric
        </button>
        <button
          type="button"
          disabled={!metric || busy}
          onClick={() => void handleExplain()}
          className={btnClass}
        >
          Explain this chart
        </button>
      </div>
      {inspector ? (
        <div aria-label="Inspector details" className="text-sm">
          <p>
            {inspector.metric.name} — {inspector.metric.definition}
          </p>
          <p>
            Calculation: {inspector.calculation.aggregation ?? "—"} over{" "}
            {inspector.calculation.timeGrain} periods (missing:{" "}
            {inspector.calculation.missingDataBehavior})
            {inspector.calculation.numeratorDefinition
              ? ` · numerator: ${inspector.calculation.numeratorDefinition}`
              : ""}
            {inspector.calculation.denominatorDefinition
              ? ` · denominator: ${inspector.calculation.denominatorDefinition}`
              : ""}
          </p>
          <p>
            Source: {inspector.metric.sourceKind} · Freshness: {inspector.quality.freshness}{" "}
            (quality {inspector.quality.status}, {inspector.quality.score}) · Owner:{" "}
            {inspector.metric.ownerId ?? "unassigned"}
          </p>
          <p>
            Goals: baseline {inspector.goals.baseline ?? "—"} → target{" "}
            {inspector.goals.target ?? "—"}
            {inspector.goals.unit ? ` ${inspector.goals.unit}` : ""} · {inspector.versions.length}{" "}
            definition version(s)
          </p>
        </div>
      ) : null}
      {explanation ? (
        <div aria-label="Chart explanation" className="text-sm">
          <p>{explanation.explanation}</p>
          <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Evidence: {explanation.evidence.map((e) => `${e.tool} (${e.summary})`).join(" · ")}
          </p>
          {explanation.limitations.map((l) => (
            <p key={l} className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              {l}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
