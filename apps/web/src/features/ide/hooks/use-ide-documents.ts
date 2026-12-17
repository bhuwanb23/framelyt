"use client";

import { useCallback, useEffect, useState } from "react";
import type { DocumentSummaryDto } from "@onesource/shared";
import { useIde } from "../state/ide-context";
import { listDocuments } from "@/lib/api/documents";

/**
 * 3.4.3: document summaries for one project. The editor area uses this to
 * route artifacts that have a Document row to the rich-text editor.
 * Reloads on dataVersion bumps like the artifact list.
 */
export function useDocuments(projectId: string) {
  const ide = useIde();
  const [documents, setDocuments] = useState<DocumentSummaryDto[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async (): Promise<DocumentSummaryDto[]> => {
    if (!projectId) return [];
    try {
      const rows = await listDocuments(projectId);
      setDocuments(rows ?? []);
      setError("");
      return rows ?? [];
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load documents");
      return [];
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load, ide.dataVersion]);

  return { documents, error, load };
}
