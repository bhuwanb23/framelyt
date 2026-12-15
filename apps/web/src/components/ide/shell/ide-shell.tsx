"use client";

import { useEffect, useState, type JSX, type ReactNode } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { TopBar } from "./top-bar";
import { LeftSidebar } from "./left-sidebar";
import { EditorArea } from "../editor/editor-area";
import { AssistantPanel } from "../assistant/assistant-panel";
import { CommandPalette } from "../commands/command-palette";
import { BottomPanel } from "../activity/bottom-panel";
import { StatusBar } from "../status/status-bar";
import { ShellErrorBoundary } from "./error-boundary";

/**
 * 3.1.2: full application shell frame.
 * Top bar, left sidebar, center editor, right AI panel, bottom panel, status bar.
 * Desktop-first. Small screens collapse the sidebar and hide the right panel
 * behind toggles. Panels keep their own scroll; the page never scrolls.
 */
export function IdeShell({ children }: { children: ReactNode }): JSX.Element {
  const ide = useIde();
  const sidebarOpen = ide.session.sidebarOpen;
  const aiOpen = ide.session.aiPanelOpen;
  const [paletteOpen, setPaletteOpen] = useState(false);

  // 3.1.6: Ctrl/Cmd+K toggles the command palette. It works in fields too.
  // Escape closes it even when focus sits in the editor, not the palette input.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (event.key === "Escape" && paletteOpen) {
        setPaletteOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [paletteOpen]);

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
      <ShellErrorBoundary label="top bar">
        <TopBar />
      </ShellErrorBoundary>

      <div className="flex min-h-0 flex-1">
        {sidebarOpen ? (
          <div
            className="w-56 shrink-0 overflow-y-auto border-r max-md:hidden"
            style={{ borderColor: "var(--border)" }}
          >
            <ShellErrorBoundary label="sidebar">
              <LeftSidebar />
            </ShellErrorBoundary>
          </div>
        ) : (
          <button
            type="button"
            onClick={ide.toggleSidebar}
            className="shrink-0 rounded border px-2 py-1 text-sm self-start m-2"
          >
            Show sidebar
          </button>
        )}

        <EditorArea>{children}</EditorArea>

        {aiOpen ? (
          <div className="hidden w-80 shrink-0 lg:block">
            <ShellErrorBoundary label="AI panel">
              <AssistantPanel />
            </ShellErrorBoundary>
          </div>
        ) : null}
      </div>

      {ide.session.bottomOpen ? (
        <ShellErrorBoundary label="bottom panel">
          <BottomPanel />
        </ShellErrorBoundary>
      ) : null}

      <ShellErrorBoundary label="status bar">
        <StatusBar />
      </ShellErrorBoundary>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
