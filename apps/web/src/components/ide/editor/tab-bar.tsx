"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { cn } from "@/lib/utils";

/**
 * 3.1.4: tab bar. Real ids, dirty dot, pin toggle, drag reorder,
 * right-click menu (pin, close, close others). Keyboard handled globally
 * in ide-shell (Ctrl+S, Ctrl+W, Ctrl+Tab, Alt+1..9) and here for arrows.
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
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next =
        event.key === "ArrowRight"
          ? Math.min(ide.tabs.length - 1, index + 1)
          : Math.max(0, index - 1);
      const tab = ide.tabs[next];
      if (tab) ide.setActiveTabId(tab.id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label="Open tabs. Drag a tab to reorder."
      className="flex items-center gap-1 overflow-x-auto border-b px-2 py-1"
      style={{ borderColor: "var(--border)" }}
    >
      {ide.tabs.map((tab, index) => {
        const dirty = ide.dirtyTabIds.includes(tab.id);
        const pinned = ide.pinnedTabIds.includes(tab.id);
        return (
          <span
            key={tab.id}
            role="tab"
            aria-selected={activeId === tab.id}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
            }}
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-sm",
              pinned && "max-w-28",
              activeId === tab.id
                ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                : "hover:bg-neutral-100 dark:hover:bg-neutral-900",
            )}
          >
            {dirty ? (
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
            ) : null}
            <button
              type="button"
              draggable
              aria-label={dirty ? `${tab.title} (unsaved changes)` : tab.title}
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
              className={cn("truncate", pinned && "max-w-20")}
            >
              {pinned ? "📌 " : ""}
              {tab.title}
            </button>
            {pinned ? (
              <button
                type="button"
                aria-label={`Unpin ${tab.title}`}
                title="Unpin"
                onClick={() => ide.toggleTabPinned(tab.id)}
                className="px-1 text-xs"
              >
                ×
              </button>
            ) : (
              <button
                type="button"
                aria-label={`Close ${tab.title}`}
                onClick={() => ide.closeTab(tab.id)}
                className="px-1"
              >
                ×
              </button>
            )}
          </span>
        );
      })}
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
