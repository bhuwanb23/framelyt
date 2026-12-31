"use client";

import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import type { WorkspaceSearchHitDto, WorkspaceSearchKind } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { useDialogFocus } from "@/features/ide/hooks/use-dialog-focus";
import { searchWorkspace } from "@/lib/api/search";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/**
 * 3.1.7: global search dialog.
 * Searches the whole workspace through POST /workspaces/:id/search (keyword
 * only, stated in the UI). Results group by category. Arrows move, Enter or
 * click opens: same-project hits open a tab, other-project hits navigate and
 * open on arrival, TEXT knowledge notes show in the preview pane only.
 * Recent searches live in browser storage per workspace.
 */

type Props = {
  open: boolean;
  onClose: () => void;
  onOpenHit: (hit: WorkspaceSearchHitDto) => void;
};

const FILTERS: { id: string; label: string; kind?: WorkspaceSearchKind; entityType?: string }[] = [
  { id: "all", label: "All" },
  { id: "projects", label: "Projects", kind: "project" },
  { id: "artifacts", label: "Artifacts", kind: "artifact" },
  { id: "requirements", label: "Requirements", entityType: "REQUIREMENT" },
  { id: "decisions", label: "Decisions", entityType: "DECISION" },
  { id: "sources", label: "Research sources", entityType: "SOURCE" },
  { id: "brain", label: "Product Brain", kind: "entity" },
  { id: "knowledge", label: "Knowledge", kind: "knowledge" },
];

function groupLabel(hit: WorkspaceSearchHitDto): string {
  if (hit.kind === "project") return "Projects";
  if (hit.kind === "artifact") return "Artifacts";
  if (hit.kind === "entity") {
    if (hit.entityType === "REQUIREMENT") return "Requirements";
    if (hit.entityType === "DECISION") return "Decisions";
    if (hit.entityType === "SOURCE") return "Research sources";
    return "Product Brain";
  }
  return "Knowledge";
}

function recentKey(workspaceId: string): string {
  return `framelyt-recent-searches:${workspaceId}`;
}

function readRecent(workspaceId: string): string[] {
  try {
    const raw = window.localStorage.getItem(recentKey(workspaceId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function rememberSearch(workspaceId: string, query: string): void {
  const clean = query.trim();
  if (!clean) return;
  try {
    const next = [clean, ...readRecent(workspaceId).filter((item) => item !== clean)].slice(0, 8);
    window.localStorage.setItem(recentKey(workspaceId), JSON.stringify(next));
  } catch {
    // Browser storage can be unavailable. Search still works.
  }
}

export function GlobalSearchDialog({ open, onClose, onOpenHit }: Props): JSX.Element | null {
  const ide = useIde();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<WorkspaceSearchHitDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [filterId, setFilterId] = useState("all");
  const [recents, setRecents] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // 3.1.11: trap Tab inside the dialog and restore focus on close.
  useDialogFocus(open, dialogRef);
  const searchSeq = useRef(0);

  const filter = FILTERS.find((item) => item.id === filterId) ?? FILTERS[0]!;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setHits([]);
    setError("");
    setActiveIndex(0);
    setFilterId("all");
    setRecents(readRecent(ide.workspaceId));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open, ide.workspaceId]);

  useEffect(() => {
    const text = query.trim();
    if (!open || text.length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }
    const seq = ++searchSeq.current;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void searchWorkspace(ide.workspaceId, {
        query: text,
        kind: filter.kind,
        entityType: filter.entityType,
        limit: 20,
      })
        .then((result) => {
          if (searchSeq.current !== seq) return;
          setHits(result.hits);
          setActiveIndex(0);
          setLoading(false);
        })
        .catch((err) => {
          if (searchSeq.current !== seq) return;
          setHits([]);
          setLoading(false);
          setError(
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : "Search failed",
          );
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [open, query, filter, ide.workspaceId]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const groups = useMemo(() => {
    const order = [
      "Projects",
      "Artifacts",
      "Requirements",
      "Decisions",
      "Research sources",
      "Product Brain",
      "Knowledge",
    ];
    const byLabel = new Map<string, WorkspaceSearchHitDto[]>();
    for (const hit of hits) {
      const label = groupLabel(hit);
      const list = byLabel.get(label) ?? [];
      list.push(hit);
      byLabel.set(label, list);
    }
    return order
      .filter((label) => byLabel.has(label))
      .map((label) => ({ label, items: byLabel.get(label) ?? [] }));
  }, [hits]);

  if (!open) return null;

  const activeHit = hits[activeIndex] ?? null;

  const runHit = (hit: WorkspaceSearchHitDto): void => {
    rememberSearch(ide.workspaceId, query);
    onClose();
    onOpenHit(hit);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(Math.max(0, hits.length - 1), prev + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeHit) runHit(activeHit);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  let flatIndex = -1;
  const showIdle = query.trim().length < 2 && !loading && !error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-16"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        className="w-[44rem] max-w-[94vw] rounded-2xl border border-outline-variant bg-surface-container-lowest text-on-surface shadow-xl"
      >
        <label className="sr-only" htmlFor="global-search-input">
          Search the workspace
        </label>
        <input
          id="global-search-input"
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search projects, artifacts, requirements, decisions, sources…"
          autoComplete="off"
          aria-controls="global-search-results"
          aria-activedescendant={hits[activeIndex] ? `search-hit-${activeIndex}` : undefined}
          className="w-full rounded-t-2xl border-b border-outline-variant bg-surface-container-lowest px-4 py-3 text-base text-on-surface placeholder:text-on-surface-variant focus:outline-none"
        />

        <div className="flex flex-wrap gap-1 border-b border-outline-variant px-3 py-2">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filterId === item.id}
              onClick={() => setFilterId(item.id)}
              className={cn(
                "rounded-lg border border-outline-variant px-2 py-1 text-xs text-on-surface-variant hover:bg-surface-container hover:text-on-surface",
                filterId === item.id
                  ? "border-transparent bg-primary font-medium text-on-primary"
                  : "",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex min-h-0">
          <div
            ref={listRef}
            id="global-search-results"
            tabIndex={0}
            className="max-h-96 w-80 shrink-0 overflow-y-auto p-1"
            role="listbox"
            aria-label="Search results"
          >
            {showIdle ? (
              <div className="px-3 py-3">
                <p
                  className="text-[11px] font-semibold tracking-wide"
                  style={{ color: "var(--on-surface-variant)" }}
                >
                  RECENT SEARCHES
                </p>
                {recents.length === 0 ? (
                  <p className="mt-1 text-sm" style={{ color: "var(--on-surface-variant)" }}>
                    No recent searches in this browser yet.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {recents.map((recent) => (
                      <li key={recent}>
                        <button
                          type="button"
                          onClick={() => setQuery(recent)}
                          className="w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-container"
                        >
                          {recent}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p
                  className="mt-3 text-[11px] font-semibold tracking-wide"
                  style={{ color: "var(--on-surface-variant)" }}
                >
                  SUGGESTIONS
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {["REQUIREMENT", "DECISION", "SOURCE"].map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        setFilterId(
                          label === "REQUIREMENT"
                            ? "requirements"
                            : label === "DECISION"
                              ? "decisions"
                              : "sources",
                        )
                      }
                      className="rounded-lg border border-outline-variant px-2 py-1 text-xs text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : loading ? (
              <div className="space-y-2 px-3 py-3" aria-label="Loading search results">
                <div className="h-10 animate-pulse rounded-lg border border-outline-variant" />
                <div className="h-10 animate-pulse rounded-lg border border-outline-variant" />
                <div className="h-10 animate-pulse rounded-lg border border-outline-variant" />
              </div>
            ) : error ? (
              <p role="alert" className="px-3 py-4 text-sm text-error">
                {error}
              </p>
            ) : hits.length === 0 ? (
              <p className="px-3 py-4 text-sm" style={{ color: "var(--on-surface-variant)" }}>
                No results for “{query.trim()}”. Try fewer words, or pick another filter.
              </p>
            ) : (
              groups.map((group) => (
                <div key={group.label}>
                  <p
                    className="px-3 pt-2 text-[11px] font-semibold tracking-wide"
                    style={{ color: "var(--on-surface-variant)" }}
                  >
                    {group.label.toUpperCase()} ({group.items.length})
                  </p>
                  {group.items.map((hit) => {
                    flatIndex += 1;
                    const index = flatIndex;
                    return (
                      <div
                        key={`${hit.kind}:${hit.id}`}
                        role="option"
                        id={`search-hit-${index}`}
                        aria-selected={index === activeIndex}
                        data-index={index}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => runHit(hit)}
                        className={cn(
                          "w-full cursor-pointer rounded-lg px-3 py-2 text-left",
                          index === activeIndex
                            ? "bg-secondary-container text-on-secondary-container"
                            : "hover:bg-surface-container",
                        )}
                      >
                        <span className="block truncate text-sm font-medium">{hit.title}</span>
                        <span
                          className="block truncate text-xs"
                          style={{ color: "var(--on-surface-variant)" }}
                        >
                          {hit.projectName ?? "No project"} · v{hit.version} · {hit.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <aside
            aria-label="Result preview"
            className="min-w-0 flex-1 border-l border-outline-variant bg-surface-container-low p-4"
          >
            <p
              className="text-[11px] font-semibold tracking-wide"
              style={{ color: "var(--on-surface-variant)" }}
            >
              PREVIEW
            </p>
            {activeHit ? (
              <div className="mt-2">
                <h3 className="text-base font-semibold">{activeHit.title}</h3>
                <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  {groupLabel(activeHit)} · {activeHit.projectName ?? "No project"} · v
                  {activeHit.version} · {activeHit.status}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm">{activeHit.snippet}</p>
                {activeHit.sourcePreview ? (
                  <div className="mt-3 rounded-lg border border-outline-variant bg-surface-container-lowest p-2">
                    <p className="text-xs font-medium">Source</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{activeHit.sourcePreview}</p>
                  </div>
                ) : null}
                <p className="mt-3 text-xs" style={{ color: "var(--on-surface-variant)" }}>
                  {activeHit.kind === "knowledge" && activeHit.sourceKind === "TEXT"
                    ? "Ingested note. Open has no record to show; the preview above is the full text."
                    : "Press Enter to open."}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm" style={{ color: "var(--on-surface-variant)" }}>
                Move to a result with the arrow keys to see its preview here.
              </p>
            )}
          </aside>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant px-4 py-2 text-xs text-on-surface-variant">
          <span>
            Keyword search. Arrows move. Enter opens. Esc closes. Recent searches stay in this
            browser.
          </span>
          <span className="sr-only">Global search shortcut: Ctrl+Shift+F</span>
        </div>
      </div>
    </div>
  );
}
