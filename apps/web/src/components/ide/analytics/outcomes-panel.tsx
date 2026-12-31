"use client";

import { useEffect, useState, type JSX } from "react";
import type { MetricDto, OutcomeReviewDto } from "@onesource/shared";
import { createOutcomeReview, listOutcomeReviews } from "@/lib/api/analytics";

/**
 * Stage 3.14.18: decision-to-outcome panel — link a decision
 * to the selected metric, compare baseline vs current windows
 * against an explicit target/direction, and record the
 * classified outcome review with its limitations. Improvement
 * after a decision is reported as association, never proof of
 * causation.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const btnClass =
  "self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function OutcomesPanel({ projectId, metric }: Props): JSX.Element {
  const [decisionId, setDecisionId] = useState("");
  const [baselineStart, setBaselineStart] = useState("2026-01-01T00:00:00.000Z");
  const [baselineEnd, setBaselineEnd] = useState("2026-01-31T00:00:00.000Z");
  const [currentStart, setCurrentStart] = useState("2026-02-01T00:00:00.000Z");
  const [currentEnd, setCurrentEnd] = useState("2026-02-28T00:00:00.000Z");
  const [direction, setDirection] = useState<string>("INCREASE");
  const [targetValue, setTargetValue] = useState("");
  const [reviews, setReviews] = useState<OutcomeReviewDto[]>([]);
  const [latest, setLatest] = useState<OutcomeReviewDto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh(): Promise<void> {
    try {
      setReviews(await listOutcomeReviews(projectId));
    } catch {
      // Panel remains usable without the list.
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  async function handleCreate(): Promise<void> {
    if (!metric || !decisionId.trim()) return;
    setBusy(true);
    setError("");
    try {
      const created = await createOutcomeReview(projectId, {
        decisionEntityId: decisionId.trim(),
        metricId: metric.id,
        baselinePeriodStart: baselineStart,
        baselinePeriodEnd: baselineEnd,
        currentPeriodStart: currentStart,
        currentPeriodEnd: currentEnd,
        desiredDirection: direction as "INCREASE" | "DECREASE",
        ...(targetValue.trim() ? { targetValue: Number(targetValue) } : {}),
      });
      setLatest(created);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create outcome review failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Decision outcomes" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Decision-to-outcome</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Connect a decision to the selected metric: baseline vs current windows are classified
        against your explicit target. A later improvement does not by itself prove the decision
        caused it.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={labelClass}>
          Decision entity ID
          <input
            aria-label="Outcome decision ID"
            className={inputClass}
            value={decisionId}
            onChange={(e) => setDecisionId(e.target.value)}
            placeholder="decision entity id"
          />
        </label>
        <label className={labelClass}>
          Desired direction
          <select
            aria-label="Outcome desired direction"
            className={inputClass}
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
          >
            <option value="INCREASE">Increase</option>
            <option value="DECREASE">Decrease</option>
          </select>
        </label>
        <label className={labelClass}>
          Target value (optional)
          <input
            aria-label="Outcome target value"
            type="number"
            step="any"
            className={inputClass}
            value={targetValue}
            onChange={(e) => setTargetValue(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Baseline start
          <input
            aria-label="Baseline start"
            className={inputClass}
            value={baselineStart}
            onChange={(e) => setBaselineStart(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Baseline end
          <input
            aria-label="Baseline end"
            className={inputClass}
            value={baselineEnd}
            onChange={(e) => setBaselineEnd(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Current start
          <input
            aria-label="Current start"
            className={inputClass}
            value={currentStart}
            onChange={(e) => setCurrentStart(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Current end
          <input
            aria-label="Current end"
            className={inputClass}
            value={currentEnd}
            onChange={(e) => setCurrentEnd(e.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy || !decisionId.trim()}
        onClick={() => void handleCreate()}
        className={btnClass}
      >
        Create outcome review
      </button>

      {latest ? (
        <div aria-label="Outcome review result" className="flex flex-col gap-1 text-sm">
          <p>
            Verdict: {latest.verdict} · baseline {latest.baselineValue ?? "—"} → current{" "}
            {latest.currentValue ?? "—"} (delta {latest.deltaPct ?? "—"}%)
          </p>
          {latest.summary ? <p>{latest.summary}</p> : null}
          {latest.limitations.map((l) => (
            <p key={l} className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              {l}
            </p>
          ))}
        </div>
      ) : null}
      {reviews.length ? (
        <ul aria-label="Outcome review list" className="text-sm">
          {reviews.map((r) => (
            <li key={r.id}>
              {r.verdict}: baseline {r.baselineValue ?? "—"} → current {r.currentValue ?? "—"}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
