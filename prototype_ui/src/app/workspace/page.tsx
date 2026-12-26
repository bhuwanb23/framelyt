"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Check,
  FolderKanban,
  Pencil,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { WorkspaceRecord } from "@/lib/types";

export default function WorkspacesListPage() {
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState("");

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/workspaces");
    const data = await res.json();
    setWorkspaces(data.workspaces ?? []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName, description: newDesc }),
    });
    setNewName("");
    setNewDesc("");
    load();
  };

  const saveRename = async (id: number) => {
    if (!draftName.trim()) return;
    await fetch("/api/workspaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name: draftName }),
    });
    setEditingId(null);
    load();
  };

  const toggleArchive = async (ws: WorkspaceRecord) => {
    await fetch("/api/workspaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ws.id, archived: !ws.archived }),
    });
    load();
  };

  const visible = workspaces.filter((w) => (showArchived ? true : !w.archived));

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
            Framelyt Organization
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Your Workspaces</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Select a product workspace to manage projects, Product Brain, or launch the IDE.
          </p>
        </div>
        <button
          onClick={() => setShowArchived((s) => !s)}
          className="surface-card rounded-xl px-3.5 py-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {showArchived ? "Hide Archived" : "Show Archived"}
        </button>
      </div>

      {/* Create Workspace Card */}
      <form
        onSubmit={createWorkspace}
        className="surface-card mt-6 flex flex-wrap items-end gap-3 rounded-2xl p-4"
      >
        <div className="flex-1 min-w-[200px]">
          <label className="mb-1 block text-xs font-semibold text-zinc-500">
            New Workspace Name
          </label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g., Enterprise Copilot Platform"
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-zinc-400"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </div>
        <div className="flex-[1.4] min-w-[240px]">
          <label className="mb-1 block text-xs font-semibold text-zinc-500">Mission / Scope</label>
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Brief product mission or quarterly scope..."
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-zinc-400"
            style={{ borderColor: "var(--border-subtle)" }}
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
        >
          <Plus className="h-4 w-4" />
          Create Workspace
        </button>
      </form>

      {/* Workspace Grid */}
      {loading ? (
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="surface-card h-44 animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {visible.map((ws) => {
            const firstProj = ws.projects?.[0];
            return (
              <div
                key={ws.id}
                className={`surface-card flex flex-col justify-between rounded-2xl p-5 transition hover:shadow-md ${
                  ws.archived ? "opacity-65" : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-100 to-indigo-100 text-zinc-800 dark:from-rose-950 dark:to-indigo-950 dark:text-rose-200">
                        <FolderKanban className="h-5 w-5" />
                      </div>
                      {editingId === ws.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            className="rounded-lg border px-2 py-1 text-sm font-semibold outline-none"
                            style={{ borderColor: "var(--border-strong)" }}
                            autoFocus
                          />
                          <button
                            onClick={() => saveRename(ws.id)}
                            className="rounded-lg bg-emerald-600 p-1 text-white"
                            title="Save"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border p-1"
                            title="Cancel"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="text-base font-semibold">{ws.name}</h2>
                            {ws.archived && (
                              <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                                Archived
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400">/{ws.slug}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          setEditingId(ws.id);
                          setDraftName(ws.name);
                        }}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                        title="Rename workspace"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => toggleArchive(ws)}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                        title={ws.archived ? "Restore workspace" : "Archive workspace"}
                      >
                        {ws.archived ? (
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {ws.description || "Product workspace"}
                  </p>

                  {ws.projects && ws.projects.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {ws.projects.map((p) => (
                        <Link
                          key={p.id}
                          href={`/workspace/${ws.id}/projects/${p.id}`}
                          className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition hover:border-indigo-300 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <span className="font-mono text-zinc-400 mr-1">{p.key}</span>
                          {p.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="mt-5 flex items-center justify-between border-t pt-4"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <Link
                    href={`/workspace/${ws.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
                  >
                    Open Workspace Home
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {firstProj && (
                    <Link
                      href={`/workspace/${ws.id}/projects/${firstProj.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                    >
                      <Sparkles className="h-3 w-3" />
                      Launch IDE
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
