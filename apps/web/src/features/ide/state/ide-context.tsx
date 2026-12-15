"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { BottomTab, ChatMode, IdeSession, IdeTab } from "../types/ide";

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
  // 3.1.3: bump this to make artifact and entity lists reload.
  dataVersion: number;
  bumpDataVersion: () => void;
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
  });
  const [tabs, setTabs] = useState<IdeTab[]>([
    { kind: "section", id: "section:Overview", title: "Overview", projectId },
  ]);
  const [dataVersion, setDataVersion] = useState(0);

  const value = useMemo<IdeContextValue>(
    () => ({
      workspaceId,
      projectId,
      session,
      setSession,
      openSection: (id) =>
        setSession((prev) => ({
          ...prev,
          openTabIds: prev.openTabIds.includes(id) ? prev.openTabIds : [...prev.openTabIds, id],
          activeTabId: id,
        })),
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
        setSession((prev) => ({
          ...prev,
          openTabIds: prev.openTabIds.includes(tab.id)
            ? prev.openTabIds
            : [...prev.openTabIds, tab.id],
          activeTabId: tab.id,
        }));
      },
      closeTab: (id) => {
        setTabs((prev) => prev.filter((item) => item.id !== id));
        setSession((prev) => {
          const next = prev.openTabIds.filter((tab) => tab !== id);
          const active =
            prev.activeTabId === id ? (next[next.length - 1] ?? null) : prev.activeTabId;
          return { ...prev, openTabIds: next, activeTabId: active };
        });
      },
      setActiveTabId: (id) => setSession((prev) => ({ ...prev, activeTabId: id })),
      toggleSplit: () => setSession((prev) => ({ ...prev, splitOpen: !prev.splitOpen })),
      toggleBottom: () => setSession((prev) => ({ ...prev, bottomOpen: !prev.bottomOpen })),
      setBottomTab: (tab) => setSession((prev) => ({ ...prev, bottomTab: tab })),
      openBottomPanel: (tab) =>
        setSession((prev) => ({ ...prev, bottomOpen: true, bottomTab: tab })),
      toggleSidebar: () => setSession((prev) => ({ ...prev, sidebarOpen: !prev.sidebarOpen })),
      dataVersion,
      bumpDataVersion: () => setDataVersion((value) => value + 1),
    }),
    [workspaceId, projectId, session, tabs, dataVersion],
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
