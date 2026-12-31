"use client";

import { useEffect, useState, type JSX } from "react";
import type { ActivityEntry } from "@onesource/shared";
import { listActivity } from "@/lib/api/collaboration";

// Stage 3.15.16: artifact-scoped activity projection (panel slot).
// Entries mirror committed AuditEvents; actor names resolve server-side.

export function ActivityPanel({
  workspaceId,
  targetId: artifactId,
}: {
  workspaceId: string;
  targetId: string | null;
}): JSX.Element {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);

  useEffect(() => {
    if (!workspaceId || !artifactId) {
      setEntries([]);
      return;
    }
    let cancelled = false;
    listActivity(workspaceId, { entityId: artifactId, limit: 20 })
      .then((rows) => {
        if (!cancelled) setEntries(rows);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, artifactId]);

  if (!artifactId) {
    return (
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Open an artifact to see its activity.
      </p>
    );
  }
  if (entries.length === 0) {
    return (
      <p
        data-testid="activity-empty"
        className="text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        No activity recorded yet.
      </p>
    );
  }
  return (
    <ul data-testid="activity-list" className="flex flex-col gap-1 text-xs">
      {entries.map((entry) => (
        <li key={entry.id} data-testid="activity-item" data-action={entry.action}>
          <span className="font-medium">{entry.actorName ?? "Someone"}</span> {entry.label}
          <span style={{ color: "var(--on-surface-variant)" }}>
            {" "}
            · {new Date(entry.createdAt).toLocaleString()}
          </span>
        </li>
      ))}
    </ul>
  );
}
