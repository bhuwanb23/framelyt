import type {
  GraphAnalysis,
  GraphAnswer,
  GraphImpactChangeType,
  GraphImpactReport,
  GraphSuggestionDecisionResult,
  GraphSuggestions,
  GraphProjection,
  GraphScenarioOp,
  GraphScenarioResult,
  GraphCompareRequest,
  GraphCompareResult,
  GraphStateRef,
  GraphChangeProposal,
  GraphChangeProposalCreate,
  GraphProposalDecision,
  GraphHistoryResult,
  GraphEntityTimeline,
  GraphFreshness,
  GraphHealth,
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

/** 3.12.13: apply hypothetical ops to a cloned projection (read-only server-side). */
export function simulateGraphScenario(
  projectId: string,
  operations: GraphScenarioOp[],
): Promise<GraphScenarioResult> {
  return apiFetch<GraphScenarioResult>(`/projects/${projectId}/graph/scenarios/simulate`, {
    method: "POST",
    body: JSON.stringify({ operations }),
  });
}

/** 3.12.14: diff two graph states (current/scenario/history refs). */
export function compareGraphStates(
  projectId: string,
  body: GraphCompareRequest,
): Promise<GraphCompareResult> {
  return apiFetch<GraphCompareResult>(`/projects/${projectId}/graph/compare`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** 3.12.15: create a graph change proposal (DRAFT) from selection + impact. */
export function createGraphChangeProposal(
  projectId: string,
  body: GraphChangeProposalCreate,
): Promise<GraphChangeProposal> {
  return apiFetch<GraphChangeProposal>(`/projects/${projectId}/graph/change-proposals`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function listGraphChangeProposals(projectId: string): Promise<GraphChangeProposal[]> {
  return apiFetch<GraphChangeProposal[]>(`/projects/${projectId}/graph/change-proposals`);
}

export function getGraphChangeProposal(
  projectId: string,
  proposalId: string,
): Promise<GraphChangeProposal> {
  return apiFetch<GraphChangeProposal>(
    `/projects/${projectId}/graph/change-proposals/${proposalId}`,
  );
}

/** 3.12.16: proposal lifecycle — submit / approve / reject / cancel / apply. */
function proposalAction(
  projectId: string,
  proposalId: string,
  action: string,
  body?: GraphProposalDecision,
): Promise<GraphChangeProposal> {
  return apiFetch<GraphChangeProposal>(
    `/projects/${projectId}/graph/change-proposals/${proposalId}/${action}`,
    {
      method: "POST",
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
}

export function submitGraphChangeProposal(projectId: string, proposalId: string) {
  return proposalAction(projectId, proposalId, "submit");
}

export function approveGraphChangeProposal(
  projectId: string,
  proposalId: string,
  decision: GraphProposalDecision,
) {
  return proposalAction(projectId, proposalId, "approve", decision);
}

export function rejectGraphChangeProposal(projectId: string, proposalId: string) {
  return proposalAction(projectId, proposalId, "reject");
}

export function cancelGraphChangeProposal(projectId: string, proposalId: string) {
  return proposalAction(projectId, proposalId, "cancel");
}

export function applyGraphChangeProposal(projectId: string, proposalId: string) {
  return proposalAction(projectId, proposalId, "apply");
}

/** 3.12.17: as-of graph reconstruction at an ISO timestamp. */
export function getGraphHistory(projectId: string, at: string): Promise<GraphHistoryResult> {
  return apiFetch<GraphHistoryResult>(
    `/projects/${projectId}/graph/history?at=${encodeURIComponent(at)}`,
  );
}

/** 3.12.19: graph health (extended findings + coverage/statistics). */
export function getGraphHealth(projectId: string): Promise<GraphHealth> {
  return apiFetch<GraphHealth>(`/projects/${projectId}/graph/health`);
}

/** 3.12.18: projection freshness version (ChangeRecord count + latest change). */
export function getGraphFreshness(projectId: string): Promise<GraphFreshness> {
  return apiFetch<GraphFreshness>(`/projects/${projectId}/graph/freshness`);
}

/** 3.12.17: change timeline for one entity. */
export function getGraphEntityTimeline(
  projectId: string,
  entityId: string,
): Promise<GraphEntityTimeline> {
  return apiFetch<GraphEntityTimeline>(`/projects/${projectId}/graph/history/entities/${entityId}`);
}

export type { GraphStateRef };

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

/** Stage 3.12.12: relationship suggestions (accept is the only write path). */
export function getGraphSuggestions(projectId: string): Promise<GraphSuggestions> {
  return apiFetch<GraphSuggestions>(`/projects/${projectId}/graph/suggestions`);
}

export function acceptGraphSuggestion(
  projectId: string,
  key: string,
): Promise<GraphSuggestionDecisionResult> {
  return apiFetch<GraphSuggestionDecisionResult>(
    `/projects/${projectId}/graph/suggestions/accept`,
    { method: "POST", body: JSON.stringify({ key }) },
  );
}

export function rejectGraphSuggestion(
  projectId: string,
  key: string,
): Promise<GraphSuggestionDecisionResult> {
  return apiFetch<GraphSuggestionDecisionResult>(
    `/projects/${projectId}/graph/suggestions/reject`,
    { method: "POST", body: JSON.stringify({ key }) },
  );
}
