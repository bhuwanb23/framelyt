"use client";

import type { JSX } from "react";
import {
  BarChart3,
  Compass,
  FileText,
  FlaskConical,
  KanbanSquare,
  Lightbulb,
  Map,
  Network,
  PenTool,
  Presentation,
  Scale,
  Target,
  ListChecks,
  type LucideIcon,
} from "lucide-react";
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

/** Command-centre prototype: one lucide icon per feature section. */
const SECTION_ICONS: Record<(typeof SECTIONS)[number], LucideIcon> = {
  Overview: Compass,
  Research: FlaskConical,
  Ideation: Lightbulb,
  Canvas: PenTool,
  Documents: FileText,
  Strategy: Target,
  Requirements: ListChecks,
  Roadmaps: Map,
  Tasks: KanbanSquare,
  Decisions: Scale,
  Presentations: Presentation,
  Analytics: BarChart3,
  Graph: Network,
};

/**
 * 3.1.2 + 3.1.3: left sidebar frame.
 * Feature navigation opens center tabs for real. The explorer below shows
 * real artifacts and entities (see components/ide/explorer).
 */
export function LeftSidebar(): JSX.Element {
  const ide = useIde();
  const activeId = ide.session.activeTabId;

  return (
    <aside
      aria-label="Project sidebar"
      className="flex h-full flex-col gap-4 overflow-y-auto bg-surface-container-lowest p-3"
    >
      <div>
        <p className="px-2 text-label-sm font-semibold tracking-wide text-on-surface-variant">
          FEATURES
        </p>
        <nav aria-label="Feature navigation" className="mt-1.5 flex flex-wrap gap-1 sm:block">
          {SECTIONS.map((section) => {
            const tabId = `section:${section}`;
            const Icon = SECTION_ICONS[section];
            const isActive = activeId === tabId;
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
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-label-md sm:w-full",
                  isActive
                    ? "bg-secondary-container font-medium text-on-secondary-container"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
                )}
              >
                <Icon size={16} aria-hidden="true" className="shrink-0" />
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
