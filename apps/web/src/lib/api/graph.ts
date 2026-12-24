import type {
  GraphAnalysis,
  GraphAnswer,
  GraphImpactChangeType,
  GraphImpactReport,
  GraphProjection,
  GraphTraceResult,
  ProductEntityType,
  RelationshipType,
} from "@onesource/shared";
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

/** Stage 3.12.8: shortest evidence-carrying path between two entities. */
export function getTracePath(fromId: string, toId: string): Promise<GraphTraceResult> {
  return apiFetch<GraphTraceResult>(`/entities/${fromId}/graph/path${toQuery({ toId })}`);
}

/** Stage 3.12.9: dependency findings over the project graph. */
export function getGraphAnalysis(projectId: string): Promise<GraphAnalysis> {
  return apiFetch<GraphAnalysis>(`/projects/${projectId}/graph/analysis`);
}

/** Stage 3.12.10: read-only simulated impact report (no writes). */
export function simulateGraphImpact(
  entityId: string,
  changeType: GraphImpactChangeType,
  maxDepth?: number,
): Promise<GraphImpactReport> {
  return apiFetch<GraphImpactReport>(`/entities/${entityId}/graph/impact`, {
    method: "POST",
    body: JSON.stringify({ changeType, maxDepth }),
  });
}

/** Stage 3.12.11: deterministic graph assistant Q&A (read-only). */
export function askEntityGraph(entityId: string, question: string): Promise<GraphAnswer> {
  return apiFetch<GraphAnswer>(`/entities/${entityId}/graph/ask`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

export function askProjectGraph(projectId: string, question: string): Promise<GraphAnswer> {
  return apiFetch<GraphAnswer>(`/projects/${projectId}/graph/ask`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}
