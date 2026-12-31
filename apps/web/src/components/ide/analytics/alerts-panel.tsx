"use client";

import { useEffect, useState, type JSX } from "react";
import type {
  AlertEventDto,
  AlertEvaluationResult,
  AlertRuleDto,
  MetricDto,
} from "@onesource/shared";
import {
  acknowledgeAlertEvent,
  createAlertRule,
  evaluateAlertRule,
  listAlertEvents,
  listAlertRules,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.20: monitoring & alerts panel — deterministic
 * rule evaluation on demand, event history with dedupe +
 * acknowledgement. No external delivery: events stay in-app.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const btnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function AlertsPanel({ projectId, metric }: Props): JSX.Element {
  const [title, setTitle] = useState("Activation spike watch");
  const [operator, setOperator] = useState<string>("GT");
  const [threshold, setThreshold] = useState("25");
  const [windowDays, setWindowDays] = useState("7");
  const [cooldownHours, setCooldownHours] = useState("24");
  const [rules, setRules] = useState<AlertRuleDto[]>([]);
  const [events, setEvents] = useState<AlertEventDto[]>([]);
  const [lastResult, setLastResult] = useState<AlertEvaluationResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh(): Promise<void> {
    try {
      const [allRules, allEvents] = await Promise.all([
        listAlertRules(projectId),
        listAlertEvents(projectId),
      ]);
      setRules(allRules);
      setEvents(allEvents);
    } catch {
      // Panel remains usable without the lists.
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  async function handleCreate(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      await createAlertRule(projectId, {
        metricId: metric.id,
        title: title.trim(),
        operator: operator as AlertRuleDto["operator"],
        threshold: Number(threshold),
        windowDays: Number(windowDays),
        ...(cooldownHours.trim() ? { cooldownHours: Number(cooldownHours) } : {}),
      });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create alert rule failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEvaluate(rule: AlertRuleDto): Promise<void> {
    setBusy(true);
    setError("");
    try {
      const result = await evaluateAlertRule(projectId, rule.id);
      setLastResult(result);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Alert evaluation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAcknowledge(event: AlertEventDto): Promise<void> {
    setBusy(true);
    setError("");
    try {
      await acknowledgeAlertEvent(projectId, event.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Acknowledge failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Monitoring alerts" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Monitoring &amp; alerts</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Deterministic rules evaluated on demand. Repeated evaluation of the same period is
        deduplicated; triggers respect the cooldown window.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={labelClass}>
          Rule title
          <input
            aria-label="Alert rule title"
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Operator
          <select
            aria-label="Alert operator"
            className={inputClass}
            value={operator}
            onChange={(e) => setOperator(e.target.value)}
          >
            <option value="GT">Greater than (GT)</option>
            <option value="LT">Less than (LT)</option>
            <option value="GTE">Greater or equal (GTE)</option>
            <option value="LTE">Less or equal (LTE)</option>
            <option value="PCT_CHANGE">Percent change (PCT_CHANGE)</option>
            <option value="MOVING_AVERAGE">Moving average deviation (MOVING_AVERAGE)</option>
            <option value="MISSING_DATA">Missing data (MISSING_DATA)</option>
            <option value="STALE_DATA">Stale data (STALE_DATA)</option>
          </select>
        </label>
        <label className={labelClass}>
          Threshold
          <input
            aria-label="Alert threshold"
            className={inputClass}
            type="number"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Window days
          <input
            aria-label="Alert window days"
            className={inputClass}
            type="number"
            value={windowDays}
            onChange={(e) => setWindowDays(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Cooldown hours
          <input
            aria-label="Alert cooldown hours"
            className={inputClass}
            type="number"
            value={cooldownHours}
            onChange={(e) => setCooldownHours(e.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleCreate()}
        className={`${btnClass} self-start`}
      >
        Create alert rule
      </button>

      {lastResult ? (
        <p aria-label="Alert evaluation result" className="text-sm">
          Evaluation: {lastResult.triggered ? "triggered" : "not triggered"}
          {lastResult.deduped ? " (deduplicated)" : ""} — {lastResult.summary}
        </p>
      ) : null}

      {rules.length ? (
        <ul aria-label="Alert rule list" className="flex flex-col gap-1 text-sm">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <span>
                {r.title} — {r.operator} {r.threshold} ({r.status})
                {r.lastTriggeredAt ? ` · last triggered ${r.lastTriggeredAt}` : ""}
              </span>
              <button
                type="button"
                disabled={busy}
                className="underline"
                onClick={() => void handleEvaluate(r)}
              >
                Evaluate
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {events.length ? (
        <ul aria-label="Alert event list" className="flex flex-col gap-1 text-sm">
          {events.map((ev) => (
            <li key={ev.id} className="flex flex-wrap items-center gap-2">
              <span>
                {ev.summary}
                {ev.acknowledgedAt ? ` · acknowledged ${ev.acknowledgedAt}` : ""}
              </span>
              {!ev.acknowledgedAt ? (
                <button
                  type="button"
                  disabled={busy}
                  className="underline"
                  onClick={() => void handleAcknowledge(ev)}
                >
                  Acknowledge
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
