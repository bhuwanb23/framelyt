"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { BottomTab, ChatMode, IdeSession, IdeTab } from "../types/ide";
import { LAYOUT_DEFAULTS, LAYOUT_LIMITS } from "../types/ide";

/**
 * 3.1.1 + 3.1.2 + 3.1.8 + 3.1.9: IDE session state. UI state only.
 * Product data (projects, entities, artifacts) lives in the hooks and the API.
 * This context never stores product content. The saved session (3.1.9) holds
 * ids, titles, and UI flags in browser storage, one key per workspace+project.
 * Restore never creates product data; bad saved data falls back to defaults.
 */

const SESSION_KEY = (workspaceId: string, projectId: string) =>
  `framelyt-session-3-1-9:${workspaceId}:${projectId}`;
const LEGACY_LAYOUT_KEY = (workspaceId: string) => `framelyt-layout-3-1-8:${workspaceId}`;

export const LAST_PROJECT_KEY = (workspaceId: string) => `framelyt-last-project:${workspaceId}`;

const MAX_TABS = 30;
const CHAT_MODES: ChatMode[] = ["Ask", "Plan", "Agent"];
const BOTTOM_TABS: BottomTab[] = ["logs", "jobs", "activity", "diagnostics"];

const clampSize = (value: unknown, min: number, max: number, fallback: number): number => {
  const num = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
};

const boolOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

const OVERVIEW_TAB = (projectId: string): IdeTab => ({
  kind: "section",
  id: "section:Overview",
  title: "Overview",
  projectId,
});

function defaultSession(projectId: string): IdeSession {
  return {
    openTabIds: ["section:Overview"],
    activeTabId: "section:Overview",
    aiPanelOpen: true,
    chatMode: "Ask",
    splitOpen: false,
    bottomOpen: false,
    bottomTab: "activity",
    sidebarOpen: true,
    sidebarWidth: LAYOUT_DEFAULTS.sidebarWidth,
    aiPanelWidth: LAYOUT_DEFAULTS.aiPanelWidth,
    bottomHeight: LAYOUT_DEFAULTS.bottomHeight,
    splitWidth: LAYOUT_DEFAULTS.splitWidth,
    fullscreenOpen: false,
    explorerOpenGroups: {},
    explorerShowArchived: false,
  };
}

type StoredTab = { kind: IdeTab["kind"]; id: string; title: string };

function parseStoredTabs(value: unknown): StoredTab[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: StoredTab[] = [];
  for (const raw of value) {
    if (out.length >= MAX_TABS) break;
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const kind = item.kind;
    const id = item.id;
    if (kind !== "artifact" && kind !== "entity" && kind !== "section" && kind !== "research") {
      continue;
    }
    if (typeof id !== "string" || id.length === 0 || id.length > 300) continue;
    // Ids keep the kind prefix (artifact:<id>). Sections keep their name.
    if (kind !== "section" && !id.startsWith(`${kind}:`)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const title =
      typeof item.title === "string" && item.title.length > 0
        ? item.title.slice(0, 200)
        : id.split(":").slice(1).join(":") || id;
    out.push({ kind, id, title });
  }
  return out;
}

function parseOpenGroups(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof val === "boolean" && key.length <= 80) out[key] = val;
  }
  return out;
}

/**
 * 3.1.9: load the saved session for one workspace+project.
 * One read at provider start. Field-by-field fallbacks; a broken record
 * never blocks the IDE. Sizes fall back to the 3.1.8 layout key when the
 * 3.1.9 record has none yet.
 */
function loadSavedSession(
  workspaceId: string,
  projectId: string,
): { session: IdeSession; tabs: IdeTab[]; pinned: string[] } {
  const fallbackSession = defaultSession(projectId);
  const fallback = {
    session: fallbackSession,
    tabs: [OVERVIEW_TAB(projectId)],
    pinned: [] as string[],
  };
  if (!projectId || typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY(workspaceId, projectId));
    if (!raw) {
      // 3.1.8 continuity: reuse the old layout sizes if present.
      const legacyRaw = window.localStorage.getItem(LEGACY_LAYOUT_KEY(workspaceId));
      if (!legacyRaw) return fallback;
      const legacy = JSON.parse(legacyRaw) as Record<string, unknown>;
      return {
        ...fallback,
        session: {
          ...fallbackSession,
          sidebarWidth: clampSize(
            legacy.sidebarWidth,
            LAYOUT_LIMITS.sidebarWidth.min,
            LAYOUT_LIMITS.sidebarWidth.max,
            fallbackSession.sidebarWidth,
          ),
          aiPanelWidth: clampSize(
            legacy.aiPanelWidth,
            LAYOUT_LIMITS.aiPanelWidth.min,
            LAYOUT_LIMITS.aiPanelWidth.max,
            fallbackSession.aiPanelWidth,
          ),
          bottomHeight: clampSize(
            legacy.bottomHeight,
            LAYOUT_LIMITS.bottomHeight.min,
            LAYOUT_LIMITS.bottomHeight.max,
            fallbackSession.bottomHeight,
          ),
          splitWidth: clampSize(
            legacy.splitWidth,
            LAYOUT_LIMITS.splitWidth.min,
            LAYOUT_LIMITS.splitWidth.max,
            fallbackSession.splitWidth,
          ),
        },
      };
    }
    const saved = JSON.parse(raw) as Record<string, unknown>;
    const stored = parseStoredTabs(saved.tabs);
    let tabs: IdeTab[] = stored.map((tab) => ({ ...tab, projectId }));
    if (!tabs.some((tab) => tab.id === "section:Overview")) {
      tabs = [OVERVIEW_TAB(projectId), ...tabs];
    }
    const tabIds = new Set(tabs.map((tab) => tab.id));
    const activeRaw = saved.activeTabId;
    const activeTabId =
      typeof activeRaw === "string" && tabIds.has(activeRaw)
        ? activeRaw
        : (tabs[0]?.id ?? "section:Overview");
    const pinnedRaw = Array.isArray(saved.pinnedTabIds) ? saved.pinnedTabIds : [];
    const pinned = [
      ...new Set(pinnedRaw.filter((id): id is string => typeof id === "string" && tabIds.has(id))),
    ];
    const chatRaw = saved.chatMode;
    const bottomRaw = saved.bottomTab;
    return {
      session: {
        ...fallbackSession,
        openTabIds: tabs.map((tab) => tab.id),
        activeTabId,
        aiPanelOpen: boolOr(saved.aiPanelOpen, true),
        chatMode: CHAT_MODES.includes(chatRaw as ChatMode)
          ? (chatRaw as ChatMode)
          : fallbackSession.chatMode,
        splitOpen: boolOr(saved.splitOpen, false),
        bottomOpen: boolOr(saved.bottomOpen, false),
        bottomTab: BOTTOM_TABS.includes(bottomRaw as BottomTab)
          ? (bottomRaw as BottomTab)
          : fallbackSession.bottomTab,
        sidebarOpen: boolOr(saved.sidebarOpen, true),
        sidebarWidth: clampSize(
          saved.sidebarWidth,
          LAYOUT_LIMITS.sidebarWidth.min,
          LAYOUT_LIMITS.sidebarWidth.max,
          fallbackSession.sidebarWidth,
        ),
        aiPanelWidth: clampSize(
          saved.aiPanelWidth,
          LAYOUT_LIMITS.aiPanelWidth.min,
          LAYOUT_LIMITS.aiPanelWidth.max,
          fallbackSession.aiPanelWidth,
        ),
        bottomHeight: clampSize(
          saved.bottomHeight,
          LAYOUT_LIMITS.bottomHeight.min,
          LAYOUT_LIMITS.bottomHeight.max,
          fallbackSession.bottomHeight,
        ),
        splitWidth: clampSize(
          saved.splitWidth,
          LAYOUT_LIMITS.splitWidth.min,
          LAYOUT_LIMITS.splitWidth.max,
          fallbackSession.splitWidth,
        ),
        // Fullscreen is never restored: a reload always lands in normal mode.
        fullscreenOpen: false,
        explorerOpenGroups: parseOpenGroups(saved.explorerOpenGroups),
        explorerShowArchived: boolOr(saved.explorerShowArchived, false),
      },
      tabs,
      pinned,
    };
  } catch {
    return fallback;
  }
}
export type IdeContextValue = {
  workspaceId: string;
  projectId: string;
  session: IdeSession;
  setSession: (next: IdeSession | ((prev: IdeSession) => IdeSession)) => void;
  openSection: (id: string) => void;
  closeSection: (id: string) => void;
  setChatMode: (mode: ChatMode) => void;
  toggleAiPanel: () => void;
  // 3.1.2: shell tabs and panels.
  tabs: IdeTab[];
  openTab: (tab: IdeTab) => void;
  closeTab: (id: string) => void;
  setActiveTabId: (id: string | null) => void;
  toggleSplit: () => void;
  toggleBottom: () => void;
  setBottomTab: (tab: BottomTab) => void;
  openBottomPanel: (tab: BottomTab) => void;
  toggleSidebar: () => void;
  // 3.1.8: layout sizes and fullscreen.
  setSidebarWidth: (px: number) => void;
  setAiPanelWidth: (px: number) => void;
  setBottomHeight: (px: number) => void;
  setSplitWidth: (px: number) => void;
  toggleFullscreen: () => void;
  resetLayout: () => void;
  // 3.1.9: explorer expansion and session reset.
  setExplorerGroupOpen: (groupId: string, open: boolean) => void;
  setExplorerShowArchived: (show: boolean) => void;
  resetSession: () => void;
  // 3.1.3: bump this to make artifact and entity lists reload.
  dataVersion: number;
  bumpDataVersion: () => void;
  // 3.1.4: editor tab state. Dirty marks live here so the tab bar can show
  // them. Editors register dirty state and save requests through these.
  dirtyTabIds: string[];
  setTabDirty: (id: string, dirty: boolean) => void;
  pinnedTabIds: string[];
  toggleTabPinned: (id: string) => void;
  moveTab: (fromIndex: number, toIndex: number) => void;
  closeTabNow: (id: string) => void;
  closeOtherTabs: (id: string) => void;
  closeOthersConfirm: (id: string) => void;
  closeConfirmTabId: string | null;
  setCloseConfirmTabId: (id: string | null) => void;
  saveRequests: Record<string, number>;
  requestSave: (id: string) => void;
  // 3.1.4 fix: tabs that must close only after their save succeeds.
  saveAndCloseTabIds: string[];
  requestSaveAndClose: (id: string) => void;
  clearSaveAndClose: (id: string) => void;
  closeAllConfirmOpen: boolean;
  setCloseAllConfirmOpen: (open: boolean) => void;
  lastActiveTabId: string | null;
};

const IdeContext = createContext<IdeContextValue | null>(null);

export function IdeProvider({
  workspaceId,
  projectId,
  children,
}: {
  workspaceId: string;
  projectId: string;
  children: ReactNode;
}) {
  // 3.1.9: one load at start. Lazy init reads browser storage once, so the
  // first render already shows the restored session (no flash of defaults).
  const [initial] = useState(() => loadSavedSession(workspaceId, projectId));
  const [session, setSession] = useState<IdeSession>(() => initial.session);
  const [tabs, setTabs] = useState<IdeTab[]>(() => initial.tabs);
  const [pinnedTabIds, setPinnedTabIds] = useState<string[]>(() => initial.pinned);
  const hydrationDone = useRef(false);

  // 3.1.9: save the whole UI session on change. Skips the first pass, which
  // only re-writes what was just loaded (and overwrote nothing). Dirty and
  // confirm state never persist.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hydrationDone.current) {
      hydrationDone.current = true;
      return;
    }
    if (!projectId) return;
    try {
      window.localStorage.setItem(
        SESSION_KEY(workspaceId, projectId),
        JSON.stringify({
          tabs: tabs.map((tab) => ({ kind: tab.kind, id: tab.id, title: tab.title })),
          activeTabId: session.activeTabId,
          pinnedTabIds,
          sidebarOpen: session.sidebarOpen,
          aiPanelOpen: session.aiPanelOpen,
          bottomOpen: session.bottomOpen,
          bottomTab: session.bottomTab,
          splitOpen: session.splitOpen,
          chatMode: session.chatMode,
          sidebarWidth: session.sidebarWidth,
          aiPanelWidth: session.aiPanelWidth,
          bottomHeight: session.bottomHeight,
          splitWidth: session.splitWidth,
          explorerOpenGroups: session.explorerOpenGroups,
          explorerShowArchived: session.explorerShowArchived,
        }),
      );
      // 3.1.9: remember the last opened project for the workspace panels.
      window.localStorage.setItem(LAST_PROJECT_KEY(workspaceId), projectId);
    } catch {
      // Storage can be unavailable; the IDE still works for this page load.
    }
  }, [workspaceId, projectId, session, tabs, pinnedTabIds]);

  const resetSession = useCallback((): void => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(SESSION_KEY(workspaceId, projectId));
        window.localStorage.removeItem(LEGACY_LAYOUT_KEY(workspaceId));
      }
    } catch {
      // Storage unavailable: in-memory defaults below still apply.
    }
    setSession(defaultSession(projectId));
    setTabs(projectId ? [OVERVIEW_TAB(projectId)] : []);
    setPinnedTabIds([]);
    setDirtyTabIds([]);
    setLastActiveTabId(null);
  }, [workspaceId, projectId]);
  const [dataVersion, setDataVersion] = useState(0);
  // 3.1.4: dirty and close-confirm state. Pinned state loads from the saved
  // session above (3.1.9). Dirty state never persists.
  const [dirtyTabIds, setDirtyTabIds] = useState<string[]>([]);
  const [closeConfirmTabId, setCloseConfirmTabId] = useState<string | null>(null);
  const [saveRequests, setSaveRequests] = useState<Record<string, number>>({});
  const [saveAndCloseTabIds, setSaveAndCloseTabIds] = useState<string[]>([]);
  const [closeAllConfirmOpen, setCloseAllConfirmOpen] = useState(false);
  const [lastActiveTabId, setLastActiveTabId] = useState<string | null>(null);

  const value = useMemo<IdeContextValue>(
    () => ({
      workspaceId,
      projectId,
      session,
      setSession,
      openSection: (id) =>
        setSession((prev) => {
          if (prev.activeTabId && prev.activeTabId !== id) setLastActiveTabId(prev.activeTabId);
          return {
            ...prev,
            openTabIds: prev.openTabIds.includes(id) ? prev.openTabIds : [...prev.openTabIds, id],
            activeTabId: id,
          };
        }),
      closeSection: (id) =>
        setSession((prev) => {
          const next = prev.openTabIds.filter((tab) => tab !== id);
          const active =
            prev.activeTabId === id ? (next[next.length - 1] ?? null) : prev.activeTabId;
          return { ...prev, openTabIds: next, activeTabId: active };
        }),
      setChatMode: (mode) => setSession((prev) => ({ ...prev, chatMode: mode })),
      toggleAiPanel: () => setSession((prev) => ({ ...prev, aiPanelOpen: !prev.aiPanelOpen })),
      tabs,
      openTab: (tab) => {
        setTabs((prev) => (prev.some((item) => item.id === tab.id) ? prev : [...prev, tab]));
        setSession((prev) => {
          if (prev.activeTabId && prev.activeTabId !== tab.id) setLastActiveTabId(prev.activeTabId);
          return {
            ...prev,
            openTabIds: prev.openTabIds.includes(tab.id)
              ? prev.openTabIds
              : [...prev.openTabIds, tab.id],
            activeTabId: tab.id,
          };
        });
      },
      closeTab: (id) => {
        // 3.1.4: pinned tabs ignore a plain close. Dirty tabs ask first.
        // Reorder the close confirm so it clears other confirm fields.
        setCloseConfirmTabId(null);
        if (pinnedTabIds.includes(id)) return;
        if (dirtyTabIds.includes(id)) {
          setCloseConfirmTabId(id);
          return;
        }
        setTabs((prev) => prev.filter((item) => item.id !== id));
        setSession((prev) => {
          const next = prev.openTabIds.filter((tab) => tab !== id);
          const active =
            prev.activeTabId === id ? (next[next.length - 1] ?? null) : prev.activeTabId;
          return { ...prev, openTabIds: next, activeTabId: active };
        });
      },
      closeTabNow: (id) => {
        setCloseConfirmTabId(null);
        if (id === "__others__") {
          const keep = session.activeTabId;
          setTabs((prev) =>
            prev.filter((item) => item.id === keep || pinnedTabIds.includes(item.id)),
          );
          setDirtyTabIds([]);
          setSession((prev) => ({
            ...prev,
            openTabIds: prev.openTabIds.filter((tab) => tab === keep || pinnedTabIds.includes(tab)),
            activeTabId: keep,
          }));
          return;
        }
        setDirtyTabIds((prev) => prev.filter((tab) => tab !== id));
        setPinnedTabIds((prev) => prev.filter((tab) => tab !== id));
        setTabs((prev) => prev.filter((item) => item.id !== id));
        setSession((prev) => {
          const next = prev.openTabIds.filter((tab) => tab !== id);
          const active =
            prev.activeTabId === id ? (next[next.length - 1] ?? null) : prev.activeTabId;
          return { ...prev, openTabIds: next, activeTabId: active };
        });
      },
      closeOthersConfirm: (id) => {
        const others = tabs.filter((tab) => tab.id !== id && !pinnedTabIds.includes(tab.id));
        const dirtyOthers = others.filter((tab) => dirtyTabIds.includes(tab.id));
        if (dirtyOthers.length > 0) {
          setCloseConfirmTabId("__others__");
          return;
        }
        // No dirty others: close now.
        setTabs((prev) => prev.filter((item) => item.id === id || pinnedTabIds.includes(item.id)));
        setSession((prev) => ({
          ...prev,
          openTabIds: prev.openTabIds.filter((tab) => tab === id || pinnedTabIds.includes(tab)),
          activeTabId: id,
        }));
      },
      closeOtherTabs: (id) => {
        setTabs((prev) => prev.filter((item) => item.id === id || pinnedTabIds.includes(item.id)));
        setDirtyTabIds((prev) => prev.filter((tab) => tab === id));
        setSession((prev) => ({
          ...prev,
          openTabIds: prev.openTabIds.filter((tab) => tab === id || pinnedTabIds.includes(tab)),
          activeTabId: id,
        }));
      },
      setTabDirty: (id, dirty) => {
        setDirtyTabIds((prev) => {
          if (dirty && !prev.includes(id)) return [...prev, id];
          if (!dirty && prev.includes(id)) return prev.filter((tab) => tab !== id);
          return prev;
        });
      },
      toggleTabPinned: (id) =>
        setPinnedTabIds((prev) =>
          prev.includes(id) ? prev.filter((tab) => tab !== id) : [...prev, id],
        ),
      moveTab: (fromIndex, toIndex) => {
        setTabs((prev) => {
          if (fromIndex === toIndex) return prev;
          const next = [...prev];
          const [moved] = next.splice(fromIndex, 1);
          if (!moved) return prev;
          next.splice(toIndex, 0, moved);
          return next;
        });
      },
      dirtyTabIds,
      pinnedTabIds,
      closeConfirmTabId,
      setCloseConfirmTabId,
      saveRequests,
      requestSave: (id) => setSaveRequests((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 })),
      saveAndCloseTabIds,
      requestSaveAndClose: (id) => {
        setSaveAndCloseTabIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        setSaveRequests((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
      },
      clearSaveAndClose: (id) => setSaveAndCloseTabIds((prev) => prev.filter((tab) => tab !== id)),
      closeAllConfirmOpen,
      setCloseAllConfirmOpen,
      lastActiveTabId,
      setActiveTabId: (id) => {
        setSession((prev) => {
          if (id && prev.activeTabId && prev.activeTabId !== id)
            setLastActiveTabId(prev.activeTabId);
          return { ...prev, activeTabId: id };
        });
      },
      toggleSplit: () => setSession((prev) => ({ ...prev, splitOpen: !prev.splitOpen })),
      toggleBottom: () => setSession((prev) => ({ ...prev, bottomOpen: !prev.bottomOpen })),
      setBottomTab: (tab) => setSession((prev) => ({ ...prev, bottomTab: tab })),
      openBottomPanel: (tab) =>
        setSession((prev) => ({ ...prev, bottomOpen: true, bottomTab: tab })),
      toggleSidebar: () => setSession((prev) => ({ ...prev, sidebarOpen: !prev.sidebarOpen })),
      // 3.1.8: size setters clamp to the same limits as the saved-value loader.
      setSidebarWidth: (px) =>
        setSession((prev) => ({
          ...prev,
          sidebarWidth: Math.min(
            LAYOUT_LIMITS.sidebarWidth.max,
            Math.max(LAYOUT_LIMITS.sidebarWidth.min, Math.round(px)),
          ),
        })),
      setAiPanelWidth: (px) =>
        setSession((prev) => ({
          ...prev,
          aiPanelWidth: Math.min(
            LAYOUT_LIMITS.aiPanelWidth.max,
            Math.max(LAYOUT_LIMITS.aiPanelWidth.min, Math.round(px)),
          ),
        })),
      setBottomHeight: (px) =>
        setSession((prev) => ({
          ...prev,
          bottomHeight: Math.min(
            LAYOUT_LIMITS.bottomHeight.max,
            Math.max(LAYOUT_LIMITS.bottomHeight.min, Math.round(px)),
          ),
        })),
      setSplitWidth: (px) =>
        setSession((prev) => ({
          ...prev,
          splitWidth: Math.min(
            LAYOUT_LIMITS.splitWidth.max,
            Math.max(LAYOUT_LIMITS.splitWidth.min, Math.round(px)),
          ),
        })),
      toggleFullscreen: () =>
        setSession((prev) => ({ ...prev, fullscreenOpen: !prev.fullscreenOpen })),
      resetLayout: () =>
        setSession((prev) => ({
          ...prev,
          sidebarWidth: LAYOUT_DEFAULTS.sidebarWidth,
          aiPanelWidth: LAYOUT_DEFAULTS.aiPanelWidth,
          bottomHeight: LAYOUT_DEFAULTS.bottomHeight,
          splitWidth: LAYOUT_DEFAULTS.splitWidth,
          sidebarOpen: true,
          aiPanelOpen: true,
          bottomOpen: false,
          splitOpen: false,
          fullscreenOpen: false,
        })),
      // 3.1.9: explorer expansion lives in the session so it restores.
      setExplorerGroupOpen: (groupId, open) =>
        setSession((prev) => ({
          ...prev,
          explorerOpenGroups: { ...prev.explorerOpenGroups, [groupId]: open },
        })),
      setExplorerShowArchived: (show) =>
        setSession((prev) => ({ ...prev, explorerShowArchived: show })),
      resetSession,
      dataVersion,
      bumpDataVersion: () => setDataVersion((value) => value + 1),
    }),
    [
      workspaceId,
      projectId,
      session,
      tabs,
      dataVersion,
      dirtyTabIds,
      pinnedTabIds,
      closeConfirmTabId,
      saveRequests,
      saveAndCloseTabIds,
      closeAllConfirmOpen,
      lastActiveTabId,
    ],
  );

  return <IdeContext.Provider value={value}>{children}</IdeContext.Provider>;
}

export function useIde(): IdeContextValue {
  const ctx = useContext(IdeContext);
  if (!ctx) {
    throw new Error("useIde must be used inside IdeProvider");
  }
  return ctx;
}
