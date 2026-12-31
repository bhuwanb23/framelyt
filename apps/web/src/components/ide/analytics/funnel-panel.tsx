"use client";

import { useState, type JSX } from "react";
import type { FunnelResult, MetricDto } from "@onesource/shared";
import { runFunnel } from "@/lib/api/analytics";

/**
 * Stage 3.14.11: funnel panel — ordered steps over the selected
 * metric's event measurements (dimensions `event` + `subject`),
 * with conversion window and counting mode. Results show per-step
 * counts, conversion from previous/first, drop-off, overall
 * conversion, and median time-to-convert.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function FunnelPanel({ projectId, metric }: Props): JSX.Element {
  const [stepsText, setStepsText] = useState(
    "account_created\nworkspace_configured\nfirst_customer",
  );
  const [windowDays, setWindowDays] = useState("30");
  const [countingMode, setCountingMode] = useState<string>("UNIQUE_SUBJECT");
  const [result, setResult] = useState<FunnelResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleRun(): Promise<void> {
    if (!metric) return;
    const events = stepsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (events.length < 2) {
      setError("Enter at least two funnel steps, one event per line.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const outcome = await runFunnel(projectId, metric.id, {
        steps: events.map((event, i) => ({
          key: `step_${i + 1}`,
          event,
        })),
        countingMode: countingMode as "UNIQUE_SUBJECT" | "EVENT_COUNT",
        conversionWindowDays: Number(windowDays) || 30,
        subjectDimension: "subject",
        eventDimension: "event",
      });
      setResult(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Funnel run failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Funnel analysis" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Funnel</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Ordered steps over the selected metric&apos;s event measurements (dimensions event +
        subject). Events must occur in order within the conversion window.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={labelClass}>
          Funnel steps (one event per line)
          <textarea
            aria-label="Funnel steps"
            className={inputClass}
            value={stepsText}
            onChange={(e) => setStepsText(e.target.value)}
            rows={3}
          />
        </label>
        <label className={labelClass}>
          Conversion window (days)
          <input
            aria-label="Conversion window (days)"
            type="number"
            min={1}
            max={365}
            className={inputClass}
            value={windowDays}
            onChange={(e) => setWindowDays(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Counting mode
          <select
            aria-label="Counting mode"
            className={inputClass}
            value={countingMode}
            onChange={(e) => setCountingMode(e.target.value)}
          >
            <option value="UNIQUE_SUBJECT">Unique subjects</option>
            <option value="EVENT_COUNT">Event count</option>
          </select>
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleRun()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Run funnel
      </button>

      {result ? (
        <div aria-label="Funnel result" className="flex flex-col gap-2">
          <p className="text-sm">
            Overall conversion:{" "}
            {result.overallConversion === null
              ? "—"
              : `${Math.round(result.overallConversion * 1000) / 10}%`}
            {result.medianTimeToConvertHours !== null
              ? ` · median time to convert ${result.medianTimeToConvertHours}h`
              : ""}
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-2">Step</th>
                <th className="py-1 pr-2">Count</th>
                <th className="py-1 pr-2">From previous</th>
                <th className="py-1">Drop-off</th>
              </tr>
            </thead>
            <tbody>
              {result.steps.map((step) => (
                <tr key={step.key}>
                  <td className="py-1 pr-2">{step.event}</td>
                  <td className="py-1 pr-2">{step.count}</td>
                  <td className="py-1 pr-2">
                    {step.conversionFromPrevious === null
                      ? "—"
                      : `${Math.round(step.conversionFromPrevious * 1000) / 10}%`}
                  </td>
                  <td className="py-1">
                    {step.dropOffFromPrevious === null
                      ? "—"
                      : `${Math.round(step.dropOffFromPrevious * 1000) / 10}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
