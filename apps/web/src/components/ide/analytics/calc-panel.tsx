"use client";

import { useState, type JSX } from "react";
import type { MetricDto, MetricSeriesResult } from "@onesource/shared";
import { getMetricSeries } from "@/lib/api/analytics";

/**
 * Stage 3.14.8: calculation results panel — loads the metric's
 * deterministic per-period series and headlines the latest
 * calculated value with the trailing points in a small table.
 */

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function CalcPanel({ projectId, metric }: Props): JSX.Element {
  const [series, setSeries] = useState<MetricSeriesResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleCalculate(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      setSeries(await getMetricSeries(projectId, metric.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Calculation failed.");
    } finally {
      setBusy(false);
    }
  }

  const latest = series
    ? ([...series.points].reverse().find((p) => p.value !== null)?.value ?? null)
    : null;
  const tail = series ? series.points.slice(-10) : [];

  return (
    <section aria-label="Calculation" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Calculation</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleCalculate()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Calculate metric
      </button>
      {series ? (
        <div aria-label="Calculation result" className="flex flex-col gap-2">
          <p className="text-sm">
            Value: {latest === null ? "—" : latest}
            {metric?.unit ? ` ${metric.unit}` : ""}
            <span style={{ color: "var(--on-surface-variant)" }}>
              {" "}
              ({series.aggregation}, engine v{series.calculationVersion}, {series.rowCount} rows)
            </span>
          </p>
          {tail.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
              No calculated points yet.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="py-1 pr-2">Period</th>
                  <th className="py-1">Value</th>
                </tr>
              </thead>
              <tbody>
                {tail.map((point) => (
                  <tr key={point.periodStart}>
                    <td className="py-1 pr-2">{point.periodStart.slice(0, 10)}</td>
                    <td className="py-1">{point.value === null ? "—" : point.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </section>
  );
}
