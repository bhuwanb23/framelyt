"use client";

import { ReactNode, createContext, useCallback, useContext, type JSX } from "react";
import { cn } from "@/lib/utils";

// Wave 5 Tabs primitive (docs 21/25): controlled tablist with roving
// tabindex + arrow/Home/End keys. Panels stay mounted while inactive
// (hidden attr + hidden class) so data flows/subscriptions persist.

export interface TabItem {
  value: string;
  label: ReactNode;
  badge?: ReactNode;
}

interface TabsContextValue {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  idPrefix: string;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabs(): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error("Tabs subcomponents must be used inside <Tabs>");
  return ctx;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  idPrefix?: string;
  className?: string;
  children: ReactNode;
}

export function Tabs({
  items,
  value,
  onValueChange,
  idPrefix = "tabs",
  className,
  children,
}: TabsProps): JSX.Element {
  return (
    <TabsContext.Provider value={{ items, value, onValueChange, idPrefix }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({
  ariaLabel,
  className,
}: {
  ariaLabel?: string;
  className?: string;
}): JSX.Element {
  const { items, value, onValueChange, idPrefix } = useTabs();

  const focusTab = useCallback(
    (next: string) => {
      onValueChange(next);
      requestAnimationFrame(() => {
        document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
      });
    },
    [idPrefix, onValueChange],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    const idx = items.findIndex((t) => t.value === value);
    if (idx < 0) return;
    let next: string | null = null;
    if (e.key === "ArrowRight") next = items[(idx + 1) % items.length]?.value ?? null;
    else if (e.key === "ArrowLeft")
      next = items[(idx - 1 + items.length) % items.length]?.value ?? null;
    else if (e.key === "Home") next = items[0]?.value ?? null;
    else if (e.key === "End") next = items[items.length - 1]?.value ?? null;
    if (next) {
      e.preventDefault();
      focusTab(next);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        "flex flex-wrap items-center gap-1 rounded-lg border border-outline-variant bg-surface-container-low p-1",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${item.value}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${item.value}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onValueChange(item.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ease-state-change",
              active
                ? "bg-surface-container-lowest text-on-surface shadow-sm"
                : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface",
            )}
          >
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}

export function TabsPanel({
  value: panelValue,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: ReactNode;
}): JSX.Element {
  const { value, idPrefix } = useTabs();
  const active = panelValue === value;
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${panelValue}`}
      aria-labelledby={`${idPrefix}-tab-${panelValue}`}
      hidden={!active}
      tabIndex={0}
      className={cn(className, !active && "hidden")}
    >
      {children}
    </div>
  );
}
