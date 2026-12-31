"use client";

import { useCallback, useEffect, useState } from "react";
import type { ChangeDetectionDto } from "@onesource/shared";
import {
  classifyChangeDetectionAi,
  confirmChangeDetection,
  dismissChangeDetection,
  listChangeDetections,
  scanChangeDetections,
} from "../../../lib/api/decisions";

/**
 * Stage 3.11.13: change-detection review queue. Deterministic scan
 * over recorded decision revisions; reviewers confirm (with optional
 * override) or dismiss; AI classification is a stored suggestion.
 */

const panelStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 8,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 13,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
  alignSelf: "flex-start",
};
const smallBtnStyle: React.CSSProperties = {
  ...btnStyle,
  fontSize: 12,
  padding: "2px 8px",
};

export function DecisionsDetectionPanel({ projectId }: { projectId: string | null }) {
  const [detections, setDetections] = useState<ChangeDetectionDto[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setDetections(await listChangeDetections(projectId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load detections");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const scan = async () => {
    if (!projectId) return;
    try {
      const result = await scanChangeDetections(projectId);
      setMessage(
        `Scan complete: ${result.scannedPairs} revision pair(s) checked, ${result.created} new detection(s).`,
      );
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    }
  };

  const act = async (fn: () => Promise<ChangeDetectionDto>, done: string) => {
    try {
      await fn();
      setMessage(done);
      setError(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    }
  };

  return (
    <section style={panelStyle} aria-label="Change detections">
      <h4 className="text-sm font-semibold" style={{ margin: 0 }}>
        Change detections
      </h4>
      <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
        Deterministic scan of recorded decision revisions — cosmetic edits are filtered out;
        material changes wait here for review.
      </p>
      <button type="button" style={btnStyle} onClick={() => void scan()}>
        Scan for changes
      </button>
      {message ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm" role="alert" style={{ color: "#b91c1c", margin: 0 }}>
          {error}
        </p>
      ) : null}
      {detections.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)", margin: 0 }}>
          No detections yet — run a scan after editing a decision.
        </p>
      ) : (
        <ul className="flex flex-col gap-2" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {detections.map((d) => (
            <li
              key={d.id}
              style={{ border: "1px solid var(--outline-variant)", borderRadius: 6, padding: 8 }}
            >
              <p className="text-sm" style={{ margin: 0 }}>
                <strong>{d.materiality}</strong>
                {d.category ? ` · ${d.category}` : ""} · {d.status} · {d.fieldChanges.length} field
                change(s)
              </p>
              <p
                className="text-sm"
                style={{ color: "var(--on-surface-variant)", margin: "4px 0" }}
              >
                {d.fieldChanges.map((c) => `${c.field} (${c.kind})`).join(", ")}
              </p>
              {d.aiClassification?.note ? (
                <p
                  className="text-sm"
                  style={{ color: "var(--on-surface-variant)", margin: "4px 0" }}
                >
                  AI suggestion: {d.aiClassification.materiality ?? "—"} — {d.aiClassification.note}
                </p>
              ) : null}
              <div className="flex gap-2" style={{ flexWrap: "wrap" }}>
                <button
                  type="button"
                  style={smallBtnStyle}
                  onClick={() =>
                    void act(() => confirmChangeDetection(d.id), "Detection confirmed.")
                  }
                >
                  Confirm
                </button>
                <button
                  type="button"
                  style={smallBtnStyle}
                  onClick={() =>
                    void act(
                      () => dismissChangeDetection(d.id, { reason: "Dismissed from review queue" }),
                      "Detection dismissed.",
                    )
                  }
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  style={smallBtnStyle}
                  onClick={() =>
                    void act(() => classifyChangeDetectionAi(d.id), "AI classification stored.")
                  }
                >
                  AI classify
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
