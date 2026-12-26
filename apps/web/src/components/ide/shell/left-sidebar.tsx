"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { ProjectExplorer } from "@/components/ide/explorer";
import { TeamPanel } from "@/components/ide/collaboration/team-panel";
import { CollaborationPanel } from "@/components/ide/collaboration/collaboration-panel";
import { cn } from "@/lib/utils";

const SECTIONS = [
  "Overview",
  "Research",
  "Ideation",
  "Canvas",
  "Documents",
  "Strategy",
  "Requirements",
  "Roadmaps",
  "Tasks",
  "Decisions",
  "Presentations",
  "Analytics",
  "Graph",
] as const;

/**
 * 3.1.2 + 3.1.3: left sidebar frame.
 * Feature navigation opens center tabs for real. The explorer below shows
 * real artifacts and entities (see components/ide/explorer).
 */
export function LeftSidebar(): JSX.Element {
  const ide = useIde();
  const activeId = ide.session.activeTabId;

  return (
    <aside aria-label="Project sidebar" className="flex h-full flex-col gap-4 overflow-y-auto p-3">
      <div>
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          FEATURES
        </p>
        <nav aria-label="Feature navigation" className="mt-1 flex flex-wrap gap-1 sm:block">
          {SECTIONS.map((section) => {
            const tabId = `section:${section}`;
            return (
              <button
                key={section}
                type="button"
                onClick={() => {
                  ide.openTab({
                    kind: "section",
                    id: tabId,
                    title: section,
                    projectId: ide.projectId,
                  });
                  // 3.6.5: Canvas nav also reveals the Explorer canvas section.
                  if (section === "Canvas") {
                    window.dispatchEvent(new CustomEvent("framelyt:reveal-canvas-section"));
                  }
                }}
                aria-current={activeId === tabId ? "page" : undefined}
                className={cn(
                  "rounded px-2 py-1 text-left text-sm sm:block sm:w-full",
                  activeId === tabId
                    ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                    : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                )}
              >
                {section}
              </button>
            );
          })}
        </nav>
      </div>

      <ProjectExplorer />

      <TeamPanel />

      <CollaborationPanel />

      <button
        type="button"
        onClick={ide.toggleSidebar}
        className="mt-auto rounded border px-2 py-1 text-sm"
      >
        Hide sidebar
      </button>
    </aside>
  );
}
