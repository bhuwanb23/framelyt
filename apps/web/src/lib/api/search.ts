import type { SearchHitDto } from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.1.1: keyword search through the Stage 2.4 engine (project scope). */
export function searchProject(
  projectId: string,
  query: string,
): Promise<{ projectId: string; mode: string; hits: SearchHitDto[] }> {
  return apiFetch(`/projects/${projectId}/search`, {
    method: "POST",
    body: JSON.stringify({ query, mode: "keyword", limit: 5 }),
  });
}
