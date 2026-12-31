"use client";

import { useEffect, useState, type JSX } from "react";
import type { ReviewRequestDto } from "@onesource/shared";
import { listPendingReviews } from "@/lib/api/collaboration";

// Stage 3.15.21: unified Review Inbox — every review awaiting the
// current user across the workspace, in due-date order.

export function ReviewInboxPanel({ workspaceId }: { workspaceId: string }): JSX.Element {
  const [items, setItems] = useState<ReviewRequestDto[]>([]);

  useEffect(() => {
    if (!workspaceId) {
      setItems([]);
      return;
    }
    let cancelled = false;
    listPendingReviews(workspaceId)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  if (!workspaceId) {
    return (
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Open a workspace to see your review inbox.
      </p>
    );
  }
  if (items.length === 0) {
    return (
      <p
        data-testid="review-inbox-empty"
        className="text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        No reviews waiting on you.
      </p>
    );
  }
  return (
    <ul data-testid="review-inbox-list" className="flex flex-col gap-1 text-xs">
      {items.map((r) => (
        <li key={r.id} data-testid="review-inbox-item" data-review-id={r.id} data-status={r.status}>
          <span className="font-medium">{r.title}</span> · {r.status}
          {r.dueAt ? ` · due ${r.dueAt.slice(0, 10)}` : ""}
          {r.stale ? " · target changed" : ""}
        </li>
      ))}
    </ul>
  );
}
