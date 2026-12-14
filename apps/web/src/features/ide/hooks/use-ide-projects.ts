"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProjectDto, ProjectStatus } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";

export type { ProjectDto, ProjectStatus };

/** 3.1.1: project list + writes for one workspace. Used by the IDE shell. */
export function useProjects(workspaceId: string) {
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const rows = await apiFetch<ProjectDto[]>(
        `/workspaces/${workspaceId}/projects?includeArchived=true`,
      );
      setProjects(rows);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load projects");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const createProject = useCallback(
    async (name: string): Promise<boolean> => {
      try {
        await apiFetch<ProjectDto>(`/workspaces/${workspaceId}/projects`, {
          method: "POST",
          body: JSON.stringify({ name }),
        });
        await load();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Create failed");
        return false;
      }
    },
    [load, workspaceId],
  );

  const setProjectStatus = useCallback(
    async (project: ProjectDto, status: ProjectStatus): Promise<void> => {
      try {
        await apiFetch<ProjectDto>(`/projects/${project.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status, expectedUpdatedAt: project.updatedAt }),
        });
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Update failed");
        await load();
      }
    },
    [load],
  );

  const archiveProject = useCallback(
    async (project: ProjectDto): Promise<void> => {
      try {
        await apiFetch<ProjectDto>(`/projects/${project.id}/archive`, { method: "POST" });
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Archive failed");
      }
    },
    [load],
  );

  const restoreProject = useCallback(
    async (project: ProjectDto): Promise<void> => {
      try {
        await apiFetch<ProjectDto>(`/projects/${project.id}/restore`, { method: "POST" });
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Restore failed");
      }
    },
    [load],
  );

  return {
    projects,
    error,
    loading,
    load,
    createProject,
    setProjectStatus,
    archiveProject,
    restoreProject,
  };
}
