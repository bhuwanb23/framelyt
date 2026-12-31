"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { NotificationInboxItem } from "@onesource/shared";
import {
  getUnreadNotificationCount,
  listNotificationInbox,
  markNotificationRead,
} from "@/lib/api/collaboration";

// Stage 3.15.15: in-app notification inbox (panel slot). Items arrive
// already preference-filtered/deferred server-side; clicking marks read
// and follows the deep link when one is present.

export function NotificationInbox({ workspaceId }: { workspaceId: string }): JSX.Element {
  const [items, setItems] = useState<NotificationInboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!workspaceId) return;
    listNotificationInbox({ workspaceId })
      .then(setItems)
      .catch(() => setError("Failed to load notifications"));
    getUnreadNotificationCount(workspaceId)
      .then((r) => setUnread(r.count))
      .catch(() => undefined);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function open(item: NotificationInboxItem): Promise<void> {
    try {
      await markNotificationRead(item.id);
    } catch {
      // Mark-read is best-effort navigation sugar.
    }
    load();
    if (item.deepLink) {
      window.location.assign(item.deepLink);
    }
  }

  return (
    <div data-testid="notification-inbox" className="flex flex-col gap-1">
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        <span data-testid="notification-unread-count">{unread}</span> unread
      </p>
      {error ? (
        <p className="text-xs text-error" data-testid="notification-error">
          {error}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No notifications yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                data-testid="notification-item"
                data-notification-id={item.id}
                data-kind={item.kind}
                className="w-full rounded-lg border border-outline-variant px-2 py-1 text-left text-xs"
                style={{
                  borderColor: "var(--outline-variant)",
                  fontWeight: item.readAt ? 400 : 600,
                }}
                onClick={() => void open(item)}
              >
                {item.title}
                {item.body ? <span className="block font-normal">{item.body}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
