"use client";

import { useCallback, useEffect, useState } from "react";
import type { ApprovalDto } from "@onesource/shared";
import { apiFetch } from "@/lib/api-client";

/** 3.1.1: approval requests for one project (2.11 API). */
export function useApprovals(projectId: string) {
  const [approvals, setApprovals] = useState<ApprovalDto[]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!projectId) {
      setApprovals([]);
      return;
    }
    try {
      const rows = await apiFetch<ApprovalDto[]>(`/projects/${projectId}/approvals`);
      setApprovals(rows);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load approvals");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback(
    async (id: string, action: string): Promise<void> => {
      const item = approvals.find((a) => a.id === id);
      try {
        if (action === "approve") {
          await apiFetch(`/approvals/${id}/approve`, {
            method: "POST",
            body: JSON.stringify({
              expectedBaseVersion: item?.baseVersion ?? 1,
              ...(note.trim() ? { note: note.trim() } : {}),
            }),
          });
        } else if (action === "reject" || action === "request-revision" || action === "cancel") {
          await apiFetch(`/approvals/${id}/${action}`, {
            method: "POST",
            body: JSON.stringify(note.trim() ? { note: note.trim() } : {}),
          });
        } else {
          await apiFetch(`/approvals/${id}/${action}`, {
            method: "POST",
            body: JSON.stringify({}),
          });
        }
        setError("");
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Action failed");
      }
    },
    [approvals, load, note],
  );

  return { approvals, error, note, setNote, load, act };
}
