import type {
  ConfirmDecisionCaptureInput,
  ConfirmDecisionCaptureResult,
  CreateDecisionRecordInput,
  DecisionDto,
  DecisionListQuery,
  DecisionRevisionDto,
  ExtractDecisionsInput,
  ExtractDecisionsOutput,
  UpdateDecisionRecordInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

// Stage 3.11 Decision Intelligence client.
const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function listDecisions(
  projectId: string,
  query: DecisionListQuery = {},
): Promise<DecisionDto[]> {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.status) params.set("status", query.status);
  if (query.category) params.set("category", query.category);
  if (query.ownerId) params.set("ownerId", query.ownerId);
  if (query.order) params.set("order", query.order);
  if (query.authoritativeOnly) params.set("authoritativeOnly", query.authoritativeOnly);
  const qs = params.toString();
  return apiFetch<DecisionDto[]>(`/projects/${projectId}/decisions${qs ? `?${qs}` : ""}`);
}

export function getDecision(decisionId: string): Promise<DecisionDto> {
  return apiFetch<DecisionDto>(`/decisions/${decisionId}`);
}

export function createDecision(
  projectId: string,
  input: CreateDecisionRecordInput,
): Promise<DecisionDto> {
  return apiFetch<DecisionDto>(`/projects/${projectId}/decisions`, json(input));
}

export function updateDecision(
  decisionId: string,
  input: UpdateDecisionRecordInput,
): Promise<DecisionDto> {
  return apiFetch<DecisionDto>(`/decisions/${decisionId}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function getDecisionHistory(decisionId: string): Promise<DecisionRevisionDto[]> {
  return apiFetch<DecisionRevisionDto[]>(`/decisions/${decisionId}/history`);
}

export function extractDecisions(
  projectId: string,
  input: ExtractDecisionsInput,
): Promise<ExtractDecisionsOutput> {
  return apiFetch<ExtractDecisionsOutput>(`/projects/${projectId}/decisions/extract`, json(input));
}

export function confirmDecisionCapture(
  projectId: string,
  input: ConfirmDecisionCaptureInput,
): Promise<ConfirmDecisionCaptureResult> {
  return apiFetch<ConfirmDecisionCaptureResult>(
    `/projects/${projectId}/decisions/capture/confirm`,
    json(input),
  );
}
