"use client";

import { useCallback, useEffect, useState } from "react";
import { useIde } from "../state/ide-context";
import type { ArtifactDto, ArtifactSummaryDto } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";
import {
  archiveArtifact,
  duplicateArtifact,
  renameArtifact,
  restoreArtifact,
} from "@/lib/api/artifacts";

/** 3.1.1 + 3.1.3: artifact list + create for one project, plus explorer actions. */
export function useArtifacts(projectId: string) {
  // 3.1.3: outside the IDE (workspace route) this context exists too.
  // Inside the IDE, a data bump reloads every artifact list at once.
  const ide = useIde();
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
  }, [load, ide.dataVersion]);

  const createArtifact = useCallback(
    async (title: string, content: string): Promise<string | null> => {
      if (!projectId || !title.trim()) return null;
      try {
        const created = await apiFetch<ArtifactDto>(`/projects/${projectId}/artifacts`, {
          method: "POST",
          body: JSON.stringify({
            type: "DOCUMENT",
            title: title.trim(),
            contentFormat: "TEXT",
            content,
          }),
        });
        ide.bumpDataVersion();
        return created.id;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Create failed");
        return null;
      }
    },
    [ide, load, projectId],
  );

  const rename = useCallback(
    async (artifactId: string, title: string, expectedVersion: number): Promise<boolean> => {
      try {
        await renameArtifact(artifactId, title, expectedVersion);
        ide.bumpDataVersion();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Rename failed");
        ide.bumpDataVersion();
        return false;
      }
    },
    [ide],
  );

  const duplicate = useCallback(
    async (artifactId: string): Promise<string | null> => {
      try {
        const copy = await duplicateArtifact(artifactId);
        ide.bumpDataVersion();
        setError("");
        return copy.id;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Duplicate failed");
        return null;
      }
    },
    [ide, load],
  );

  const archive = useCallback(
    async (artifactId: string): Promise<boolean> => {
      try {
        await archiveArtifact(artifactId);
        ide.bumpDataVersion();
        setError("");
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Archive failed");
        return false;
      }
    },
    [ide, load],
  );

  const restore = useCallback(
    async (artifactId: string): Promise<boolean> => {
      try {
        await restoreArtifact(artifactId);
        ide.bumpDataVersion();
        setError("");
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Restore failed");
        return false;
      }
    },
    [ide, load],
  );

  return { artifacts, error, load, createArtifact, rename, duplicate, archive, restore };
}
