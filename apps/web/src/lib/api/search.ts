import type {
  SearchHitDto,
  WorkspaceSearchKind,
  WorkspaceSearchResultDto,
} from "@onesource/shared";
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

/** 3.1.7: workspace-wide keyword search (projects, artifacts, entities, knowledge). */
export function searchWorkspace(
  workspaceId: string,
  input: {
    query: string;
    kind?: WorkspaceSearchKind;
    entityType?: string;
    projectId?: string;
    limit?: number;
  },
): Promise<WorkspaceSearchResultDto> {
  return apiFetch(`/workspaces/${workspaceId}/search`, {
    method: "POST",
    body: JSON.stringify({
      query: input.query,
      mode: "keyword",
      limit: input.limit ?? 20,
      ...(input.kind ? { kind: input.kind } : {}),
      ...(input.entityType ? { entityType: input.entityType } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
    }),
  });
}
