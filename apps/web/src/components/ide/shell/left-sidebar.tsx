"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { useArtifacts } from "@/features/ide/hooks/use-ide-artifacts";
import { cn } from "@/lib/utils";

const SECTIONS = [
  "Overview",
  "Research",
  "Ideation",
  "Canvas",
  "Documents",
  "Strategy",
  "Requirements",
  "Roadmap",
  "Tasks",
  "Decisions",
  "Analytics",
] as const;

/**
 * 3.1.2: left sidebar frame.
 * Feature navigation opens center tabs for real. The explorer tree content
 * arrives in 3.1.3. Recent artifacts open read-only tabs (editing is 3.1.4).
 * Favorites has no backend yet, so it says so plainly.
 */
export function LeftSidebar(): JSX.Element {
  const ide = useIde();
  const { artifacts, error } = useArtifacts(ide.projectId);
  const recent = [...artifacts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8);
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
                onClick={() =>
                  ide.openTab({
                    kind: "section",
                    id: tabId,
                    title: section,
                    projectId: ide.projectId,
                  })
                }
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

      <div>
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          PROJECT EXPLORER
        </p>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          The explorer tree arrives in 3.1.3. Use FEATURES and RECENT below for now.
        </p>
      </div>

      <div>
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          FAVORITES
        </p>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          No favorites yet. Favorites arrive with the explorer in 3.1.3.
        </p>
      </div>

      <div>
        <p className="text-xs font-semibold tracking-wide" style={{ color: "var(--muted)" }}>
          RECENT ARTIFACTS
        </p>
        {error ? (
          <p role="alert" className="mt-1 text-sm text-red-600">
            {error}
          </p>
        ) : recent.length === 0 ? (
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            {ide.projectId ? "No artifacts in this project yet." : "Choose a project first."}
          </p>
        ) : (
          <ul className="mt-1 space-y-1">
            {recent.map((artifact) => {
              const tabId = `artifact:${artifact.id}`;
              return (
                <li key={artifact.id}>
                  <button
                    type="button"
                    onClick={() =>
                      ide.openTab({
                        kind: "artifact",
                        id: tabId,
                        title: artifact.title,
                        projectId: ide.projectId,
                      })
                    }
                    aria-current={activeId === tabId ? "page" : undefined}
                    className={cn(
                      "w-full truncate rounded px-2 py-1 text-left text-sm",
                      activeId === tabId
                        ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                        : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
                    )}
                    title={artifact.title}
                  >
                    {artifact.title} · v{artifact.currentVersion}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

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
