"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { ChatMode, IdeSession } from "../types/ide";

/**
 * 3.1.1: IDE session state. UI state only.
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
    openTabIds: [],
    activeTabId: null,
    aiPanelOpen: true,
    chatMode: "Ask",
  });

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
    }),
    [workspaceId, projectId, session],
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
