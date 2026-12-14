"use client";

import type { JSX, ReactNode } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { TopBar } from "./top-bar";
import { LeftSidebar } from "./left-sidebar";
import { EditorArea } from "../editor/editor-area";
import { AssistantPanel } from "../assistant/assistant-panel";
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
    </div>
  );
}
