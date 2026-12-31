"use client";

import { useState, type JSX } from "react";
import type { OutcomeTimelineEventDto } from "@onesource/shared";
import { getOutcomeTimeline } from "@/lib/api/analytics";

/**
 * Stage 3.14.22: Product Outcome Timeline — decisions,
 * milestone/release markers, experiments, outcome reviews,
 * approved learnings, and latest metric observations on one
 * chronological view.
 */

const btnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
}

export function TimelinePanel({ projectId }: Props): JSX.Element {
  const [events, setEvents] = useState<OutcomeTimelineEventDto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleLoad(): Promise<void> {
    setBusy(true);
    setError("");
    try {
      setEvents(await getOutcomeTimeline(projectId));
      setLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Load timeline failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Outcome timeline" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Product Outcome Timeline</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Decisions, releases, experiments, and metric observations together.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleLoad()}
        className={`${btnClass} self-start`}
      >
        Load timeline
      </button>
      {loaded && events.length ? (
        <ul aria-label="Timeline event list" className="flex flex-col gap-1 text-sm">
          {events.map((e) => (
            <li key={`${e.kind}-${e.id}`}>
              <span className="font-medium">{e.kind}</span> {e.at} — {e.title}: {e.detail}
            </li>
          ))}
        </ul>
      ) : null}
      {loaded && !events.length ? <p className="text-sm">No timeline events yet.</p> : null}
    </section>
  );
}
