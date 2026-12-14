"use client";

import type { JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { cn } from "@/lib/utils";

/** 3.1.2: center tab bar. Tabs are keyed by real ids from the IDE context. */
export function TabBar(): JSX.Element {
  const ide = useIde();
  const activeId = ide.session.activeTabId;

  return (
    <div
      role="tablist"
      aria-label="Open tabs"
      className="flex items-center gap-1 overflow-x-auto border-b px-2 py-1"
      style={{ borderColor: "var(--border)" }}
    >
      {ide.tabs.map((tab) => (
        <span
          key={tab.id}
          role="tab"
          aria-selected={activeId === tab.id}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-sm",
            activeId === tab.id
              ? "bg-neutral-200 font-medium dark:bg-neutral-800"
              : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
          )}
        >
          <button type="button" onClick={() => ide.setActiveTabId(tab.id)}>
            {tab.title}
          </button>
          <button
            type="button"
            aria-label={`Close ${tab.title}`}
            onClick={() => ide.closeTab(tab.id)}
            className="px-1"
          >
            ×
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={ide.toggleSplit}
        aria-pressed={ide.session.splitOpen}
        className="ml-auto shrink-0 rounded border px-2 py-1 text-xs"
        title="Split editor arrives in a later step"
      >
        {ide.session.splitOpen ? "Close split" : "Split editor"}
      </button>
    </div>
  );
}
