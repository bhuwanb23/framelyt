"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bell,
  Bot,
  ChevronRight,
  Columns2,
  Command,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Pin,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "@/components/site-chrome";
import type { FeatureSection, IdeTab, ProjectBundle } from "@/lib/types";
import { OverviewStudio } from "./studios/overview-studio";
import { ResearchStudio } from "./studios/research-studio";
import { IdeationStudio } from "./studios/ideation-studio";
import { CanvasStudio } from "./studios/canvas-studio";
import { DocumentEditor } from "./studios/document-editor";
import { RequirementsStudio } from "./studios/requirements-studio";
import { RoadmapsStudio } from "./studios/roadmaps-studio";
import { TasksStudio } from "./studios/tasks-studio";
import { GraphStudio } from "./studios/graph-studio";
import {
  AnalyticsStudio,
  DecisionsStudio,
  EntityPreview,
  StrategyStudio,
} from "./studios/strategy-decisions-analytics";
import { LeftSidebar } from "./panels/left-sidebar";
import { RightAiDock } from "./panels/right-ai-dock";
import {
  BottomPanel,
  CommandPalette,
  GlobalSearchModal,
  ShortcutsDialog,
  StatusBar,
  UnsavedDialog,
} from "./panels/bottom-and-overlays";

interface Props {
  initialBundle: ProjectBundle;
}

export function IdeShell({ initialBundle }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, toggleTheme } = useTheme();

  const [bundle, setBundle] = useState<ProjectBundle>(initialBundle);
  const [tabs, setTabs] = useState<IdeTab[]>([
    {
      id: "section:Overview",
      kind: "section",
      title: "Overview",
      section: "Overview",
      pinned: true,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>("section:Overview");
  const [prevArtifactTabId, setPrevArtifactTabId] = useState<string | null>(null);
  const [splitPane, setSplitPane] = useState(false);

  const [showSidebar, setShowSidebar] = useState(true);
  const [showAiDock, setShowAiDock] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [showBottom, setShowBottom] = useState(false);
  const [bottomTab, setBottomTab] = useState<"agent" | "jobs" | "activity" | "diagnostics">(
    "activity",
  );

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unsavedCloseId, setUnsavedCloseId] = useState<string | null>(null);
  const [collabSubView, setCollabSubView] = useState<"stack" | "inbox">("stack");
  const [dragTabId, setDragTabId] = useState<string | null>(null);

  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const reloadBundle = useCallback(async () => {
    const res = await fetch(
      `/api/projects/${bundle.project.id}?workspaceId=${bundle.workspace.id}`,
    );
    if (res.ok) {
      const next = (await res.json()) as ProjectBundle;
      setBundle(next);
    }
  }, [bundle.project.id, bundle.workspace.id]);

  const handleAction = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await fetch(`/api/projects/${bundle.project.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        await reloadBundle();
      }
      return data;
    },
    [bundle.project.id, reloadBundle],
  );

  const handleWorkspaceAction = useCallback(
    async (payload: Record<string, unknown>) => {
      const method = payload.action === "updateSettings" ? "PATCH" : "POST";
      const res = await fetch(`/api/workspaces/${bundle.workspace.id}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        await reloadBundle();
      }
      return data;
    },
    [bundle.workspace.id, reloadBundle],
  );

  const openTab = useCallback(
    (tab: IdeTab) => {
      setTabs((prev) => {
        if (prev.some((t) => t.id === tab.id)) return prev;
        return [...prev, tab];
      });
      const current = tabs.find((t) => t.id === activeTabId);
      if (current?.kind === "artifact" && current.id !== tab.id) {
        setPrevArtifactTabId(current.id);
      }
      setActiveTabId(tab.id);
    },
    [activeTabId, tabs],
  );

  // Deep-link ?tab=... or ?prompt=... support
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const promptParam = searchParams.get("prompt");
    if (tabParam) {
      if (tabParam.startsWith("section:")) {
        const sec = tabParam.split(":")[1] as FeatureSection;
        openTab({ id: tabParam, kind: "section", title: sec, section: sec });
      } else if (tabParam.startsWith("artifact:")) {
        const id = Number(tabParam.split(":")[1]);
        const art = bundle.artifacts.find((a) => a.id === id);
        if (art) {
          openTab({ id: tabParam, kind: "artifact", title: art.title, resourceId: id });
        }
      } else if (tabParam.startsWith("entity:")) {
        const id = Number(tabParam.split(":")[1]);
        const ent = bundle.entities.find((e) => e.id === id);
        if (ent) {
          openTab({ id: tabParam, kind: "entity", title: ent.title, resourceId: id });
        }
      }
    }
    if (promptParam) {
      setShowAiDock(true);
      handleAction({
        action: "sendChatMessage",
        threadId: bundle.chatThreads[0]?.id,
        content: promptParam,
      });
    }
  }, []);

  // Global IDE Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (mod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setShowSidebar((v) => !v);
      } else if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setShowAiDock((v) => !v);
      } else if (mod && e.key.toLowerCase() === "w") {
        e.preventDefault();
        if (activeTabId) attemptCloseTab(activeTabId);
      } else if (e.altKey && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (tabs[idx]) setActiveTabId(tabs[idx].id);
      } else if (e.altKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        setShowSidebar(true);
        commentInputRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        setShowSidebar(true);
        setCollabSubView("inbox");
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTabId, tabs]);

  const setTabDirty = (tabId: string, dirty: boolean) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, dirty } : t)));
  };

  const closeTabImmediate = (tabId: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1]?.id ?? "");
      }
      return next;
    });
  };

  const attemptCloseTab = (tabId: string) => {
    const t = tabs.find((x) => x.id === tabId);
    if (t?.dirty) {
      setUnsavedCloseId(tabId);
    } else {
      closeTabImmediate(tabId);
    }
  };

  const resetLayout = () => {
    setFullscreen(false);
    setShowSidebar(true);
    setShowAiDock(true);
    setShowBottom(false);
    setSplitPane(false);
  };

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const pendingApprovalsCount = bundle.approvals.filter((a) => a.status === "PENDING").length;
  const splitArtifactTab =
    tabs.find((t) => t.id === prevArtifactTabId && t.kind === "artifact") ??
    tabs.find((t) => t.kind === "artifact" && t.id !== activeTabId) ??
    null;

  const isDocTab =
    activeTab?.kind === "artifact" &&
    bundle.artifacts.find((a) => a.id === activeTab.resourceId)?.type === "DOCUMENT";

  const renderSectionStudio = (sec: FeatureSection) => {
    switch (sec) {
      case "Overview":
        return (
          <OverviewStudio
            bundle={bundle}
            onAction={handleAction}
            onOpenTab={openTab}
            onRunPrompt={async (p) => {
              setShowAiDock(true);
              await handleAction({
                action: "sendChatMessage",
                threadId: bundle.chatThreads[0]?.id,
                content: p,
              });
            }}
          />
        );
      case "Research":
        return <ResearchStudio bundle={bundle} onAction={handleAction} />;
      case "Ideation":
        return <IdeationStudio bundle={bundle} onAction={handleAction} />;
      case "Canvas": {
        const canvasArt =
          bundle.artifacts.find((a) => a.type === "CANVAS" || a.type === "DIAGRAM") ??
          bundle.artifacts[0];
        return canvasArt ? (
          <CanvasStudio artifact={canvasArt} onAction={handleAction} />
        ) : (
          <div className="p-8 text-sm text-zinc-500">Create a canvas in Explorer.</div>
        );
      }
      case "Documents": {
        const docArt = bundle.artifacts.find((a) => a.type === "DOCUMENT") ?? bundle.artifacts[0];
        return docArt ? (
          <DocumentEditor artifact={docArt} onAction={handleAction} onOpenTab={openTab} />
        ) : (
          <div className="p-8 text-sm text-zinc-500">Create a document in Explorer.</div>
        );
      }
      case "Strategy":
        return <StrategyStudio bundle={bundle} onAction={handleAction} onOpenTab={openTab} />;
      case "Requirements":
        return <RequirementsStudio bundle={bundle} onAction={handleAction} />;
      case "Roadmaps":
        return <RoadmapsStudio bundle={bundle} onAction={handleAction} />;
      case "Tasks":
        return <TasksStudio bundle={bundle} onAction={handleAction} />;
      case "Decisions":
        return <DecisionsStudio bundle={bundle} onAction={handleAction} onOpenTab={openTab} />;
      case "Analytics":
        return <AnalyticsStudio bundle={bundle} onAction={handleAction} onOpenTab={openTab} />;
      case "Graph":
        return <GraphStudio bundle={bundle} onAction={handleAction} />;
    }
  };

  return (
    <div
      className="flex h-dvh w-screen flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* TopBar */}
      <header
        className="flex h-12 shrink-0 items-center justify-between gap-3 border-b px-3 text-xs"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {/* Left: Brand, Selectors, Breadcrumb */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-zinc-900 to-zinc-700 text-white dark:from-rose-300 dark:to-indigo-300 dark:text-zinc-950"
            title="Framelyt Home"
          >
            <Sparkles className="h-3.5 w-3.5" />
          </Link>

          <select
            aria-label="Workspace selector"
            value={bundle.workspace.id}
            onChange={(e) => router.push(`/workspace/${e.target.value}`)}
            className="hidden sm:block rounded-lg border px-2 py-1 text-xs font-semibold outline-none"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
            }}
          >
            {bundle.workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Project selector"
            value={bundle.project.id}
            onChange={(e) =>
              router.push(`/workspace/${bundle.workspace.id}/projects/${e.target.value}`)
            }
            className="rounded-lg border px-2 py-1 text-xs font-semibold outline-none"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
            }}
          >
            {bundle.workspaceProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {/* Breadcrumb */}
          <nav className="hidden lg:flex items-center gap-1 text-zinc-400 truncate">
            <Link
              href={`/workspace/${bundle.workspace.id}`}
              className="hover:text-zinc-900 dark:hover:text-white"
            >
              {bundle.workspace.name}
            </Link>
            <ChevronRight className="h-3 w-3" />
            <span className="text-zinc-600 dark:text-zinc-300">{bundle.project.name}</span>
            {isDocTab && (
              <>
                <ChevronRight className="h-3 w-3" />
                <span>Documents</span>
              </>
            )}
            {activeTab && (
              <>
                <ChevronRight className="h-3 w-3" />
                <span className="font-semibold text-zinc-900 dark:text-white truncate max-w-[160px]">
                  {activeTab.title}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Center: TETON Command Trigger */}
        <button
          onClick={() => setPaletteOpen(true)}
          className="hidden md:flex w-64 items-center justify-between rounded-xl border px-3 py-1.5 text-zinc-400 transition hover:border-zinc-400"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          <span className="flex items-center gap-1.5 text-[11px]">
            <Sparkles className="h-3 w-3 text-rose-400" />
            Ask or type a command
          </span>
          <kbd className="rounded bg-zinc-200/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            ⌘K
          </kbd>
        </button>

        {/* Right: Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Global Search (Ctrl+Shift+F)"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Search</span>
          </button>

          <button
            onClick={() => setPaletteOpen(true)}
            className="inline-flex md:hidden items-center gap-1 rounded-lg border px-2 py-1"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Command Palette (Ctrl+K)"
          >
            <Command className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={() => {
              setShowBottom(true);
              setBottomTab("activity");
            }}
            className="relative inline-flex items-center gap-1 rounded-lg border px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Pending Approvals"
          >
            <Bell className="h-3.5 w-3.5" />
            {pendingApprovalsCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                {pendingApprovalsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setShowSidebar((v) => !v)}
            className={`rounded-lg border p-1.5 ${
              showSidebar ? "bg-rose-50 dark:bg-zinc-800" : ""
            }`}
            style={{ borderColor: "var(--border-subtle)" }}
            title="Toggle Sidebar (Ctrl+B)"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={() => setShowAiDock((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
              showAiDock ? "bg-rose-50 font-semibold dark:bg-zinc-800" : ""
            }`}
            style={{ borderColor: "var(--border-subtle)" }}
            title="Toggle AI Dock (Ctrl+J)"
          >
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">AI</span>
          </button>

          <button
            onClick={() => setFullscreen((f) => !f)}
            className="rounded-lg border p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Fullscreen Focus"
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            onClick={resetLayout}
            className="hidden sm:block rounded-lg border p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Reset Layout"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={toggleTheme}
            className="rounded-lg border p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Toggle Light / Dark"
          >
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-amber-300" />
            )}
          </button>

          {/* Profile Menu */}
          <div className="relative">
            <button
              onClick={() => setProfileOpen((o) => !o)}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-rose-300 to-indigo-300 text-[11px] font-bold text-zinc-900"
              title="Profile Menu"
            >
              AL
            </button>
            {profileOpen && (
              <div className="float-card absolute right-0 top-9 z-40 w-52 rounded-2xl p-2 text-xs">
                <div
                  className="border-b px-2.5 py-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <p className="font-semibold">Allison Lipshutz</p>
                  <p className="text-[11px] text-zinc-400">allison@framelyt.ai</p>
                </div>
                <button
                  onClick={() => {
                    setShortcutsOpen(true);
                    setProfileOpen(false);
                  }}
                  className="mt-1 block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Keyboard shortcuts
                </button>
                <Link
                  href="/settings"
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Workspace settings
                </Link>
                <button
                  onClick={async () => {
                    await fetch("/api/auth", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "logout" }),
                    });
                    router.push("/login");
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main 3-Pane IDE Body */}
      <div className="flex flex-1 min-h-0">
        {!fullscreen && showSidebar && (
          <LeftSidebar
            bundle={bundle}
            activeTab={activeTab}
            onOpenTab={openTab}
            onAction={handleAction}
            onWorkspaceAction={handleWorkspaceAction}
            commentInputRef={commentInputRef}
            collabSubView={collabSubView}
            setCollabSubView={setCollabSubView}
          />
        )}

        {/* Center TabBar + EditorArea + BottomPanel */}
        <div className="flex flex-1 flex-col min-w-0 min-h-0">
          {/* TabBar */}
          <div
            className="flex h-10 shrink-0 items-center justify-between border-b px-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-subtle)",
            }}
          >
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <div
                    key={tab.id}
                    draggable
                    onDragStart={() => setDragTabId(tab.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (!dragTabId || dragTabId === tab.id) return;
                      setTabs((prev) => {
                        const fromIdx = prev.findIndex((t) => t.id === dragTabId);
                        const toIdx = prev.findIndex((t) => t.id === tab.id);
                        if (fromIdx < 0 || toIdx < 0) return prev;
                        const copy = [...prev];
                        const [moved] = copy.splice(fromIdx, 1);
                        copy.splice(toIdx, 0, moved);
                        return copy;
                      });
                      setDragTabId(null);
                    }}
                    onClick={() => setActiveTabId(tab.id)}
                    className={`group flex h-8 max-w-[190px] cursor-pointer items-center gap-1.5 rounded-t-xl border border-b-0 px-3 text-xs transition ${
                      isActive ? "font-semibold shadow-xs" : "opacity-75 hover:opacity-100"
                    }`}
                    style={{
                      backgroundColor: isActive ? "var(--bg-surface)" : "transparent",
                      borderColor: isActive ? "var(--border-subtle)" : "transparent",
                    }}
                  >
                    {tab.dirty && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                        title="Unsaved changes"
                      />
                    )}
                    <span className="truncate">{tab.title}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabs((prev) =>
                          prev.map((t) => (t.id === tab.id ? { ...t, pinned: !t.pinned } : t)),
                        );
                      }}
                      title={tab.pinned ? "Unpin tab" : "Pin tab"}
                      className={`rounded p-0.5 ${
                        tab.pinned ? "text-indigo-500" : "opacity-0 group-hover:opacity-70"
                      }`}
                    >
                      <Pin className="h-2.5 w-2.5" />
                    </button>
                    {!tab.pinned && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          attemptCloseTab(tab.id);
                        }}
                        title="Close tab"
                        className="rounded p-0.5 opacity-60 hover:bg-zinc-200 hover:opacity-100 dark:hover:bg-zinc-700"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-1 pl-2">
              <button
                onClick={() => setSplitPane((s) => !s)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
                  splitPane
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                    : "text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                }`}
                title="Toggle Split Pane (artifact tabs)"
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Split</span>
              </button>
            </div>
          </div>

          {/* EditorArea + Optional Split Pane */}
          <div className="flex flex-1 min-h-0">
            <div className="relative flex-1 min-w-0 min-h-0">
              {tabs.length === 0 || !activeTab ? (
                <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                  <p className="text-base font-semibold">No tab open</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Select any Studio or artifact from the left sidebar/explorer, or press Ctrl+K.
                  </p>
                </div>
              ) : (
                <>
                  {/* Keep artifact tabs mounted while inactive so unsaved text survives switching */}
                  {tabs
                    .filter((t) => t.kind === "artifact" && t.resourceId)
                    .map((t) => {
                      const art = bundle.artifacts.find((a) => a.id === t.resourceId);
                      if (!art) return null;
                      const visible = t.id === activeTabId;
                      return (
                        <div key={t.id} className={visible ? "h-full" : "hidden"}>
                          {art.type === "CANVAS" || art.type === "DIAGRAM" ? (
                            <CanvasStudio
                              artifact={art}
                              onAction={handleAction}
                              onDirtyChange={(d) => setTabDirty(t.id, d)}
                            />
                          ) : (
                            <DocumentEditor
                              artifact={art}
                              onAction={handleAction}
                              onDirtyChange={(d) => setTabDirty(t.id, d)}
                              onOpenTab={openTab}
                            />
                          )}
                        </div>
                      );
                    })}

                  {/* Active Section / Entity / Research tab */}
                  {activeTab.kind === "section" && activeTab.section && (
                    <div className="h-full">{renderSectionStudio(activeTab.section)}</div>
                  )}

                  {activeTab.kind === "entity" &&
                    activeTab.resourceId &&
                    (() => {
                      const ent = bundle.entities.find((e) => e.id === activeTab.resourceId);
                      return ent ? <EntityPreview entity={ent} onOpenTab={openTab} /> : null;
                    })()}

                  {activeTab.kind === "research" && (
                    <ResearchStudio
                      bundle={bundle}
                      initialSessionId={activeTab.resourceId}
                      onAction={handleAction}
                    />
                  )}
                </>
              )}
            </div>

            {/* Split Pane (artifact tabs only) */}
            {splitPane && (
              <div
                className="hidden lg:block w-1/2 border-l min-h-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                {splitArtifactTab && splitArtifactTab.resourceId ? (
                  (() => {
                    const art = bundle.artifacts.find((a) => a.id === splitArtifactTab.resourceId);
                    if (!art) return null;
                    return art.type === "CANVAS" || art.type === "DIAGRAM" ? (
                      <CanvasStudio artifact={art} onAction={handleAction} />
                    ) : (
                      <DocumentEditor artifact={art} onAction={handleAction} onOpenTab={openTab} />
                    );
                  })()
                ) : (
                  <div className="flex h-full items-center justify-center p-6 text-center text-xs text-zinc-400">
                    Open a second artifact tab from Explorer to compare side-by-side in Split Pane.
                  </div>
                )}
              </div>
            )}
          </div>

          {showBottom && (
            <BottomPanel
              bundle={bundle}
              activeTab={bottomTab}
              setActiveTab={setBottomTab}
              onClose={() => setShowBottom(false)}
              onRefresh={reloadBundle}
            />
          )}
        </div>

        {!fullscreen && showAiDock && (
          <RightAiDock
            bundle={bundle}
            onAction={handleAction}
            onWorkspaceAction={handleWorkspaceAction}
            chatInputRef={chatInputRef}
          />
        )}
      </div>

      {/* StatusBar */}
      <StatusBar
        apiOk={true}
        jobsCount={bundle.activityLogs.filter((l) => l.kind === "JOB").length}
        onOpenBottom={(tab) => {
          setShowBottom(true);
          setBottomTab(tab);
        }}
      />

      {/* Overlays & Dialogs */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        bundle={bundle}
        onOpenTab={openTab}
        onFocusChat={() => {
          setShowAiDock(true);
          setTimeout(() => chatInputRef.current?.focus(), 50);
        }}
      />

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        currentProjectId={bundle.project.id}
        onOpenTab={openTab}
      />

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <UnsavedDialog
        tabTitle={
          unsavedCloseId ? (tabs.find((t) => t.id === unsavedCloseId)?.title ?? null) : null
        }
        onCancel={() => setUnsavedCloseId(null)}
        onDiscardAndClose={() => {
          if (unsavedCloseId) closeTabImmediate(unsavedCloseId);
          setUnsavedCloseId(null);
        }}
        onSaveAndClose={async () => {
          if (unsavedCloseId) {
            setTabDirty(unsavedCloseId, false);
            closeTabImmediate(unsavedCloseId);
          }
          setUnsavedCloseId(null);
        }}
      />
    </div>
  );
}
