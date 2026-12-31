"use client";

import { useEffect, useState, type JSX } from "react";
import { listComments, listPendingReviews, type CollabTarget } from "@/lib/api/collaboration";

// Stage 3.15.21: Team Context Panel — who owns the open artifact's
// discussion, what reviews are pending on it, and who's around.

export function TeamContextPanel({
  workspaceId,
  target,
}: {
  workspaceId: string;
  target: CollabTarget | null;
}): JSX.Element {
  const artifactId = target?.targetId ?? null;
  const [pending, setPending] = useState(0);
  const [openThreads, setOpenThreads] = useState(0);

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    listPendingReviews(workspaceId)
      .then((rows) => {
        if (!cancelled) setPending(rows.length);
      })
      .catch(() => undefined);
    if (artifactId) {
      listComments(workspaceId, target?.targetType ?? "ARTIFACT", artifactId)
        .then((rows) => {
          if (!cancelled) {
            setOpenThreads(rows.filter((c) => !c.parentId && !c.resolvedAt && !c.deletedAt).length);
          }
        })
        .catch(() => undefined);
    } else {
      setOpenThreads(0);
    }
    return () => {
      cancelled = true;
    };
  }, [workspaceId, artifactId]);

  if (!artifactId) {
    return (
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Open an artifact for team context.
      </p>
    );
  }
  return (
    <div data-testid="team-context-panel" className="flex flex-col gap-1 text-xs">
      <p>
        Open discussion threads: <span data-testid="team-context-open-threads">{openThreads}</span>
      </p>
      <p>
        Reviews waiting on you (workspace):{" "}
        <span data-testid="team-context-pending-reviews">{pending}</span>
      </p>
      <p style={{ color: "var(--on-surface-variant)" }}>
        Shortcuts: Alt+C comments · Alt+R reviews
      </p>
    </div>
  );
}
