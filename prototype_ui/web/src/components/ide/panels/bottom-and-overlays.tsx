"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Command,
  RefreshCw,
  Search,
  Terminal,
  X,
  ArrowRight,
  Keyboard,
} from "lucide-react";
import { FEATURE_SECTIONS, type IdeTab, type ProjectBundle } from "@/lib/types";

export function BottomPanel({
  bundle,
  activeTab,
  setActiveTab,
  onClose,
  onRefresh,
}: {
  bundle: ProjectBundle;
  activeTab: "agent" | "jobs" | "activity" | "diagnostics";
  setActiveTab: (t: "agent" | "jobs" | "activity" | "diagnostics") => void;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const mapKind: Record<typeof activeTab, string> = {
    agent: "AGENT",
    jobs: "JOB",
    activity: "ACTIVITY",
    diagnostics: "DIAGNOSTIC",
  };
  const rows = bundle.activityLogs.filter((l) => l.kind === mapKind[activeTab]);

  return (
    <div
      className="flex h-44 shrink-0 flex-col border-t"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-1.5 text-xs"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-1">
          {(
            [
              ["agent", "Agent logs"],
              ["jobs", "Background jobs"],
              ["activity", "Activity history"],
              ["diagnostics", "Diagnostics"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setActiveTab(k)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                activeTab === k
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                  : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onRefresh}
            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="Close Bottom Panel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-2 font-mono text-[11px] space-y-1.5">
        {rows.length === 0 ? (
          <p className="text-zinc-400">No entries recorded for this channel yet.</p>
        ) : (
          rows.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1.5"
              style={{ backgroundColor: "var(--bg-canvas)" }}
            >
              <div className="flex items-center gap-2">
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {r.status}
                </span>
                <span className="font-semibold">{r.actor}</span>
                <span className="text-zinc-600 dark:text-zinc-300">{r.action}</span>
              </div>
              <span className="text-zinc-400">{r.detail}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function StatusBar({
  apiOk,
  jobsCount,
  onOpenBottom,
}: {
  apiOk: boolean;
  jobsCount: number;
  onOpenBottom: (tab: "jobs" | "diagnostics") => void;
}) {
  return (
    <footer
      className="flex h-7 shrink-0 items-center justify-between border-t px-4 text-[11px] text-zinc-500 select-none"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="flex items-center gap-4">
        <button
          onClick={() => onOpenBottom("diagnostics")}
          className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white"
        >
          <span className={`h-2 w-2 rounded-full ${apiOk ? "bg-emerald-500" : "bg-rose-500"}`} />
          API: {apiOk ? "ok" : "degraded"} • queue: worker
        </button>

        <button
          onClick={() => onOpenBottom("jobs")}
          className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white"
        >
          <Activity className="h-3 w-3" />
          jobs: {jobsCount}
        </button>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden sm:inline font-mono text-[10px]">
          Ctrl+K Commands • Ctrl+Shift+F Search
        </span>
        <span className="font-semibold text-zinc-400">Framelyt shell</span>
      </div>
    </footer>
  );
}

export function CommandPalette({
  open,
  onClose,
  bundle,
  onOpenTab,
  onFocusChat,
}: {
  open: boolean;
  onClose: () => void;
  bundle: ProjectBundle;
  onOpenTab: (tab: IdeTab) => void;
  onFocusChat: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  if (!open) return null;

  const commands = [
    ...FEATURE_SECTIONS.map((sec) => ({
      id: `cmd-sec-${sec}`,
      label: `Open Studio: ${sec}`,
      group: "Studios",
      run: () =>
        onOpenTab({
          id: `section:${sec}`,
          kind: "section",
          title: sec,
          section: sec,
        }),
    })),
    ...bundle.artifacts.map((a) => ({
      id: `cmd-art-${a.id}`,
      label: `Open Artifact: ${a.title}`,
      group: a.type,
      run: () =>
        onOpenTab({
          id: `artifact:${a.id}`,
          kind: "artifact",
          title: a.title,
          resourceId: a.id,
        }),
    })),
    ...bundle.entities.map((e) => ({
      id: `cmd-ent-${e.id}`,
      label: `Inspect ${e.kind}: ${e.title}`,
      group: "Product Brain",
      run: () =>
        onOpenTab({
          id: `entity:${e.id}`,
          kind: "entity",
          title: e.title,
          resourceId: e.id,
        }),
    })),
    ...bundle.workspaceProjects.map((p) => ({
      id: `cmd-proj-${p.id}`,
      label: `Switch Project: ${p.name}`,
      group: "Projects",
      run: () => router.push(`/workspace/${bundle.workspace.id}/projects/${p.id}`),
    })),
    {
      id: "cmd-focus-chat",
      label: "Focus AI Assistant Composer",
      group: "AI Copilot",
      run: onFocusChat,
    },
  ].filter((c) => !query.trim() || c.label.toLowerCase().includes(query.toLowerCase()));

  const safeIdx = Math.min(activeIdx, Math.max(0, commands.length - 1));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-24 px-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="float-card w-full max-w-xl overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-2.5 border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Command className="h-4 w-4 text-zinc-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(commands.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && commands[safeIdx]) {
                commands[safeIdx].run();
                onClose();
              }
            }}
            aria-activedescendant={commands[safeIdx]?.id}
            placeholder="Type a command or search studios, artifacts, entities..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button onClick={onClose} className="text-xs text-zinc-400">
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5" role="listbox">
          {commands.map((cmd, idx) => (
            <button
              key={cmd.id}
              id={cmd.id}
              role="option"
              aria-selected={idx === safeIdx}
              onClick={() => {
                cmd.run();
                onClose();
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                idx === safeIdx
                  ? "bg-rose-50 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-white"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-800/50"
              }`}
            >
              <span className="truncate">{cmd.label}</span>
              <span className="ml-2 shrink-0 rounded bg-zinc-200/70 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300">
                {cmd.group}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface SearchHit {
  id: string;
  kind: string;
  subType: string;
  title: string;
  snippet: string;
  projectId: number;
  workspaceId: number;
  projectName: string;
  tabId: string;
}

export function GlobalSearchModal({
  open,
  onClose,
  currentProjectId,
  onOpenTab,
}: {
  open: boolean;
  onClose: () => void;
  currentProjectId: number;
  onOpenTab: (tab: IdeTab) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [selectedHit, setSelectedHit] = useState<SearchHit | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch(`/api/search?q=${encodeURIComponent(query)}`)
      .then((r) => r.json())
      .then((d) => {
        setHits(d.hits ?? []);
        if (d.hits?.[0]) setSelectedHit(d.hits[0]);
      });
  }, [open, query]);

  if (!open) return null;

  const jumpToHit = (hit: SearchHit) => {
    if (hit.projectId === currentProjectId) {
      if (hit.tabId.startsWith("artifact:")) {
        onOpenTab({
          id: hit.tabId,
          kind: "artifact",
          title: hit.title,
          resourceId: Number(hit.tabId.split(":")[1]),
        });
      } else if (hit.tabId.startsWith("entity:")) {
        onOpenTab({
          id: hit.tabId,
          kind: "entity",
          title: hit.title,
          resourceId: Number(hit.tabId.split(":")[1]),
        });
      }
    } else {
      router.push(
        `/workspace/${hit.workspaceId}/projects/${hit.projectId}?tab=${encodeURIComponent(
          hit.tabId,
        )}`,
      );
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-20 px-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="float-card w-full max-w-3xl overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-2.5 border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Global workspace search across projects, artifacts, and knowledge..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button onClick={onClose} className="text-xs text-zinc-400">
            ESC
          </button>
        </div>

        <div className="grid h-80 grid-cols-1 md:grid-cols-2">
          <div
            className="overflow-y-auto border-r p-2 space-y-1"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {hits.map((h) => (
              <button
                key={h.id}
                onClick={() => setSelectedHit(h)}
                onDoubleClick={() => jumpToHit(h)}
                className={`w-full rounded-xl p-2.5 text-left text-xs transition ${
                  selectedHit?.id === h.id
                    ? "bg-indigo-50 dark:bg-indigo-950/50"
                    : "hover:bg-zinc-100 dark:hover:bg-zinc-800/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold line-clamp-1">{h.title}</span>
                  <span className="ml-2 text-[10px] text-zinc-400">{h.subType}</span>
                </div>
                <p className="mt-0.5 text-[10px] text-zinc-500">{h.projectName}</p>
              </button>
            ))}
          </div>

          <div className="hidden md:flex flex-col justify-between p-4 text-xs">
            {selectedHit ? (
              <>
                <div>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold dark:bg-zinc-800">
                    {selectedHit.kind} • {selectedHit.projectName}
                  </span>
                  <h3 className="mt-2 text-base font-semibold">{selectedHit.title}</h3>
                  <p className="mt-2 whitespace-pre-wrap text-zinc-600 dark:text-zinc-300">
                    {selectedHit.snippet || "No excerpt available."}
                  </p>
                </div>
                <button
                  onClick={() => jumpToHit(selectedHit)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 py-2 font-semibold text-white dark:bg-white dark:text-zinc-900"
                >
                  Open in IDE <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <p className="text-zinc-400">Select a search hit to preview.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const list = [
    ["Ctrl / Cmd + K", "Open Command Palette"],
    ["Ctrl + Shift + F", "Global Workspace Search"],
    ["Ctrl + B", "Toggle Left Sidebar"],
    ["Ctrl + J", "Toggle AI Assistant Dock"],
    ["Ctrl + W", "Close Active Tab"],
    ["Alt + 1…9", "Switch Open Tab"],
    ["Alt + C", "Focus Comment Composer"],
    ["Alt + R", "Open Review Inbox"],
    ["Esc", "Close Active Dialog"],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="float-card w-full max-w-md rounded-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-500" />
            <h3 className="text-sm font-semibold">IDE Keyboard Shortcuts</h3>
          </div>
          <button onClick={onClose}>
            <X className="h-4 w-4 text-zinc-400" />
          </button>
        </div>
        <div className="mt-4 space-y-2 text-xs">
          {list.map(([k, desc]) => (
            <div
              key={k}
              className="flex items-center justify-between border-b pb-1.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span className="text-zinc-600 dark:text-zinc-300">{desc}</span>
              <kbd className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold dark:bg-zinc-800">
                {k}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UnsavedDialog({
  tabTitle,
  onSaveAndClose,
  onDiscardAndClose,
  onCancel,
}: {
  tabTitle: string | null;
  onSaveAndClose: () => void;
  onDiscardAndClose: () => void;
  onCancel: () => void;
}) {
  if (!tabTitle) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4 backdrop-blur-xs">
      <div className="float-card w-full max-w-sm rounded-2xl p-6 text-xs">
        <h3 className="text-sm font-semibold">Unsaved changes</h3>
        <p className="mt-1.5 text-zinc-500">
          &ldquo;{tabTitle}&rdquo; has unsaved edits. Save before closing this tab?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-xl border px-3 py-1.5 font-semibold"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            Cancel
          </button>
          <button
            onClick={onDiscardAndClose}
            className="rounded-xl border px-3 py-1.5 font-semibold text-rose-600"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            Discard and close
          </button>
          <button
            onClick={onSaveAndClose}
            className="rounded-xl bg-zinc-900 px-3 py-1.5 font-semibold text-white dark:bg-white dark:text-zinc-900"
          >
            Save and close
          </button>
        </div>
      </div>
    </div>
  );
}
