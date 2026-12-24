import type {
  CompareAlternativesInput,
  ChangeRequestDto,
  ChangeRequestListQuery,
  ChangeRequestTransitionInput,
  CreateChangeRequestInput,
  UpdateChangeRequestInput,
  ChallengeDecisionInput,
  CreateDecisionLinkInput,
  CreateDecisionReviewInput,
  DecideDecisionReviewInput,
  DecisionLifecycleTransitionInput,
  DecisionReviewDto,
  DecisionLinksView,
  MissingLinks,
  RelatedDecision,
  SupersessionChain,
  ChallengeDecisionResult,
  CreateDecisionEvidenceInput,
  DecisionEvidenceDto,
  DismissDetectionInput,
  ImpactAnalysisReport,
  ChangeSimulationDto,
  ProposalResult,
  SimulateChangeInput,
  DecisionProvenance,
  UpdateDecisionEvidenceInput,
  CompareAlternativesOutput,
  ChangeDetectionDto,
  ConfirmDetectionInput,
  ConfirmDecisionCaptureInput,
  ConfirmDecisionCaptureResult,
  CreateDecisionRecordInput,
  DecisionDto,
  DecisionListQuery,
  DecisionRevisionDto,
  ExplainDecisionInput,
  ExplainDecisionResult,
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

export function explainDecision(
  decisionId: string,
  input: ExplainDecisionInput = {},
): Promise<ExplainDecisionResult> {
  return apiFetch<ExplainDecisionResult>(`/decisions/${decisionId}/explain`, json(input));
}

export function compareAlternatives(
  decisionId: string,
  input: CompareAlternativesInput = {},
): Promise<CompareAlternativesOutput> {
  return apiFetch<CompareAlternativesOutput>(`/decisions/${decisionId}/compare`, json(input));
}

export function listDecisionEvidence(decisionId: string): Promise<DecisionEvidenceDto[]> {
  return apiFetch<DecisionEvidenceDto[]>(`/decisions/${decisionId}/evidence`);
}

export function createDecisionEvidence(
  decisionId: string,
  input: CreateDecisionEvidenceInput,
): Promise<DecisionEvidenceDto> {
  return apiFetch<DecisionEvidenceDto>(`/decisions/${decisionId}/evidence`, json(input));
}

export function updateDecisionEvidence(
  decisionId: string,
  evidenceId: string,
  input: UpdateDecisionEvidenceInput,
): Promise<DecisionEvidenceDto> {
  return apiFetch<DecisionEvidenceDto>(`/decisions/${decisionId}/evidence/${evidenceId}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function deleteDecisionEvidence(
  decisionId: string,
  evidenceId: string,
): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/decisions/${decisionId}/evidence/${evidenceId}`, {
    method: "DELETE",
  });
}

export function getDecisionProvenance(decisionId: string): Promise<DecisionProvenance> {
  return apiFetch<DecisionProvenance>(`/decisions/${decisionId}/provenance`);
}

export function challengeDecision(
  decisionId: string,
  input: ChallengeDecisionInput,
): Promise<ChallengeDecisionResult> {
  return apiFetch<ChallengeDecisionResult>(`/decisions/${decisionId}/challenge`, json(input));
}

export function createDecisionLink(
  decisionId: string,
  input: CreateDecisionLinkInput,
): Promise<unknown> {
  return apiFetch<unknown>(`/decisions/${decisionId}/links`, json(input));
}

export function listDecisionLinks(decisionId: string): Promise<DecisionLinksView> {
  return apiFetch<DecisionLinksView>(`/decisions/${decisionId}/links`);
}

export function getSupersessionChain(decisionId: string): Promise<SupersessionChain> {
  return apiFetch<SupersessionChain>(`/decisions/${decisionId}/supersession-chain`);
}

export function getRelatedDecisions(decisionId: string): Promise<RelatedDecision[]> {
  return apiFetch<RelatedDecision[]>(`/decisions/${decisionId}/related`);
}

export function getMissingLinks(projectId: string): Promise<MissingLinks> {
  return apiFetch<MissingLinks>(`/projects/${projectId}/decisions/missing-links`);
}

export function transitionDecisionLifecycle(
  decisionId: string,
  input: DecisionLifecycleTransitionInput,
): Promise<DecisionDto> {
  return apiFetch<DecisionDto>(`/decisions/${decisionId}/lifecycle`, json(input));
}

export function createDecisionReview(
  decisionId: string,
  input: CreateDecisionReviewInput,
): Promise<DecisionReviewDto> {
  return apiFetch<DecisionReviewDto>(`/decisions/${decisionId}/reviews`, json(input));
}

export function listDecisionReviews(decisionId: string): Promise<DecisionReviewDto[]> {
  return apiFetch<DecisionReviewDto[]>(`/decisions/${decisionId}/reviews`);
}

export function decideDecisionReview(
  decisionId: string,
  reviewId: string,
  input: DecideDecisionReviewInput,
): Promise<DecisionReviewDto> {
  return apiFetch<DecisionReviewDto>(
    `/decisions/${decisionId}/reviews/${reviewId}/decide`,
    json(input),
  );
}

export function createChangeRequest(
  projectId: string,
  input: CreateChangeRequestInput,
): Promise<ChangeRequestDto> {
  return apiFetch<ChangeRequestDto>(`/projects/${projectId}/change-requests`, json(input));
}

export function listChangeRequests(
  projectId: string,
  query: ChangeRequestListQuery = {},
): Promise<ChangeRequestDto[]> {
  const qs = query.status ? `?status=${query.status}` : "";
  return apiFetch<ChangeRequestDto[]>(`/projects/${projectId}/change-requests${qs}`);
}

export function getChangeRequest(id: string): Promise<ChangeRequestDto> {
  return apiFetch<ChangeRequestDto>(`/change-requests/${id}`);
}

export function updateChangeRequest(
  id: string,
  input: UpdateChangeRequestInput,
): Promise<ChangeRequestDto> {
  return apiFetch<ChangeRequestDto>(`/change-requests/${id}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function transitionChangeRequest(
  id: string,
  input: ChangeRequestTransitionInput,
): Promise<ChangeRequestDto> {
  return apiFetch<ChangeRequestDto>(`/change-requests/${id}/transition`, json(input));
}

export function analyzeChangeImpact(
  id: string,
  input: { hint?: string } = {},
): Promise<ImpactAnalysisReport> {
  return apiFetch<ImpactAnalysisReport>(`/change-requests/${id}/analyze`, json(input));
}

export function getChangeImpactReport(id: string): Promise<ImpactAnalysisReport> {
  return apiFetch<ImpactAnalysisReport>(`/change-requests/${id}/impact-report`);
}

export function generateChangeOperations(
  changeRequestId: string,
  input: { goal?: string } = {},
): Promise<ProposalResult> {
  return apiFetch<ProposalResult>(
    `/change-requests/${changeRequestId}/generate-operations`,
    json(input),
  );
}

export function simulateChange(
  changeRequestId: string,
  input: SimulateChangeInput,
): Promise<ChangeSimulationDto> {
  return apiFetch<ChangeSimulationDto>(`/change-requests/${changeRequestId}/simulate`, json(input));
}

export function listChangeSimulations(changeRequestId: string): Promise<ChangeSimulationDto[]> {
  return apiFetch<ChangeSimulationDto[]>(`/change-requests/${changeRequestId}/simulations`);
}

export function getDecisionHistory(decisionId: string): Promise<DecisionRevisionDto[]> {
  return apiFetch<DecisionRevisionDto[]>(`/decisions/${decisionId}/history`);
}

export interface ScanDetectionsResult {
  scannedPairs: number;
  created: number;
  detections: ChangeDetectionDto[];
}

export function scanChangeDetections(projectId: string): Promise<ScanDetectionsResult> {
  return apiFetch<ScanDetectionsResult>(`/projects/${projectId}/change-detections/scan`, {
    method: "POST",
  });
}

export function listChangeDetections(
  projectId: string,
  status?: string,
): Promise<ChangeDetectionDto[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch<ChangeDetectionDto[]>(`/projects/${projectId}/change-detections${qs}`);
}

export function confirmChangeDetection(
  id: string,
  input: ConfirmDetectionInput = {},
): Promise<ChangeDetectionDto> {
  return apiFetch<ChangeDetectionDto>(`/change-detections/${id}/confirm`, json(input));
}

export function dismissChangeDetection(
  id: string,
  input: DismissDetectionInput,
): Promise<ChangeDetectionDto> {
  return apiFetch<ChangeDetectionDto>(`/change-detections/${id}/dismiss`, json(input));
}

export function classifyChangeDetectionAi(id: string): Promise<ChangeDetectionDto> {
  return apiFetch<ChangeDetectionDto>(`/change-detections/${id}/ai-classify`, {
    method: "POST",
  });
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
