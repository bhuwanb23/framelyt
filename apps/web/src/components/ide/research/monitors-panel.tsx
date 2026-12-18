"use client";

import { useEffect, useState, type JSX } from "react";
import type { ResearchMonitorDto } from "@onesource/shared";
import {
  checkResearchMonitor,
  createResearchMonitor,
  deleteResearchMonitor,
  listResearchMonitors,
  updateResearchMonitor,
} from "@/lib/api/research-extensions";
import { formatTime } from "@/components/ide/research/research-format";

/**
 * 3.5.20: continuous monitoring panel (3.5.19 backend).
 * Monitors re-acquire watched sources on a schedule (budget-capped) and
 * surface changes as reviewable findings — never touching approved content.
 */
export function MonitorsPanel({
  sessionId,
  sourceIds,
}: {
  sessionId: string;
  sourceIds: string[];
}): JSX.Element {
  const [monitors, setMonitors] = useState<ResearchMonitorDto[]>([]);
  const [topic, setTopic] = useState("");
  const [frequency, setFrequency] = useState(1440);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload(): Promise<void> {
    try {
      setMonitors(await listResearchMonitors(sessionId));
    } catch {
      setMonitors([]);
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function run(action: () => Promise<void>, done: string): Promise<void> {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      await reload();
    } catch {
      setNotice("That monitor action failed; the monitor list was refreshed.");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function create(): Promise<void> {
    const trimmed = topic.trim();
    if (!trimmed) {
      setNotice("Give the monitor a topic first.");
      return;
    }
    await run(async () => {
      await createResearchMonitor(sessionId, {
        topic: trimmed,
        sourceIds: sourceIds.slice(0, 10),
        frequencyMinutes: frequency,
        enabled: true,
      });
      setTopic("");
    }, "Monitor created. It will check on schedule within its budget.");
  }

  return (
    <div className="mt-4" aria-label="Continuous monitors">
      <h4 className="text-sm font-semibold">Monitors ({monitors.length})</h4>
      <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
        Scheduled freshness checks over this session&apos;s sources. Detected changes arrive as
        reviewable findings; budgets cap every check.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
        <label htmlFor="monitor-topic">Topic</label>
        <input
          id="monitor-topic"
          className="rounded border bg-transparent px-1 py-0.5"
          style={{ borderColor: "var(--border)" }}
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          placeholder="e.g. competitor pricing page"
        />
        <label htmlFor="monitor-frequency">Every</label>
        <select
          id="monitor-frequency"
          className="rounded border bg-transparent px-1 py-0.5"
          style={{ borderColor: "var(--border)" }}
          value={frequency}
          onChange={(event) => setFrequency(Number(event.target.value))}
        >
          <option value={60}>hour</option>
          <option value={360}>6 hours</option>
          <option value={1440}>day</option>
          <option value={10080}>week</option>
        </select>
        <button
          type="button"
          disabled={busy}
          className="rounded bg-neutral-900 px-2 py-1 font-medium text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
          onClick={() => void create()}
        >
          Add monitor
        </button>
      </div>
      {notice ? (
        <p className="mt-1 text-xs" role="status" style={{ color: "var(--muted)" }}>
          {notice}
        </p>
      ) : null}
      {monitors.length === 0 ? (
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          No monitors yet. Monitors watch the session&apos;s current sources
          {sourceIds.length === 0 ? " — add sources first" : ""}.
        </p>
      ) : (
        <ul className="mt-2 space-y-1 text-xs">
          {monitors.map((monitor) => (
            <li
              key={monitor.id}
              className="rounded border p-2"
              style={{ borderColor: "var(--border)" }}
            >
              <p className="font-medium">
                {monitor.topic} — {monitor.enabled ? "enabled" : "paused"} · every{" "}
                {monitor.frequencyMinutes} min
              </p>
              <p style={{ color: "var(--muted)" }}>
                Last check: {monitor.lastCheckedAt ? formatTime(monitor.lastCheckedAt) : "never"} ·{" "}
                {monitor.lastStatus.replace(/_/g, " ")}
                {monitor.lastError ? ` · ${monitor.lastError}` : ""}
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                <button
                  type="button"
                  disabled={busy}
                  className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                  style={{ borderColor: "var(--border)" }}
                  onClick={() =>
                    void run(async () => {
                      const result = await checkResearchMonitor(sessionId, monitor.id);
                      setNotice(
                        result.status === "CHANGED"
                          ? "Change detected — a reviewable finding was created for you to approve or reject."
                          : `Check complete: ${result.status.replace(/_/g, " ").toLowerCase()} (${result.checkedSources} source(s)).`,
                      );
                    }, "Check complete.")
                  }
                >
                  Check now
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                  style={{ borderColor: "var(--border)" }}
                  onClick={() =>
                    void run(
                      () =>
                        updateResearchMonitor(sessionId, monitor.id, {
                          enabled: !monitor.enabled,
                        }).then(() => undefined),
                      monitor.enabled ? "Monitor paused." : "Monitor resumed.",
                    )
                  }
                >
                  {monitor.enabled ? "Pause" : "Resume"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded border px-1.5 py-0.5 disabled:opacity-50"
                  style={{ borderColor: "var(--border)" }}
                  onClick={() =>
                    void run(() => deleteResearchMonitor(sessionId, monitor.id), "Monitor deleted.")
                  }
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
