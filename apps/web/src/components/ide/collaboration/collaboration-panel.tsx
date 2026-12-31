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
import {
  listPendingReviews,
  resolveCollaborationTarget,
  type CollabTarget,
} from "@/lib/api/collaboration";
import { Tabs, TabsList, TabsPanel, type TabItem } from "@/components/ui/tabs";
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
  // Wave 5 (doc 21): the slot stack became the prototype tabbed dock
  // (Comments · Reviews · Activity · Share · Team). Every slot stays
  // mounted; inactive tab panels are hidden so data flows persist.
  // Focus Mode collapses the dock to the Comments panel only.
  const [focusMode, setFocusMode] = useState(false);
  const [activeTab, setActiveTab] = useState("comments");
  const [tabBeforeFocus, setTabBeforeFocus] = useState("comments");
  const [pendingReviews, setPendingReviews] = useState(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      const target =
        key === "c"
          ? { tab: "comments", selector: '[data-testid="collab-comment-input"]' }
          : key === "r"
            ? { tab: "reviews", selector: '[data-testid="review-title-input"]' }
            : null;
      if (!target) return;
      e.preventDefault();
      setFocusMode(false);
      setActiveTab(target.tab);
      // The owning panel un-hides on this render; focus after paint.
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(target.selector)?.focus();
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!ide.workspaceId) return;
    let cancelled = false;
    listPendingReviews(ide.workspaceId)
      .then((rows) => {
        if (!cancelled) setPendingReviews(rows.length);
      })
      .catch(() => {
        if (!cancelled) setPendingReviews(0);
      });
    return () => {
      cancelled = true;
    };
  }, [ide.workspaceId]);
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
  const effectiveTab = focusMode ? "comments" : activeTab;
  const tabItems: TabItem[] = [
    { value: "comments", label: "Comments" },
    {
      value: "reviews",
      label: "Reviews",
      badge:
        pendingReviews > 0 ? (
          <span className="rounded bg-warning-container px-1 font-mono text-mono-sm text-on-warning-container">
            {pendingReviews}
          </span>
        ) : undefined,
    },
    { value: "activity", label: "Activity" },
    { value: "share", label: "Share" },
    { value: "team", label: "Team" },
  ];
  const panelClassName = "flex flex-col gap-3 p-3";

  return (
    <section
      data-testid="collaboration-panel"
      aria-label="Artifact collaboration"
      className="flex flex-col rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm"
    >
      <div className="flex items-center justify-between px-3 pt-3">
        <p className="text-xs font-semibold tracking-wide text-on-surface-variant">COLLABORATION</p>
        <button
          type="button"
          data-testid="collab-focus-toggle"
          aria-pressed={focusMode}
          className="rounded-md border border-outline-variant bg-surface-container-lowest px-2 py-0.5 text-xs text-on-surface shadow-sm hover:bg-surface-container"
          onClick={() => {
            if (!focusMode) {
              setTabBeforeFocus(activeTab);
              setFocusMode(true);
            } else {
              setFocusMode(false);
              setActiveTab(tabBeforeFocus);
            }
          }}
        >
          {focusMode ? "Exit focus" : "Focus mode"}
        </button>
      </div>
      <div data-testid="collab-presence-slot" className="px-3 pt-2 text-sm">
        <p className="font-medium text-on-surface">Active collaborators</p>
        {artifactId ? (
          peers.length > 0 ? (
            <ul data-testid="presence-peers" className="mt-1.5 flex flex-col gap-1">
              {peers.map((peer) => {
                const peerName = peer.name ?? peer.userId.slice(0, 8);
                const initials = peerName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w.charAt(0).toUpperCase())
                  .join("");
                return (
                  <li
                    key={peer.userId}
                    data-testid="presence-peer"
                    data-user-id={peer.userId}
                    title={peer.editing ? `${peerName} · editing` : peerName}
                    className="flex items-center gap-2 text-xs text-on-surface"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary-container font-label text-label-sm text-on-secondary-container"
                    >
                      {initials}
                    </span>
                    {peerName}
                    {peer.editing ? " · editing" : ""}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-on-surface-variant">Only you here right now.</p>
          )
        ) : (
          <p className="mt-1 text-xs text-on-surface-variant">
            Open an artifact to see who is working on it.
          </p>
        )}
      </div>
      <Tabs
        items={tabItems}
        value={effectiveTab}
        onValueChange={setActiveTab}
        idPrefix="collab"
        className="mt-2"
      >
        {focusMode ? null : <TabsList ariaLabel="Collaboration tabs" className="mx-2" />}
        <TabsPanel value="comments" className={panelClassName}>
          <div data-testid="collab-comments-slot" className="text-sm">
            <p className="font-medium text-on-surface">Discussion</p>
            <CollaborationComments target={collabTarget} />
          </div>
        </TabsPanel>
        <TabsPanel value="reviews" className={panelClassName}>
          <div data-testid="collab-reviews-slot" className="text-sm">
            <p className="font-medium text-on-surface">Reviews</p>
            <ReviewPanel target={collabTarget} />
          </div>
          <div data-testid="collab-review-inbox-slot" className="text-sm">
            <p className="font-medium text-on-surface">Review inbox</p>
            <ReviewInboxPanel workspaceId={ide.workspaceId} />
          </div>
        </TabsPanel>
        <TabsPanel value="activity" className={panelClassName}>
          <div data-testid="collab-dashboard-slot" className="text-sm">
            <p className="font-medium text-on-surface">Team dashboard</p>
            <DashboardPanel workspaceId={ide.workspaceId} />
          </div>
          <div data-testid="collab-activity-slot" className="text-sm">
            <p className="font-medium text-on-surface">Recent activity</p>
            <ActivityPanel
              workspaceId={ide.workspaceId}
              targetId={collabTarget?.targetId ?? null}
            />
          </div>
        </TabsPanel>
        <TabsPanel value="share" className={panelClassName}>
          <div data-testid="collab-share-slot" className="text-sm">
            <p className="font-medium text-on-surface">Share</p>
            <SharePanel workspaceId={ide.workspaceId} target={collabTarget} />
          </div>
        </TabsPanel>
        <TabsPanel value="team" className={panelClassName}>
          <div data-testid="collab-team-context-slot" className="text-sm">
            <p className="font-medium text-on-surface">Team context</p>
            <TeamContextPanel workspaceId={ide.workspaceId} target={collabTarget} />
          </div>
          <div data-testid="collab-assistant-slot" className="text-sm">
            <p className="font-medium text-on-surface">Team assistant</p>
            <AssistantPanel workspaceId={ide.workspaceId} />
          </div>
          <div data-testid="collab-notifications-slot" className="text-sm">
            <p className="font-medium text-on-surface">Notifications</p>
            <NotificationInbox workspaceId={ide.workspaceId} />
          </div>
          <div data-testid="collab-preferences-slot" className="text-sm">
            <p className="font-medium text-on-surface">Collaboration preferences</p>
            <PreferencesPanel />
          </div>
        </TabsPanel>
      </Tabs>
    </section>
  );
}
