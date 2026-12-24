import type { GraphProjection, ProductEntityType, RelationshipType } from "@onesource/shared";
import { apiFetch } from "../api-client";

// Stage 3.12.3: Impact Graph client (query + expand endpoints).

export interface ProjectGraphParams {
  kinds?: ProductEntityType[];
  types?: RelationshipType[];
  limit?: number;
  offset?: number;
  q?: string;
  stale?: boolean;
  hasEvidence?: boolean;
}

export interface ExpandGraphParams {
  depth?: number;
  direction?: "UPSTREAM" | "DOWNSTREAM" | "BOTH";
  types?: RelationshipType[];
  kinds?: ProductEntityType[];
  q?: string;
  stale?: boolean;
  hasEvidence?: boolean;
}

function toQuery(params: Record<string, string | number | boolean | string[] | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    qs.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const text = qs.toString();
  return text ? `?${text}` : "";
}

export function getProjectGraph(
  projectId: string,
  params?: ProjectGraphParams,
): Promise<GraphProjection> {
  return apiFetch<GraphProjection>(`/projects/${projectId}/graph${toQuery({ ...params })}`);
}

export function expandGraphNeighborhood(
  entityId: string,
  params?: ExpandGraphParams,
): Promise<GraphProjection> {
  return apiFetch<GraphProjection>(`/entities/${entityId}/graph/expand${toQuery({ ...params })}`);
}
