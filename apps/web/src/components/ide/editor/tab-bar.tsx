"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { Box, Columns2, FileText, FlaskConical, LayoutGrid, Pin, X } from "lucide-react";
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

  const tabIcon = (kind: string) =>
    kind === "artifact"
      ? FileText
      : kind === "entity"
        ? Box
        : kind === "research"
          ? FlaskConical
          : LayoutGrid;

  return (
    <div
      aria-label="Open tabs. Drag a tab to reorder."
      className="flex items-center gap-1 overflow-x-auto border-b border-outline-variant bg-surface-container-low px-2 py-1.5"
    >
      <div role="tablist" aria-label="Open tabs" className="flex items-center gap-1">
        {ide.tabs.map((tab, index) => {
          const dirty = ide.dirtyTabIds.includes(tab.id);
          const pinned = ide.pinnedTabIds.includes(tab.id);
          const TabIcon = tabIcon(tab.kind);
          const isActive = activeId === tab.id;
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
                "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-label-md",
                isActive
                  ? "bg-surface-container-lowest font-medium text-on-surface shadow-sm ring-1 ring-outline-variant"
                  : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface",
              )}
            >
              {dirty ? (
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warning" />
              ) : null}
              <TabIcon
                size={14}
                aria-hidden="true"
                className={cn("shrink-0", isActive ? "text-primary" : "text-outline")}
              />
              {pinned ? (
                <Pin size={12} aria-hidden="true" className="shrink-0 text-on-surface-variant" />
              ) : null}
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
              className="shrink-0 rounded-md p-1 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            >
              <X size={13} aria-hidden="true" />
            </button>
          ) : (
            <button
              key={`close-${tab.id}`}
              type="button"
              aria-label={`Close ${tab.title}`}
              onClick={() => ide.closeTab(tab.id)}
              className="shrink-0 rounded-md p-1 text-on-surface-variant hover:bg-error-container hover:text-on-error-container"
            >
              <X size={13} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={ide.toggleSplit}
        aria-pressed={ide.session.splitOpen}
        className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-label-md text-on-surface-variant hover:text-on-surface"
        title="Show the previous artifact tab in a second pane"
      >
        <Columns2 size={14} aria-hidden="true" />
        {ide.session.splitOpen ? "Close split" : "Split editor"}
      </button>

      {menu ? (
        <div
          role="menu"
          aria-label="Tab actions"
          data-tab-menu
          className="fixed z-40 w-48 rounded-xl border border-outline-variant bg-surface-container-lowest p-1 shadow-lg"
          style={{ left: menu.x, top: menu.y }}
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
