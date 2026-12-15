"use client";

import { useCallback, useEffect, useState } from "react";
import { useIde } from "../state/ide-context";
import type { ProductEntityDto, ProductEntityType } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";

/** 3.1.1: Product Brain entities for one project. Backend enforces scope. */
export function useBrain(projectId: string) {
  const ide = useIde();
  const [entities, setEntities] = useState<ProductEntityDto[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const rows = await apiFetch<ProductEntityDto[] | null>(
        `/projects/${projectId}/entities?includeArchived=true`,
      );
      setEntities(rows ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Product Brain");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [ide.dataVersion, load]);

  const createEntity = useCallback(
    async (type: ProductEntityType, title: string, detail: string): Promise<boolean> => {
      if (!projectId || !title.trim()) return false;
      const text = detail.trim() || title.trim();
      const payload: Record<string, string> =
        type === "METRIC"
          ? { metricName: title.trim(), definition: text }
          : type === "GOAL"
            ? { outcome: text }
            : type === "REQUIREMENT"
              ? { statement: text }
              : type === "FEATURE"
                ? { capability: text }
                : type === "ASSUMPTION"
                  ? { belief: text }
                  : type === "RISK"
                    ? { riskStatement: text }
                    : type === "OPPORTUNITY"
                      ? { problem: text }
                      : { evidenceSummary: text };
      try {
        await apiFetch<ProductEntityDto>(`/projects/${projectId}/entities`, {
          method: "POST",
          body: JSON.stringify({ type, title: title.trim(), payload }),
        });
        ide.bumpDataVersion();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Create failed");
        return false;
      }
    },
    [ide, load, projectId],
  );

  const rename = useCallback(
    async (entityId: string, title: string, expectedVersion: number): Promise<boolean> => {
      try {
        await apiFetch<ProductEntityDto>(`/entities/${entityId}`, {
          method: "PATCH",
          body: JSON.stringify({ title, expectedVersion }),
        });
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

  const archive = useCallback(
    async (entityId: string): Promise<boolean> => {
      try {
        await apiFetch<ProductEntityDto>(`/entities/${entityId}/archive`, {
          method: "POST",
          body: JSON.stringify({}),
        });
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
    async (entityId: string): Promise<boolean> => {
      try {
        await apiFetch<ProductEntityDto>(`/entities/${entityId}/restore`, {
          method: "POST",
          body: JSON.stringify({}),
        });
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

  return { entities, error, load, createEntity, rename, archive, restore };
}
