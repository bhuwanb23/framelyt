"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { PresentationActivityEntry } from "@onesource/shared";
import { getPresentationActivity } from "@/lib/api/presentations";

/**
 * Stage 3.13.22: Agent Workspace operations feed. Reads the
 * deck audit trail (3.13.19 activity endpoint) and marks
 * AI-origin operations. AI ops in this studio run synchronously
 * (request/response), so there is nothing in flight to cancel —
 * the feed is a transparency surface over completed ops.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "2px 8px",
  fontSize: 11,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const AI_MARKERS = [
  "generat",
  "outline",
  "notes",
  "quality",
  "refresh",
  "export",
  "convert",
  "ai",
  "edited",
  "living",
];

export function isAiOperation(action: string): boolean {
  const lower = action.toLowerCase();
  return AI_MARKERS.some((marker) => lower.includes(marker));
}

interface OpsFeedPanelProps {
  deckId: string;
}

export function OpsFeedPanel({ deckId }: OpsFeedPanelProps): JSX.Element {
  const [entries, setEntries] = useState<PresentationActivityEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setEntries(await getPresentationActivity(deckId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [deckId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <section aria-label="Agent operations" className="flex flex-col gap-2 border-t pt-2">
      <div className="flex items-center justify-between">
        <h3
          className="text-xs font-semibold tracking-wide"
          style={{ color: "var(--on-surface-variant)" }}
        >
          AGENT OPERATIONS
        </h3>
        <button
          type="button"
          style={btnStyle}
          aria-label="Refresh operations"
          onClick={() => void reload()}
        >
          Refresh
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No operations recorded yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-xs">
          {entries.slice(0, 30).map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{entry.action}</span>
              {isAiOperation(entry.action) ? (
                <span
                  className="rounded px-1"
                  style={{ background: "var(--panel)", color: "var(--on-surface-variant)" }}
                >
                  AI
                </span>
              ) : null}
              <span style={{ color: "var(--on-surface-variant)" }}>
                {entry.createdAt.slice(0, 19).replace("T", " ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="text-xs" role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
