"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { WorkspaceSearchHitDto } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { TopBar } from "./top-bar";
import { LeftSidebar } from "./left-sidebar";
import { EditorArea } from "../editor/editor-area";
import { AssistantPanel } from "../assistant/assistant-panel";
import { CommandPalette } from "../commands/command-palette";
import { GlobalSearchDialog } from "../search/global-search";
import { BottomPanel } from "../activity/bottom-panel";
import { StatusBar } from "../status/status-bar";
import { ShellErrorBoundary } from "./error-boundary";
import { PanelResizeHandle } from "./panel-resize-handle";
import { LAYOUT_DEFAULTS, LAYOUT_LIMITS } from "@/features/ide/types/ide";

/**
 * 3.1.2: full application shell frame.
 * Top bar, left sidebar, center editor, right AI panel, bottom panel, status bar.
 * Desktop-first. Small screens collapse the sidebar and hide the right panel
 * behind toggles. Panels keep their own scroll; the page never scrolls.
 */
export type PendingSearchOpen = {
  kind: "artifact" | "entity";
  id: string;
  title: string;
  projectId: string;
};

export function IdeShell({ children }: { children: ReactNode }): JSX.Element {
  const ide = useIde();
  const router = useRouter();
  const sidebarOpen = ide.session.sidebarOpen && !ide.session.fullscreenOpen;
  const aiOpen = ide.session.aiPanelOpen && !ide.session.fullscreenOpen;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // 3.1.7: a hit in another project navigates there. The target tab waits in
  // session storage and opens when that project IDE loads (ide-context).
  useEffect(() => {
    if (!ide.projectId) return;
    try {
      const raw = window.sessionStorage.getItem("framelyt-pending-search-open");
      if (!raw) return;
      const pending = JSON.parse(raw) as PendingSearchOpen;
      if (pending.projectId !== ide.projectId) return;
      window.sessionStorage.removeItem("framelyt-pending-search-open");
      ide.openTab({
        kind: pending.kind,
        id: `${pending.kind}:${pending.id}`,
        title: pending.title,
        projectId: pending.projectId,
      });
    } catch {
      // Stale or broken saved state: ignore it and open normally.
    }
    // Run once on mount / project change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ide.projectId]);

  const openSearchHit = (hit: WorkspaceSearchHitDto): void => {
    if (hit.kind === "project" && hit.projectId) {
      router.push(`/workspace/${ide.workspaceId}/projects/${hit.projectId}`);
      return;
    }
    if (hit.kind === "knowledge" && hit.sourceKind === "TEXT") return;
    if (!hit.projectId) return;
    const targetKind =
      hit.kind === "entity" || (hit.kind === "knowledge" && hit.sourceKind === "ENTITY")
        ? "entity"
        : "artifact";
    const targetId = targetKind === "entity" ? (hit.sourceId ?? hit.id) : hit.id;
    if (hit.projectId === ide.projectId) {
      ide.openTab({
        kind: targetKind,
        id: `${targetKind}:${targetId}`,
        title: hit.title,
        projectId: hit.projectId,
      });
      return;
    }
    try {
      window.sessionStorage.setItem(
        "framelyt-pending-search-open",
        JSON.stringify({
          kind: targetKind,
          id: targetId,
          title: hit.title,
          projectId: hit.projectId,
        } satisfies PendingSearchOpen),
      );
    } catch {
      // Storage can be unavailable; navigation still lands on the project.
    }
    router.push(`/workspace/${ide.workspaceId}/projects/${hit.projectId}`);
  };

  // 3.1.6: Ctrl/Cmd+K toggles the command palette. It works in fields too.
  // 3.1.7: Ctrl+Shift+F toggles global search.
  // Escape closes either dialog even when focus sits in the editor.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setSearchOpen((open) => !open);
        setPaletteOpen(false);
      } else if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        setSearchOpen(false);
      } else if (event.key === "Escape" && (paletteOpen || searchOpen)) {
        setPaletteOpen(false);
        setSearchOpen(false);
      } else if (event.key === "Escape" && ide.session.fullscreenOpen && !ide.closeConfirmTabId) {
        // 3.1.9: Esc exits fullscreen editor mode.
        ide.toggleFullscreen();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [paletteOpen, searchOpen, ide]);

  // 3.1.4: keyboard shortcuts for tabs and panels.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key.toLowerCase() === "s") {
        const active = ide.tabs.find((tab) => tab.id === ide.session.activeTabId);
        if (active && active.kind === "artifact") {
          event.preventDefault();
          ide.requestSave(active.id);
        }
        return;
      }
      if (event.key === "Escape" && ide.closeConfirmTabId) {
        ide.setCloseConfirmTabId(null);
        return;
      }
      if (!mod || inField) return;

      const key = event.key.toLowerCase();
      if (key === "w") {
        event.preventDefault();
        if (ide.session.activeTabId) ide.closeTab(ide.session.activeTabId);
        return;
      }
      if (key === "tab") {
        event.preventDefault();
        const idx = ide.tabs.findIndex((tab) => tab.id === ide.session.activeTabId);
        if (idx < 0) return;
        const next = event.shiftKey
          ? (idx - 1 + ide.tabs.length) % ide.tabs.length
          : (idx + 1) % ide.tabs.length;
        const tab = ide.tabs[next];
        if (tab) ide.setActiveTabId(tab.id);
        return;
      }
      if (key === "b") {
        event.preventDefault();
        ide.toggleSidebar();
        return;
      }
      if (key === "j") {
        event.preventDefault();
        ide.toggleBottom();
        return;
      }
      // Alt+number jumps to a tab. Browser reserves Ctrl+number in some cases.
      if (event.altKey && /^[1-9]$/.test(event.key)) {
        const n = Number(event.key) - 1;
        const tab = ide.tabs[n];
        if (tab) {
          event.preventDefault();
          ide.setActiveTabId(tab.id);
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ide]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden" aria-label="IDE shell">
      {/* 3.1.11: first Tab stop for keyboard users. Jumps to the editor. */}
      <a href="#ide-editor-region" className="skip-link">
        Skip to editor
      </a>
      <ShellErrorBoundary label="top bar">
        <TopBar />
      </ShellErrorBoundary>

      <div className="min-h-0 flex flex-1 bg-surface-container-low">
        {sidebarOpen ? (
          <>
            <div
              className="shrink-0 overflow-y-auto border-r max-md:hidden"
              style={{ width: ide.session.sidebarWidth, borderColor: "var(--border)" }}
            >
              <ShellErrorBoundary label="sidebar">
                <LeftSidebar />
              </ShellErrorBoundary>
            </div>
            <PanelResizeHandle
              label="Resize sidebar"
              orientation="vertical"
              direction={1}
              className="max-md:hidden"
              min={LAYOUT_LIMITS.sidebarWidth.min}
              max={LAYOUT_LIMITS.sidebarWidth.max}
              value={ide.session.sidebarWidth}
              onResize={(px) => ide.setSidebarWidth(px)}
              onReset={() => ide.setSidebarWidth(LAYOUT_DEFAULTS.sidebarWidth)}
            />
          </>
        ) : !ide.session.fullscreenOpen ? (
          <button
            type="button"
            onClick={ide.toggleSidebar}
            className="shrink-0 rounded border px-2 py-1 text-sm self-start m-2 max-md:hidden"
          >
            Show sidebar
          </button>
        ) : null}

        <EditorArea>{children}</EditorArea>

        {aiOpen ? (
          <>
            <PanelResizeHandle
              label="Resize AI panel"
              orientation="vertical"
              direction={-1}
              className="hidden lg:block"
              min={LAYOUT_LIMITS.aiPanelWidth.min}
              max={LAYOUT_LIMITS.aiPanelWidth.max}
              value={ide.session.aiPanelWidth}
              onResize={(px) => ide.setAiPanelWidth(px)}
              onReset={() => ide.setAiPanelWidth(LAYOUT_DEFAULTS.aiPanelWidth)}
            />
            <div className="hidden shrink-0 lg:block" style={{ width: ide.session.aiPanelWidth }}>
              <ShellErrorBoundary label="AI panel">
                <AssistantPanel />
              </ShellErrorBoundary>
            </div>
          </>
        ) : null}
      </div>

      {ide.session.bottomOpen && !ide.session.fullscreenOpen ? (
        <>
          <PanelResizeHandle
            label="Resize bottom panel"
            orientation="horizontal"
            direction={-1}
            min={LAYOUT_LIMITS.bottomHeight.min}
            max={LAYOUT_LIMITS.bottomHeight.max}
            value={ide.session.bottomHeight}
            onResize={(px) => ide.setBottomHeight(px)}
            onReset={() => ide.setBottomHeight(LAYOUT_DEFAULTS.bottomHeight)}
          />
          <ShellErrorBoundary label="bottom panel">
            <BottomPanel />
          </ShellErrorBoundary>
        </>
      ) : null}

      <ShellErrorBoundary label="status bar">
        <StatusBar />
      </ShellErrorBoundary>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      <GlobalSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenHit={openSearchHit}
      />
    </div>
  );
}
