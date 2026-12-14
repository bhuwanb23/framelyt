"use client";

import { useCallback, useEffect, useState } from "react";
import type { WorkspaceDto } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";

/** 3.1.2: workspace list for the top-bar selector. Switching navigates. */
export function useWorkspaces() {
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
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

  return { workspaces, error, loading, load };
}
