"use client";

import { useCallback, useEffect, useState } from "react";
import type { ArtifactDto, ArtifactSummaryDto } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";

/** 3.1.1: artifact list + create for one project. Content edits come in 3.1.4. */
export function useArtifacts(projectId: string) {
  const [artifacts, setArtifacts] = useState<ArtifactSummaryDto[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const rows = await apiFetch<ArtifactSummaryDto[] | null>(`/projects/${projectId}/artifacts`);
      setArtifacts(rows ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load artifacts");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const createArtifact = useCallback(
    async (title: string, content: string): Promise<boolean> => {
      if (!projectId || !title.trim()) return false;
      try {
        await apiFetch<ArtifactDto>(`/projects/${projectId}/artifacts`, {
          method: "POST",
          body: JSON.stringify({
            type: "DOCUMENT",
            title: title.trim(),
            contentFormat: "TEXT",
            content,
          }),
        });
        await load();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Create failed");
        return false;
      }
    },
    [load, projectId],
  );

  return { artifacts, error, load, createArtifact };
}
