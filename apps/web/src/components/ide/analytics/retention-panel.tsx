"use client";

import { useState, type JSX } from "react";
import type { MetricDto, RetentionResult } from "@onesource/shared";
import { runRetention } from "@/lib/api/analytics";

/**
 * Stage 3.14.12: retention panel — cohort table over the
 * selected metric's activity measurements (dimension
 * `subject`). Classic and rolling retention are distinct,
 * explicitly labelled calculations (blueprint §16); cells
 * past the observed data are shown as incomplete.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

function pct(rate: number | null): string {
  return rate === null ? "incomplete" : `${Math.round(rate * 1000) / 10}%`;
}

export function RetentionPanel({ projectId, metric }: Props): JSX.Element {
  const [mode, setMode] = useState<string>("CLASSIC");
  const [grain, setGrain] = useState<string>("");
  const [cohortEvent, setCohortEvent] = useState("");
  const [result, setResult] = useState<RetentionResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleRun(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await runRetention(projectId, metric.id, {
        mode: mode as "CLASSIC" | "ROLLING",
        ...(grain ? { grain: grain as "HOUR" | "DAY" | "WEEK" | "MONTH" | "QUARTER" } : {}),
        subjectDimension: "subject",
        eventDimension: "event",
        ...(cohortEvent.trim() ? { cohortEvent: cohortEvent.trim() } : {}),
        maxPeriods: 12,
      });
      setResult(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retention run failed.");
    } finally {
      setBusy(false);
    }
  }

  const maxAge = result ? result.cohorts.reduce((m, c) => Math.max(m, c.cells.length), 0) : 0;

  return (
    <section aria-label="Retention analysis" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Retention &amp; cohorts</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Cohorts are grouped by each subject&apos;s first period at the metric grain. Classic =
        active in exactly that period; Rolling = active in that period or later.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={labelClass}>
          Retention mode
          <select
            aria-label="Retention mode"
            className={inputClass}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="CLASSIC">Classic</option>
            <option value="ROLLING">Rolling</option>
          </select>
        </label>
        <label className={labelClass}>
          Grain (blank = metric default)
          <select
            aria-label="Retention grain"
            className={inputClass}
            value={grain}
            onChange={(e) => setGrain(e.target.value)}
          >
            <option value="">Metric default</option>
            <option value="DAY">Day</option>
            <option value="WEEK">Week</option>
            <option value="MONTH">Month</option>
            <option value="QUARTER">Quarter</option>
          </select>
        </label>
        <label className={labelClass}>
          Cohort entry event (optional)
          <input
            aria-label="Cohort entry event"
            className={inputClass}
            value={cohortEvent}
            onChange={(e) => setCohortEvent(e.target.value)}
            placeholder="first activity when blank"
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleRun()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Run retention
      </button>

      {result ? (
        <div aria-label="Retention result" className="flex flex-col gap-2">
          <p className="text-sm">
            {result.mode === "CLASSIC" ? "Classic" : "Rolling"} retention · {result.grain} ·
            subjects {result.subjectCount} · cohorts {result.cohortCount}
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-2">Cohort</th>
                <th className="py-1 pr-2">Size</th>
                {Array.from({ length: maxAge }, (_, i) => (
                  <th key={i} className="py-1 pr-2">
                    +{i}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.cohorts.map((cohort) => (
                <tr key={cohort.cohortStart}>
                  <td className="py-1 pr-2">{cohort.cohortStart.slice(0, 10)}</td>
                  <td className="py-1 pr-2">{cohort.size}</td>
                  {cohort.cells.map((cell) => (
                    <td key={cell.age} className="py-1 pr-2">
                      {pct(cell.rate)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
