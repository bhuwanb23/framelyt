import type {
  AttachRequirementEvidenceInput,
  BaselineCompare,
  BulkCreateRequirementsInput,
  BulkCreateRequirementsResult,
  CreateBaselineInput,
  CreateDependencyInput,
  CreateHandoffDocumentInput,
  DocumentDto,
  AddRequirementBranchItemInput,
  BulkTransitionInput,
  BulkTransitionResult,
  CreateRequirementBranchInput,
  CreateRequirementCommentInput,
  CreateRequirementSavedFilterInput,
  MemberDto,
  MergeRequirementBranchInput,
  MergeRequirementBranchResult,
  CreateRequirementInput,
  DedupeScan,
  ExtractPreviewInput,
  ExtractRequirementsOutput,
  GeneratePreviewInput,
  GenerateRequirementsOutput,
  ImpactAnalysis,
  ImpactPreviewInput,
  RecordReviewInput,
  RecordReviewResult,
  RequirementBaselineDto,
  RequirementBaselineSummary,
  RequirementDependencies,
  RequirementDependency,
  RequirementDto,
  RequirementEvidenceItem,
  RequirementExportInput,
  RequirementExportResult,
  RequirementIntegrationList,
  RequirementActivityEntry,
  RequirementBranchCompare,
  RequirementBranchDetail,
  RequirementBranchItemDto,
  RequirementBranchSummary,
  RequirementCommentDto,
  RequirementSavedFilterDto,
  RequirementHierarchyNode,
  RequirementListQuery,
  RequirementQualityAnalysis,
  RequirementReviewDto,
  RequirementRevisionDetail,
  RequirementRevisionDiff,
  RequirementRevisionSummary,
  RequirementToolCall,
  RequirementToolResult,
  ResolvePairInput,
  RestoreRevisionInput,
  ScopeWarning,
  RevisePreviewInput,
  ReviseRequirementOutput,
  TraceabilityRow,
  UpdateRequirementInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

// Stage 3.8 Requirements Studio client.
const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export async function listRequirements(
  projectId: string,
  query: RequirementListQuery = {},
): Promise<RequirementDto[]> {
  const params = new URLSearchParams();
  if (query.lifecycle) params.set("lifecycle", query.lifecycle);
  if (query.reqType) params.set("reqType", query.reqType);
  if (query.scope) params.set("scope", query.scope);
  if (query.search) params.set("search", query.search);
  const qs = params.toString();
  return apiFetch<RequirementDto[]>(`/projects/${projectId}/requirements${qs ? `?${qs}` : ""}`);
}

export function createRequirement(
  projectId: string,
  input: CreateRequirementInput,
): Promise<RequirementDto> {
  return apiFetch<RequirementDto>(`/projects/${projectId}/requirements`, json(input));
}

export function getRequirement(id: string): Promise<RequirementDto> {
  return apiFetch<RequirementDto>(`/requirements/${id}`);
}

export function updateRequirement(
  id: string,
  input: UpdateRequirementInput,
): Promise<RequirementDto> {
  return apiFetch<RequirementDto>(`/requirements/${id}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function bulkCreateRequirements(
  projectId: string,
  input: BulkCreateRequirementsInput,
): Promise<BulkCreateRequirementsResult> {
  return apiFetch<BulkCreateRequirementsResult>(
    `/projects/${projectId}/requirements/bulk`,
    json(input),
  );
}

export function getHierarchy(projectId: string): Promise<RequirementHierarchyNode[]> {
  return apiFetch<RequirementHierarchyNode[]>(`/projects/${projectId}/requirements/hierarchy`);
}

export function extractPreview(
  projectId: string,
  input: ExtractPreviewInput,
): Promise<ExtractRequirementsOutput> {
  return apiFetch<ExtractRequirementsOutput>(
    `/projects/${projectId}/requirements/extract-preview`,
    json(input),
  );
}

export function generatePreview(
  projectId: string,
  input: GeneratePreviewInput,
): Promise<GenerateRequirementsOutput> {
  return apiFetch<GenerateRequirementsOutput>(
    `/projects/${projectId}/requirements/generate-preview`,
    json(input),
  );
}

export function revisePreview(
  id: string,
  input: RevisePreviewInput,
): Promise<ReviseRequirementOutput> {
  return apiFetch<ReviseRequirementOutput>(`/requirements/${id}/revise-preview`, json(input));
}

// ---- Wave C: quality / dedupe ----

export function runQualityAnalysis(id: string): Promise<RequirementQualityAnalysis> {
  return apiFetch<RequirementQualityAnalysis>(`/requirements/${id}/quality-analysis`, json({}));
}

export function listQualityAnalyses(id: string): Promise<RequirementQualityAnalysis[]> {
  return apiFetch<RequirementQualityAnalysis[]>(`/requirements/${id}/quality-analyses`);
}

export function resolveQualityFinding(
  id: string,
  analysisId: string,
  findingId: string,
  resolved: boolean,
): Promise<RequirementQualityAnalysis> {
  return apiFetch<RequirementQualityAnalysis>(
    `/requirements/${id}/quality-analyses/${analysisId}/findings/${findingId}/resolve`,
    { ...json({ resolved }), method: "PATCH" },
  );
}

export function runDedupeScan(projectId: string): Promise<DedupeScan> {
  return apiFetch<DedupeScan>(`/projects/${projectId}/requirements/dedupe-scan`, json({}));
}

export function getLatestDedupe(projectId: string): Promise<DedupeScan | null> {
  return apiFetch<DedupeScan | null>(`/projects/${projectId}/requirements/dedupe`);
}

export function resolveDedupePair(
  projectId: string,
  pairId: string,
  input: ResolvePairInput,
): Promise<DedupeScan> {
  return apiFetch<DedupeScan>(`/projects/${projectId}/requirements/dedupe/${pairId}/resolve`, {
    ...json(input),
    method: "PATCH",
  });
}

// ---- Wave C: dependencies ----

export function addDependency(
  id: string,
  input: CreateDependencyInput,
): Promise<RequirementDependency> {
  return apiFetch<RequirementDependency>(`/requirements/${id}/dependencies`, json(input));
}

export function listDependencies(id: string): Promise<RequirementDependencies> {
  return apiFetch<RequirementDependencies>(`/requirements/${id}/dependencies`);
}

export function removeDependency(depId: string): Promise<RequirementDependency> {
  return apiFetch<RequirementDependency>(`/dependencies/${depId}`, { method: "DELETE" });
}

// ---- Wave C: evidence & traceability ----

export function attachEvidence(
  id: string,
  input: AttachRequirementEvidenceInput,
): Promise<RequirementEvidenceItem> {
  return apiFetch<RequirementEvidenceItem>(`/requirements/${id}/evidence`, json(input));
}

export function listEvidence(id: string): Promise<RequirementEvidenceItem[]> {
  return apiFetch<RequirementEvidenceItem[]>(`/requirements/${id}/evidence`);
}

export function removeEvidence(id: string, refId: string): Promise<RequirementEvidenceItem> {
  return apiFetch<RequirementEvidenceItem>(`/requirements/${id}/evidence/${refId}`, {
    method: "DELETE",
  });
}

export function getTraceability(projectId: string): Promise<TraceabilityRow[]> {
  return apiFetch<TraceabilityRow[]>(`/projects/${projectId}/requirements/traceability`);
}

// ---- Wave D: scope warnings & agent tools ----

export function getScopeWarnings(projectId: string): Promise<ScopeWarning[]> {
  return apiFetch<ScopeWarning[]>(`/projects/${projectId}/requirements/scope-warnings`);
}

export function runRequirementTool(
  projectId: string,
  call: RequirementToolCall,
): Promise<RequirementToolResult> {
  return apiFetch<RequirementToolResult>(
    `/projects/${projectId}/requirements/agent-tools`,
    json(call),
  );
}

// ---- Wave E: review, baselines, history, impact ----

export function recordReview(id: string, input: RecordReviewInput): Promise<RecordReviewResult> {
  return apiFetch<RecordReviewResult>(`/requirements/${id}/reviews`, json(input));
}

export function listReviews(id: string): Promise<RequirementReviewDto[]> {
  return apiFetch<RequirementReviewDto[]>(`/requirements/${id}/reviews`);
}

export function createBaseline(
  projectId: string,
  input: CreateBaselineInput,
): Promise<RequirementBaselineDto> {
  return apiFetch<RequirementBaselineDto>(
    `/projects/${projectId}/requirements/baselines`,
    json(input),
  );
}

export function listBaselines(projectId: string): Promise<RequirementBaselineSummary[]> {
  return apiFetch<RequirementBaselineSummary[]>(`/projects/${projectId}/requirements/baselines`);
}

export function getBaseline(baselineId: string): Promise<RequirementBaselineDto> {
  return apiFetch<RequirementBaselineDto>(`/requirements/baselines/${baselineId}`);
}

export function compareBaseline(baselineId: string): Promise<BaselineCompare> {
  return apiFetch<BaselineCompare>(`/requirements/baselines/${baselineId}/compare`);
}

export function listRevisions(id: string): Promise<RequirementRevisionSummary[]> {
  return apiFetch<RequirementRevisionSummary[]>(`/requirements/${id}/revisions`);
}

export function getRevision(id: string, version: number): Promise<RequirementRevisionDetail> {
  return apiFetch<RequirementRevisionDetail>(`/requirements/${id}/revisions/${version}`);
}

export function diffRevisions(
  id: string,
  from: number,
  to?: number,
): Promise<RequirementRevisionDiff> {
  const qs = to !== undefined ? `?from=${from}&to=${to}` : `?from=${from}`;
  return apiFetch<RequirementRevisionDiff>(`/requirements/${id}/revisions/diff${qs}`);
}

export function restoreRevision(
  id: string,
  version: number,
  input: RestoreRevisionInput = {},
): Promise<RequirementDto> {
  return apiFetch<RequirementDto>(`/requirements/${id}/revisions/${version}/restore`, json(input));
}

export function previewImpact(id: string, input: ImpactPreviewInput): Promise<ImpactAnalysis> {
  return apiFetch<ImpactAnalysis>(`/requirements/${id}/impact-preview`, json(input));
}

// ---- Wave F: integration read, exports, handoff documents ----

export function getRequirementsIntegration(projectId: string): Promise<RequirementIntegrationList> {
  return apiFetch<RequirementIntegrationList>(`/projects/${projectId}/requirements/integration`);
}

export function exportRequirements(
  projectId: string,
  input: RequirementExportInput,
): Promise<RequirementExportResult> {
  return apiFetch<RequirementExportResult>(
    `/projects/${projectId}/requirements/export`,
    json(input),
  );
}

export function createHandoffDocument(
  projectId: string,
  input: CreateHandoffDocumentInput,
): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(
    `/projects/${projectId}/requirements/handoff-documents`,
    json(input),
  );
}

// ---- Wave G: comments, activity, saved filters, branches, bulk ----

export function listWorkspaceMembers(workspaceId: string): Promise<MemberDto[]> {
  return apiFetch<MemberDto[]>(`/workspaces/${workspaceId}/members`);
}

export function listComments(id: string): Promise<RequirementCommentDto[]> {
  return apiFetch<RequirementCommentDto[]>(`/requirements/${id}/comments`);
}

export function createComment(
  id: string,
  input: CreateRequirementCommentInput,
): Promise<RequirementCommentDto> {
  return apiFetch<RequirementCommentDto>(`/requirements/${id}/comments`, json(input));
}

export function resolveComment(id: string, commentId: string): Promise<RequirementCommentDto> {
  return apiFetch<RequirementCommentDto>(`/requirements/${id}/comments/${commentId}/resolve`, {
    method: "POST",
  });
}

export function getRequirementActivity(id: string): Promise<RequirementActivityEntry[]> {
  return apiFetch<RequirementActivityEntry[]>(`/requirements/${id}/activity`);
}

export function createSavedFilter(
  projectId: string,
  input: CreateRequirementSavedFilterInput,
): Promise<RequirementSavedFilterDto> {
  return apiFetch<RequirementSavedFilterDto>(
    `/projects/${projectId}/requirements/saved-filters`,
    json(input),
  );
}

export function listSavedFilters(projectId: string): Promise<RequirementSavedFilterDto[]> {
  return apiFetch<RequirementSavedFilterDto[]>(`/projects/${projectId}/requirements/saved-filters`);
}

export function deleteSavedFilter(projectId: string, filterId: string): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(
    `/projects/${projectId}/requirements/saved-filters/${filterId}`,
    { method: "DELETE" },
  );
}

export function bulkTransition(
  projectId: string,
  input: BulkTransitionInput,
): Promise<BulkTransitionResult> {
  return apiFetch<BulkTransitionResult>(
    `/projects/${projectId}/requirements/bulk-transition`,
    json(input),
  );
}

export function createBranch(
  projectId: string,
  input: CreateRequirementBranchInput,
): Promise<RequirementBranchSummary> {
  return apiFetch<RequirementBranchSummary>(
    `/projects/${projectId}/requirements/branches`,
    json(input),
  );
}

export function listBranches(projectId: string): Promise<RequirementBranchSummary[]> {
  return apiFetch<RequirementBranchSummary[]>(`/projects/${projectId}/requirements/branches`);
}

export function getBranch(branchId: string): Promise<RequirementBranchDetail> {
  return apiFetch<RequirementBranchDetail>(`/requirements/branches/${branchId}`);
}

export function addBranchItem(
  branchId: string,
  input: AddRequirementBranchItemInput,
): Promise<RequirementBranchItemDto> {
  return apiFetch<RequirementBranchItemDto>(
    `/requirements/branches/${branchId}/items`,
    json(input),
  );
}

export function removeBranchItem(branchId: string, itemId: string): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/requirements/branches/${branchId}/items/${itemId}`, {
    method: "DELETE",
  });
}

export function compareBranch(
  branchId: string,
  againstBranchId?: string | null,
): Promise<RequirementBranchCompare> {
  return apiFetch<RequirementBranchCompare>(`/requirements/branches/${branchId}/compare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ againstBranchId: againstBranchId ?? null }),
  });
}

export function mergeBranch(
  branchId: string,
  input: MergeRequirementBranchInput,
): Promise<MergeRequirementBranchResult> {
  return apiFetch<MergeRequirementBranchResult>(
    `/requirements/branches/${branchId}/merge`,
    json(input),
  );
}
