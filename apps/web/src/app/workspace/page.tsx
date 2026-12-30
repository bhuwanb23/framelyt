"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import Link from "next/link";
import type { WorkspaceDto } from "@onesource/shared";
import { FolderOpen, Layers, Pencil, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AppFrame } from "@/components/workspace/app-frame";
import { WorkspaceGate } from "@/components/workspace/workspace-gate";
import { apiFetch, ApiError } from "@/lib/api-client";

/**
 * Phase 2.1.5: real workspace list. Create, rename, archive here.
 * Wave 2 redesign: prototype panel (KPI strip + team rows) inside the
 * shared AppFrame. All data is real — counts derive from the list itself
 * (WorkspaceDto carries no member/project counts).
 */
export default function WorkspacePage(): JSX.Element {
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [newName, setNewName] = useState("");
  const [renameDraft, setRenameDraft] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const rows = await apiFetch<WorkspaceDto[]>("/workspaces");
      setWorkspaces(rows);
      setError("");
      setUnauthorized(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUnauthorized(true);
      } else {
        setError(err instanceof Error ? err.message : "Could not load workspaces");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createWorkspace = async (): Promise<void> => {
    const name = newName.trim();
    if (!name) return;
    try {
      await apiFetch<WorkspaceDto>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setNewName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    }
  };

  const renameWorkspace = async (workspace: WorkspaceDto): Promise<void> => {
    const name = (renameDraft[workspace.id] ?? "").trim();
    if (!name || name === workspace.name) return;
    try {
      await apiFetch<WorkspaceDto>(`/workspaces/${workspace.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name, expectedUpdatedAt: workspace.updatedAt }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed");
      await load();
    }
  };

  const archiveWorkspace = async (workspace: WorkspaceDto): Promise<void> => {
    try {
      await apiFetch<WorkspaceDto>(`/workspaces/${workspace.id}/archive`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archive failed");
    }
  };

  const focusCreate = (): void => {
    const target = document.getElementById("new-workspace");
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    target?.focus({ preventScroll: true });
  };

  const activeCount = workspaces.filter((w) => !w.archivedAt).length;
  const visible = workspaces.filter((w) =>
    w.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const tileTints = [
    "bg-primary text-on-primary",
    "bg-secondary-container text-on-secondary-container",
    "bg-surface-container text-on-surface-variant",
  ];

  if (unauthorized) {
    return (
      <AppFrame onNewWorkspaceAction={focusCreate}>
        <div className="flex justify-center py-16">
          <WorkspaceGate variant="signin" />
        </div>
      </AppFrame>
    );
  }

  return (
    <AppFrame onNewWorkspaceAction={focusCreate}>
      <section className="flex flex-col gap-6 rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm md:p-8">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-on-surface">Workspace List</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Select an engineering environment to launch the Framelyt IDE shell.
          </p>
        </div>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2" aria-label="Workspace summary">
          <article className="flex items-center justify-between rounded-lg border border-outline-variant bg-surface-container-low p-6">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                Active Workspaces
              </span>
              <span className="font-headline text-display-md tabular-nums text-on-surface">
                {activeCount}
              </span>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-secondary-container text-on-secondary-container">
              <FolderOpen size={22} aria-hidden="true" />
            </span>
          </article>
          <article className="flex items-center justify-between rounded-lg border border-outline-variant bg-surface-container-low p-6">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase text-on-surface-variant">
                Total Workspaces
              </span>
              <span className="font-headline text-display-md tabular-nums text-on-surface">
                {workspaces.length}
              </span>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface">
              <Layers size={22} aria-hidden="true" />
            </span>
          </article>
        </section>

        <form
          className="flex flex-wrap items-center gap-3 rounded-lg border border-outline-variant bg-surface-container-low p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void createWorkspace();
          }}
        >
          <label
            htmlFor="new-workspace"
            className="shrink-0 font-label text-label-md text-on-surface"
          >
            New workspace name
          </label>
          <span className="min-w-48 flex-1">
            <Input
              id="new-workspace"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="New workspace name"
            />
          </span>
          <Button type="submit" className="shrink-0">
            Create workspace
          </Button>
        </form>

        {error ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="flex-1 font-body text-body-sm text-error">
              {error}
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        ) : null}

        <section className="flex flex-col gap-4" aria-label="Team workspaces">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-label text-label-sm uppercase text-on-surface-variant">
              Team Workspaces
            </h2>
            <div className="flex items-center gap-3">
              <span className="relative flex items-center">
                <label htmlFor="workspace-search-input" className="sr-only">
                  Filter workspaces
                </label>
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 text-on-surface-variant"
                  aria-hidden="true"
                />
                <Input
                  id="workspace-search-input"
                  type="search"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  placeholder="Filter workspaces…"
                  className="w-52 pl-9"
                />
              </span>
              <span className="whitespace-nowrap font-body text-body-sm tabular-nums text-on-surface-variant">
                {visible.length} environments
              </span>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col gap-2" role="status" aria-label="Loading workspaces">
              <div className="h-20 animate-pulse rounded-lg border border-outline-variant bg-surface-container-low" />
              <div className="h-20 animate-pulse rounded-lg border border-outline-variant bg-surface-container-low" />
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((workspace, index) => (
                <li
                  key={workspace.id}
                  className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 transition-colors duration-state-change ease-state-change hover:border-outline hover:bg-surface-container-low"
                >
                  <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-12">
                    <div className="flex min-w-0 items-center gap-2 md:col-span-4">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md font-headline text-label-lg ${tileTints[index % tileTints.length]}`}
                        aria-hidden="true"
                      >
                        {workspace.name.trim()[0]?.toUpperCase() ?? "W"}
                      </span>
                      <span className="flex min-w-0 items-center gap-2">
                        <Link
                          href={`/workspace/${workspace.id}`}
                          className="truncate font-body text-title-md text-on-surface hover:underline"
                        >
                          {workspace.name}
                        </Link>
                        <span
                          className={
                            workspace.role === "owner"
                              ? "shrink-0 rounded-sm bg-secondary-container px-2 py-0.5 font-label text-label-sm text-on-secondary-container"
                              : "shrink-0 rounded-sm bg-surface-container px-2 py-0.5 font-label text-label-sm text-on-surface-variant"
                          }
                        >
                          {workspace.role[0].toUpperCase() + workspace.role.slice(1)}
                        </span>
                      </span>
                    </div>
                    <p className="truncate font-body text-body-md text-on-surface-variant md:col-span-4">
                      Updated{" "}
                      {new Date(workspace.updatedAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                    <div className="flex items-center justify-between gap-4 md:col-span-4 md:justify-end">
                      {workspace.archivedAt ? (
                        <Badge variant="neutral">Archived</Badge>
                      ) : (
                        <Badge variant="success">Active</Badge>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant pt-3">
                    {editingId === workspace.id ? (
                      <>
                        <label className="sr-only" htmlFor={`rename-${workspace.id}`}>
                          Rename {workspace.name}
                        </label>
                        <Input
                          id={`rename-${workspace.id}`}
                          autoFocus
                          value={renameDraft[workspace.id] ?? ""}
                          onChange={(event) =>
                            setRenameDraft((prev) => ({
                              ...prev,
                              [workspace.id]: event.target.value,
                            }))
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void renameWorkspace(workspace);
                              setEditingId(null);
                            } else if (event.key === "Escape") {
                              setRenameDraft((prev) => ({
                                ...prev,
                                [workspace.id]: workspace.name,
                              }));
                              setEditingId(null);
                            }
                          }}
                          placeholder="New name"
                          className="w-44 py-1.5 text-body-sm"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void renameWorkspace(workspace);
                            setEditingId(null);
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setRenameDraft((prev) => ({
                              ...prev,
                              [workspace.id]: workspace.name,
                            }));
                            setEditingId(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Rename ${workspace.name}`}
                          onClick={() => {
                            setRenameDraft((prev) => ({
                              ...prev,
                              [workspace.id]: workspace.name,
                            }));
                            setEditingId(workspace.id);
                          }}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          Rename
                        </Button>
                        {!workspace.archivedAt ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void archiveWorkspace(workspace)}
                          >
                            Archive
                          </Button>
                        ) : null}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!loading && workspaces.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">
              No workspaces yet. Create your first one above.
            </p>
          ) : null}
          {!loading && workspaces.length > 0 && visible.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">
              No workspaces match your filter.
            </p>
          ) : null}
        </section>
      </section>
    </AppFrame>
  );
}
