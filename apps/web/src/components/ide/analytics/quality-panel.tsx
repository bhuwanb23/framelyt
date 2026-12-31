"use client";

import { useState, type JSX } from "react";
import type { MetricDto, MetricQualityReport } from "@onesource/shared";
import { getMetricQuality } from "@/lib/api/analytics";

/**
 * Stage 3.14.7: data-quality panel — surfaces known defects
 * (missing periods, duplicates, staleness) next to the metric so
 * downstream numbers are never read without their limitations.
 */

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function QualityPanel({ projectId, metric }: Props): JSX.Element {
  const [report, setReport] = useState<MetricQualityReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleLoad(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      setReport(await getMetricQuality(projectId, metric.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data quality.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Data quality" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Data quality</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleLoad()}
        className="self-start rounded-lg border border-outline-variant px-3 py-1.5 text-sm disabled:opacity-50"
      >
        Load data quality
      </button>
      {report ? (
        <div aria-label="Data quality report" className="flex flex-col gap-1 text-sm">
          <p>
            Quality: {report.status} (score {report.score})
          </p>
          <p>
            Coverage: {report.presentPeriods}/{report.expectedPeriods} periods
          </p>
          <p>Missing periods: {report.missingPeriodStarts.length}</p>
          {report.missingPeriodStarts.length > 0 ? (
            <p style={{ color: "var(--on-surface-variant)" }}>
              Missing:{" "}
              {report.missingPeriodStarts
                .slice(0, 5)
                .map((d) => d.slice(0, 10))
                .join(", ")}
              {report.missingPeriodStarts.length > 5 ? "…" : ""}
            </p>
          ) : null}
          <p>Duplicate rows: {report.duplicateRows}</p>
          <p>
            Freshness: {report.freshness}
            {report.agePeriods !== null ? ` (${report.agePeriods} periods old)` : ""}
          </p>
        </div>
      ) : null}
    </section>
  );
}
