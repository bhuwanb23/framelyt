"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { WorkspaceDto } from "@onesource/shared";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

/**
 * Phase 2.1.5: real workspace list.
 * Create, rename, archive here. Projects live inside the workspace shell.
 */
export default function WorkspacePage(): JSX.Element {
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [newName, setNewName] = useState("");
  const [renameDraft, setRenameDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const rows = await apiFetch<WorkspaceDto[]>("/workspaces");
      setWorkspaces(rows);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workspaces");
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

  return (
    <section>
      <h1 className="text-2xl font-semibold">Workspaces</h1>

      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void createWorkspace();
        }}
      >
        <label className="sr-only" htmlFor="new-workspace">
          New workspace name
        </label>
        <input
          id="new-workspace"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="New workspace name"
          className="rounded border px-3 py-2"
        />
        <Button type="submit">Create workspace</Button>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      ) : null}
      {loading ? <p className="mt-4 text-sm">Loading workspaces…</p> : null}

      <ul className="mt-4 space-y-3">
        {workspaces.map((workspace) => (
          <li key={workspace.id} className="rounded border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <a className="font-medium underline" href={`/workspace/${workspace.id}`}>
                {workspace.name}
              </a>
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {workspace.role}
              </span>
              {workspace.archivedAt ? (
                <span className="text-xs font-semibold">Archived</span>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="sr-only" htmlFor={`rename-${workspace.id}`}>
                Rename {workspace.name}
              </label>
              <input
                id={`rename-${workspace.id}`}
                value={renameDraft[workspace.id] ?? ""}
                onChange={(event) =>
                  setRenameDraft((prev) => ({ ...prev, [workspace.id]: event.target.value }))
                }
                placeholder="New name"
                className="rounded border px-2 py-1 text-sm"
              />
              <Button onClick={() => void renameWorkspace(workspace)}>Rename</Button>
              {!workspace.archivedAt ? (
                <Button onClick={() => void archiveWorkspace(workspace)}>Archive</Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {!loading && workspaces.length === 0 ? (
        <p className="mt-4 text-sm">No workspaces yet. Create your first one above.</p>
      ) : null}
    </section>
  );
}
