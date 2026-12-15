"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { BottomTab, ChatMode, IdeSession, IdeTab } from "../types/ide";
import { LAYOUT_DEFAULTS, LAYOUT_LIMITS } from "../types/ide";

/**
 * 3.1.1 + 3.1.2: IDE session state. UI state only.
 * Product data (projects, entities, artifacts) lives in the hooks and the API.
 * This context never stores product content.
 */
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
  const [session, setSession] = useState<IdeSession>({
    openTabIds: projectId === "" ? ["section:Overview"] : [`section:Overview`],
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
  });

  // 3.1.8: restore saved panel sizes for this workspace, then save on change.
  // Layout only. Tabs and chat mode stay for 3.1.9.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`framelyt-layout-3-1-8:${workspaceId}`);
      if (!raw) return;
      const saved = JSON.parse(raw) as Record<string, unknown>;
      const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
        const num = typeof value === "number" ? value : Number.NaN;
        if (!Number.isFinite(num)) return fallback;
        return Math.min(max, Math.max(min, Math.round(num)));
      };
      setSession((prev) => ({
        ...prev,
        sidebarWidth: clamp(
          saved.sidebarWidth,
          LAYOUT_LIMITS.sidebarWidth.min,
          LAYOUT_LIMITS.sidebarWidth.max,
          prev.sidebarWidth,
        ),
        aiPanelWidth: clamp(
          saved.aiPanelWidth,
          LAYOUT_LIMITS.aiPanelWidth.min,
          LAYOUT_LIMITS.aiPanelWidth.max,
          prev.aiPanelWidth,
        ),
        bottomHeight: clamp(
          saved.bottomHeight,
          LAYOUT_LIMITS.bottomHeight.min,
          LAYOUT_LIMITS.bottomHeight.max,
          prev.bottomHeight,
        ),
        splitWidth: clamp(
          saved.splitWidth,
          LAYOUT_LIMITS.splitWidth.min,
          LAYOUT_LIMITS.splitWidth.max,
          prev.splitWidth,
        ),
      }));
    } catch {
      // Bad saved state: keep the defaults.
    }
  }, [workspaceId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `framelyt-layout-3-1-8:${workspaceId}`,
        JSON.stringify({
          sidebarWidth: session.sidebarWidth,
          aiPanelWidth: session.aiPanelWidth,
          bottomHeight: session.bottomHeight,
          splitWidth: session.splitWidth,
        }),
      );
    } catch {
      // Storage can be unavailable; layout still works for this page load.
    }
  }, [
    workspaceId,
    session.sidebarWidth,
    session.aiPanelWidth,
    session.bottomHeight,
    session.splitWidth,
  ]);
  const [tabs, setTabs] = useState<IdeTab[]>([
    { kind: "section", id: "section:Overview", title: "Overview", projectId },
  ]);
  const [dataVersion, setDataVersion] = useState(0);
  // 3.1.4: dirty and pinned sets, close confirm, save requests.
  const [dirtyTabIds, setDirtyTabIds] = useState<string[]>([]);
  const [pinnedTabIds, setPinnedTabIds] = useState<string[]>([]);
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
