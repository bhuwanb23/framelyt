"use client";

import { useState, type JSX } from "react";
import type { FeatureAdoptionResult, MetricDto } from "@onesource/shared";
import { runAdoption } from "@/lib/api/analytics";

/**
 * Stage 3.14.13: feature adoption panel — per-feature unique
 * users and adoption rate against the eligible population
 * (subjects with the eligibility event when set), frequency,
 * repeat usage, and low-adoption flags.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

function pct(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 1000) / 10}%`;
}

export function AdoptionPanel({ projectId, metric }: Props): JSX.Element {
  const [eligibleEvent, setEligibleEvent] = useState("signed_up");
  const [grain, setGrain] = useState<string>("");
  const [threshold, setThreshold] = useState("0.1");
  const [result, setResult] = useState<FeatureAdoptionResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleRun(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await runAdoption(projectId, metric.id, {
        featureDimension: "feature",
        subjectDimension: "subject",
        eventDimension: "event",
        ...(eligibleEvent.trim() ? { eligibleEvent: eligibleEvent.trim() } : {}),
        ...(grain ? { grain: grain as "HOUR" | "DAY" | "WEEK" | "MONTH" | "QUARTER" } : {}),
        lowAdoptionThreshold: Number(threshold) || 0.1,
      });
      setResult(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Adoption run failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Feature adoption" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Feature adoption &amp; engagement</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Adoption rate = unique feature users ÷ eligible subjects (subjects with the eligibility
        event; blank = every observed subject). Features below the low-adoption threshold are
        flagged.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={labelClass}>
          Eligibility event (blank = all subjects)
          <input
            aria-label="Eligibility event"
            className={inputClass}
            value={eligibleEvent}
            onChange={(e) => setEligibleEvent(e.target.value)}
            placeholder="signed_up"
          />
        </label>
        <label className={labelClass}>
          Trend grain (blank = metric default)
          <select
            aria-label="Adoption grain"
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
          Low-adoption threshold (0–1)
          <input
            aria-label="Low-adoption threshold"
            type="number"
            step="0.05"
            min={0}
            max={1}
            className={inputClass}
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleRun()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Run adoption
      </button>

      {result ? (
        <div aria-label="Adoption result" className="flex flex-col gap-2">
          <p className="text-sm">
            Eligible subjects {result.eligibleCount} · observed subjects {result.subjectCount}
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-2">Feature</th>
                <th className="py-1 pr-2">Users</th>
                <th className="py-1 pr-2">Adoption</th>
                <th className="py-1 pr-2">Frequency</th>
                <th className="py-1 pr-2">Repeat</th>
                <th className="py-1">Flag</th>
              </tr>
            </thead>
            <tbody>
              {result.features.map((f) => (
                <tr key={f.feature}>
                  <td className="py-1 pr-2">{f.feature}</td>
                  <td className="py-1 pr-2">{f.uniqueUsers}</td>
                  <td className="py-1 pr-2">{pct(f.adoptionRate)}</td>
                  <td className="py-1 pr-2">
                    {f.frequencyPerUser === null ? "—" : f.frequencyPerUser}
                  </td>
                  <td className="py-1 pr-2">{pct(f.repeatRate)}</td>
                  <td className="py-1">{f.lowAdoption ? "low adoption" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
