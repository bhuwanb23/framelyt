"use client";

import { useEffect, useState, type JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { usePresence } from "@/lib/realtime/use-presence";
import { CollaborationComments } from "./collaboration-comments";
import { ReviewPanel } from "./review-panel";
import { NotificationInbox } from "./notification-inbox";
import { ActivityPanel } from "./activity-panel";
import { AssistantPanel } from "./assistant-panel";
import { SharePanel } from "./share-panel";
import { DashboardPanel } from "./dashboard-panel";
import { resolveCollaborationTarget, type CollabTarget } from "@/lib/api/collaboration";
import { PreferencesPanel } from "./preferences-panel";
import { ReviewInboxPanel } from "./review-inbox-panel";
import { TeamContextPanel } from "./team-context-panel";

/**
 * Stage 3.15.5 shell, 3.15.7 presence wired, 3.15.11 discussion wired.
 * The activity slot fills in with later waves.
 * Presence resolves the active artifact tab (artifact tabs carry the
 * artifact id, optionally prefixed); section tabs have no artifact room.
 */
function activeArtifactId(activeTabId: string): string | null {
  if (!activeTabId || activeTabId.startsWith("section:")) return null;
  return activeTabId.replace(/^artifact:/, "");
}

export function CollaborationPanel(): JSX.Element {
  const ide = useIde();
  // Stage 3.15.21: focus mode hides secondary slots; Alt+C / Alt+R
  // jump focus to the comment / review composers.
  const [focusMode, setFocusMode] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      const selector =
        key === "c"
          ? '[data-testid="collab-comment-input"]'
          : key === "r"
            ? '[data-testid="review-title-input"]'
            : null;
      if (!selector) return;
      e.preventDefault();
      document.querySelector<HTMLElement>(selector)?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const artifactId = activeArtifactId(ide.session.activeTabId ?? "");
  const peers = usePresence(artifactId);
  // Stage 3.15.22: cross-studio target — artifacts fast-path;
  // entity tabs resolve their comment targetType via the API.
  const activeTabId = ide.session.activeTabId ?? "";
  const artifactTarget: CollabTarget | null =
    artifactId && activeTabId.startsWith("artifact:")
      ? { targetType: "ARTIFACT", targetId: artifactId, room: `artifact:${artifactId}` }
      : null;
  const [entityTarget, setEntityTarget] = useState<CollabTarget | null>(null);
  useEffect(() => {
    if (!activeTabId.startsWith("entity:") || !ide.workspaceId) {
      setEntityTarget(null);
      return;
    }
    const entityId = activeTabId.slice("entity:".length);
    let cancelled = false;
    resolveCollaborationTarget(ide.workspaceId, entityId)
      .then((r) => {
        if (!cancelled) {
          setEntityTarget({
            targetType: r.targetType,
            targetId: r.targetId,
            room: `workspace:${ide.workspaceId}`,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setEntityTarget(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTabId, ide.workspaceId]);
  const collabTarget: CollabTarget | null = artifactTarget ?? entityTarget;

  return (
    <section
      data-testid="collaboration-panel"
      aria-label="Artifact collaboration"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          COLLABORATION
        </p>
        <button
          type="button"
          data-testid="collab-focus-toggle"
          aria-pressed={focusMode}
          className="rounded border px-2 py-0.5 text-xs"
          onClick={() => setFocusMode((v) => !v)}
        >
          {focusMode ? "Exit focus" : "Focus mode"}
        </button>
      </div>
      <div data-testid="collab-presence-slot" className="text-sm">
        <p className="font-medium">Active collaborators</p>
        {artifactId ? (
          peers.length > 0 ? (
            <ul data-testid="presence-peers" className="flex flex-col gap-1">
              {peers.map((peer) => (
                <li
                  key={peer.userId}
                  data-testid="presence-peer"
                  data-user-id={peer.userId}
                  className="text-xs"
                >
                  {peer.name ?? peer.userId.slice(0, 8)}
                  {peer.editing ? " · editing" : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Only you here right now.
            </p>
          )
        ) : (
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Open an artifact to see who is working on it.
          </p>
        )}
      </div>
      <div data-testid="collab-reviews-slot" className="text-sm">
        <p className="font-medium">Reviews</p>
        <ReviewPanel target={collabTarget} />
      </div>
      <div data-testid="collab-comments-slot" className="text-sm">
        <p className="font-medium">Discussion</p>
        <CollaborationComments target={collabTarget} />
      </div>
      <div
        data-testid="collab-dashboard-slot"
        className="text-sm"
        style={focusMode ? { display: "none" } : undefined}
      >
        <p className="font-medium">Team dashboard</p>
        <DashboardPanel workspaceId={ide.workspaceId} />
      </div>
      <div
        data-testid="collab-share-slot"
        className="text-sm"
        style={focusMode ? { display: "none" } : undefined}
      >
        <p className="font-medium">Share</p>
        <SharePanel workspaceId={ide.workspaceId} target={collabTarget} />
      </div>
      <div
        data-testid="collab-assistant-slot"
        className="text-sm"
        style={focusMode ? { display: "none" } : undefined}
      >
        <p className="font-medium">Team assistant</p>
        <AssistantPanel workspaceId={ide.workspaceId} />
      </div>
      <div data-testid="collab-notifications-slot" className="text-sm">
        <p className="font-medium">Notifications</p>
        <NotificationInbox workspaceId={ide.workspaceId} />
      </div>
      <div
        data-testid="collab-activity-slot"
        className="text-sm"
        style={focusMode ? { display: "none" } : undefined}
      >
        <p className="font-medium">Recent activity</p>
        <ActivityPanel workspaceId={ide.workspaceId} targetId={collabTarget?.targetId ?? null} />
      </div>
      <div
        data-testid="collab-review-inbox-slot"
        className="text-sm"
        style={focusMode ? { display: "none" } : undefined}
      >
        <p className="font-medium">Review inbox</p>
        <ReviewInboxPanel workspaceId={ide.workspaceId} />
      </div>
      <div data-testid="collab-team-context-slot" className="text-sm">
        <p className="font-medium">Team context</p>
        <TeamContextPanel workspaceId={ide.workspaceId} target={collabTarget} />
      </div>
      <div
        data-testid="collab-preferences-slot"
        className="text-sm"
        style={focusMode ? { display: "none" } : undefined}
      >
        <p className="font-medium">Collaboration preferences</p>
        <PreferencesPanel />
      </div>
    </section>
  );
}
