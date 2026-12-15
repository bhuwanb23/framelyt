"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { cn } from "@/lib/utils";

/**
 * 3.1.4: tab bar. Real ids, dirty dot, pin toggle, drag reorder,
 * right-click menu (pin, close, close others). Keyboard handled globally
 * in ide-shell (Ctrl+S, Ctrl+W, Ctrl+Tab, Alt+1..9) and here for arrows.
 * 3.1.11: the tab list holds tab buttons only, so screen readers hear a
 * clean list. Close and pin buttons sit next to the list. Arrow keys,
 * Home, and End move focus and open the tab.
 */
export function TabBar(): JSX.Element {
  const ide = useIde();
  const activeId = ide.session.activeTabId;
  const [menu, setMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const dragFrom = useRef<number | null>(null);

  // Esc closes the context menu. A click outside also closes it.
  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    const onClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest("[data-tab-menu]")) setMenu(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [menu]);

  const onTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (event.key === "ArrowRight") next = Math.min(ide.tabs.length - 1, index + 1);
    else if (event.key === "ArrowLeft") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = ide.tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const tab = ide.tabs[next];
    if (!tab) return;
    ide.setActiveTabId(tab.id);
    requestAnimationFrame(() => {
      document.getElementById(`tab-button-${next}`)?.focus();
    });
  };

  return (
    <div
      aria-label="Open tabs. Drag a tab to reorder."
      className="flex items-center gap-1 overflow-x-auto border-b px-2 py-1"
      style={{ borderColor: "var(--border)" }}
    >
      <div role="tablist" aria-label="Open tabs" className="flex items-center gap-1">
        {ide.tabs.map((tab, index) => {
          const dirty = ide.dirtyTabIds.includes(tab.id);
          const pinned = ide.pinnedTabIds.includes(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              id={`tab-button-${index}`}
              role="tab"
              aria-selected={activeId === tab.id}
              tabIndex={activeId === tab.id ? 0 : -1}
              draggable
              aria-label={dirty ? `${tab.title} (unsaved changes)` : tab.title}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
              }}
              onDragStart={() => {
                dragFrom.current = index;
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragFrom.current !== null) ide.moveTab(dragFrom.current, index);
                dragFrom.current = null;
              }}
              onClick={() => ide.setActiveTabId(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-sm",
                activeId === tab.id
                  ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                  : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
              )}
            >
              {dirty ? (
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
              ) : null}
              <span aria-hidden="true">{pinned ? "📌 " : ""}</span>
              <span className={cn("truncate", pinned && "max-w-20")}>{tab.title}</span>
            </button>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-1" aria-label="Tab actions">
        {ide.tabs.map((tab) => {
          const pinned = ide.pinnedTabIds.includes(tab.id);
          return pinned ? (
            <button
              key={`unpin-${tab.id}`}
              type="button"
              aria-label={`Unpin ${tab.title}`}
              title="Unpin"
              onClick={() => ide.toggleTabPinned(tab.id)}
              className="shrink-0 rounded px-1 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              ×
            </button>
          ) : (
            <button
              key={`close-${tab.id}`}
              type="button"
              aria-label={`Close ${tab.title}`}
              onClick={() => ide.closeTab(tab.id)}
              className="shrink-0 rounded px-1 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              ×
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={ide.toggleSplit}
        aria-pressed={ide.session.splitOpen}
        className="ml-auto shrink-0 rounded border px-2 py-1 text-xs"
        title="Show the previous artifact tab in a second pane"
      >
        {ide.session.splitOpen ? "Close split" : "Split editor"}
      </button>

      {menu ? (
        <div
          role="menu"
          aria-label="Tab actions"
          data-tab-menu
          className="fixed z-40 w-48 rounded border bg-[var(--background)] p-1 shadow-lg"
          style={{ left: menu.x, top: menu.y, borderColor: "var(--border)" }}
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
            onClick={() => {
              ide.toggleTabPinned(menu.tabId);
              setMenu(null);
            }}
          >
            {ide.pinnedTabIds.includes(menu.tabId) ? "Unpin tab" : "Pin tab"}
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
            onClick={() => {
              ide.closeOthersConfirm(menu.tabId);
              setMenu(null);
            }}
          >
            Close other tabs
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
            onClick={() => {
              ide.closeTab(menu.tabId);
              setMenu(null);
            }}
          >
            Close tab
          </button>
        </div>
      ) : null}
    </div>
  );
}
