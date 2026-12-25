"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { usePresence } from "@/lib/realtime/use-presence";
import { CollaborationComments } from "./collaboration-comments";
import { ReviewPanel } from "./review-panel";
import { NotificationInbox } from "./notification-inbox";
import { ActivityPanel } from "./activity-panel";
import { AssistantPanel } from "./assistant-panel";
import { SharePanel } from "./share-panel";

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
  const artifactId = activeArtifactId(ide.session.activeTabId ?? "");
  const peers = usePresence(artifactId);
  // Discussion targets artifacts (documents/canvases) by artifact id;
  // entity/section tabs have no artifact room to attach to (yet).
  const commentsArtifactId = (ide.session.activeTabId ?? "").startsWith("artifact:")
    ? artifactId
    : null;

  return (
    <section
      data-testid="collaboration-panel"
      aria-label="Artifact collaboration"
      className="flex flex-col gap-2"
    >
      <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
        COLLABORATION
      </p>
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
        <ReviewPanel artifactId={commentsArtifactId} />
      </div>
      <div data-testid="collab-comments-slot" className="text-sm">
        <p className="font-medium">Discussion</p>
        <CollaborationComments artifactId={commentsArtifactId} />
      </div>
      <div data-testid="collab-share-slot" className="text-sm">
        <p className="font-medium">Share</p>
        <SharePanel workspaceId={ide.workspaceId} artifactId={commentsArtifactId} />
      </div>
      <div data-testid="collab-assistant-slot" className="text-sm">
        <p className="font-medium">Team assistant</p>
        <AssistantPanel workspaceId={ide.workspaceId} />
      </div>
      <div data-testid="collab-notifications-slot" className="text-sm">
        <p className="font-medium">Notifications</p>
        <NotificationInbox workspaceId={ide.workspaceId} />
      </div>
      <div data-testid="collab-activity-slot" className="text-sm">
        <p className="font-medium">Recent activity</p>
        <ActivityPanel workspaceId={ide.workspaceId} artifactId={commentsArtifactId} />
      </div>
    </section>
  );
}
