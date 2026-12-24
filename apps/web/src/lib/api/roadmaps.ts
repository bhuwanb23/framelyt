import type {
  ApplyRoadmapPreviewInput,
  ApplyRoadmapTemplateInput,
  CreateRoadmapLinkInput,
  CreateRoadmapSavedViewInput,
  RoadmapLinkDto,
  RoadmapLinkTarget,
  RoadmapSavedViewDto,
  CreateRoadmapDependencyInput,
  RoadmapDependencyAnalysis,
  RoadmapDependencyDto,
  RoadmapPrioritizationInput,
  RoadmapPrioritizationPreview,
  RoadmapRanking,
  CapacityEntryDto,
  CapacityPlanDto,
  CapacityWorkload,
  CreateCapacityEntryInput,
  CreateCapacityPlanInput,
  CalculateScheduleInput,
  RoadmapSchedule,
  CreateRoadmapScenarioInput,
  RoadmapScenarioAssumptions,
  RoadmapScenarioDto,
  RoadmapScenarioExplanation,
  DetectRoadmapRisksInput,
  RoadmapRiskDto,
  UpdateRoadmapRiskInput,
  RoadmapAgentPlanInput,
  RoadmapAgentPlanOutput,
  RoadmapAgentRunInput,
  RoadmapAgentRunOutput,
  RoadmapImpactPreviewInput,
  RoadmapImpactReport,
  RoadmapLifecycleTransitionInput,
  CreateRoadmapBaselineInput,
  RoadmapBaselineDto,
  RoadmapBaselineDiff,
  RoadmapRestoreOutput,
  CreateRoadmapApprovalRequestInput,
  RoadmapApprovalRequestDto,
  DecideRoadmapApprovalRequestInput,
  CreateRoadmapShareInput,
  RoadmapShareCreated,
  RoadmapShareDto,
  RoadmapExportAudience,
  RoadmapExportFormat,
  SimulateRoadmapScenarioInput,
  SimulateRoadmapScenarioOutput,
  UpdateRoadmapScenarioInput,
  AdoptRoadmapScenarioInput,
  CreateRoadmapFromRequirementsInput,
  CreateRoadmapInput,
  CreateRoadmapItemInput,
  CreateRoadmapTemplateInput,
  DuplicateRoadmapInput,
  GenerateRoadmapPreviewInput,
  ImportRoadmapItemsInput,
  RoadmapDto,
  RoadmapGenerateOutput,
  RoadmapHierarchyNode,
  RoadmapItemDto,
  RoadmapListQuery,
  RoadmapTemplateDto,
  UpdateRoadmapInput,
  UpdateRoadmapItemInput,
  CreateRoadmapBranchInput,
  CreateRoadmapCommentInput,
  RoadmapActivityEntry,
  RoadmapBulkUpdateInput,
  RoadmapBulkUpdateResult,
  RoadmapCommentDto,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

// Stage 3.9 Roadmap Studio client.
const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export async function listRoadmaps(
  projectId: string,
  query: RoadmapListQuery = {},
): Promise<RoadmapDto[]> {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  const qs = params.toString();
  return apiFetch<RoadmapDto[]>(`/projects/${projectId}/roadmaps${qs ? `?${qs}` : ""}`);
}

export function createRoadmap(projectId: string, input: CreateRoadmapInput): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/projects/${projectId}/roadmaps`, json(input));
}

export function getRoadmap(id: string): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/roadmaps/${id}`);
}

export function updateRoadmap(id: string, input: UpdateRoadmapInput): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/roadmaps/${id}`, { ...json(input), method: "PATCH" });
}

export function createRoadmapItem(
  projectId: string,
  input: CreateRoadmapItemInput,
): Promise<RoadmapItemDto> {
  return apiFetch<RoadmapItemDto>(`/projects/${projectId}/roadmap-items`, json(input));
}

export function listProjectRoadmaps(projectId: string): Promise<RoadmapDto[]> {
  return apiFetch<RoadmapDto[]>(`/projects/${projectId}/roadmaps`);
}

export function listRoadmapItems(roadmapId: string): Promise<RoadmapItemDto[]> {
  return apiFetch<RoadmapItemDto[]>(`/roadmaps/${roadmapId}/items`);
}

export function getRoadmapHierarchy(roadmapId: string): Promise<RoadmapHierarchyNode[]> {
  return apiFetch<RoadmapHierarchyNode[]>(`/roadmaps/${roadmapId}/hierarchy`);
}

export function getRoadmapItem(id: string): Promise<RoadmapItemDto> {
  return apiFetch<RoadmapItemDto>(`/roadmap-items/${id}`);
}

export function updateRoadmapItem(
  id: string,
  input: UpdateRoadmapItemInput,
): Promise<RoadmapItemDto> {
  return apiFetch<RoadmapItemDto>(`/roadmap-items/${id}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function applyRoadmapTemplate(
  projectId: string,
  input: ApplyRoadmapTemplateInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/projects/${projectId}/roadmaps/apply-template`, json(input));
}

export function createRoadmapFromRequirements(
  projectId: string,
  input: CreateRoadmapFromRequirementsInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/projects/${projectId}/roadmaps/from-requirements`, json(input));
}

export function duplicateRoadmap(
  roadmapId: string,
  input: DuplicateRoadmapInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/roadmaps/${roadmapId}/duplicate`, json(input));
}

export function importRoadmapItems(
  roadmapId: string,
  input: ImportRoadmapItemsInput,
): Promise<RoadmapItemDto[]> {
  return apiFetch<RoadmapItemDto[]>(`/roadmaps/${roadmapId}/items/import`, json(input));
}

export function createCustomRoadmapTemplate(
  projectId: string,
  input: CreateRoadmapTemplateInput,
): Promise<RoadmapTemplateDto> {
  return apiFetch<RoadmapTemplateDto>(`/projects/${projectId}/roadmap-templates`, json(input));
}

export function listCustomRoadmapTemplates(projectId: string): Promise<RoadmapTemplateDto[]> {
  return apiFetch<RoadmapTemplateDto[]>(`/projects/${projectId}/roadmap-templates`);
}

export function generateRoadmapPreview(
  projectId: string,
  input: GenerateRoadmapPreviewInput,
): Promise<RoadmapGenerateOutput> {
  return apiFetch<RoadmapGenerateOutput>(
    `/projects/${projectId}/roadmaps/generate-preview`,
    json(input),
  );
}

export function applyRoadmapPreview(
  projectId: string,
  input: ApplyRoadmapPreviewInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/projects/${projectId}/roadmaps/generate-apply`, json(input));
}

export function createRoadmapLink(
  itemId: string,
  input: CreateRoadmapLinkInput,
): Promise<RoadmapLinkDto> {
  return apiFetch<RoadmapLinkDto>(`/roadmap-items/${itemId}/links`, json(input));
}

export function listRoadmapLinks(itemId: string): Promise<RoadmapLinkDto[]> {
  return apiFetch<RoadmapLinkDto[]>(`/roadmap-items/${itemId}/links`);
}

export function deleteRoadmapLink(itemId: string, linkId: string): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/roadmap-items/${itemId}/links/${linkId}`, {
    method: "DELETE",
  });
}

export function listRoadmapLinkTargets(projectId: string): Promise<RoadmapLinkTarget[]> {
  return apiFetch<RoadmapLinkTarget[]>(`/projects/${projectId}/roadmap-link-targets`);
}

export function createRoadmapSavedView(
  projectId: string,
  input: CreateRoadmapSavedViewInput,
): Promise<RoadmapSavedViewDto> {
  return apiFetch<RoadmapSavedViewDto>(`/projects/${projectId}/roadmap-views`, json(input));
}

export function listRoadmapSavedViews(projectId: string): Promise<RoadmapSavedViewDto[]> {
  return apiFetch<RoadmapSavedViewDto[]>(`/projects/${projectId}/roadmap-views`);
}

export function deleteRoadmapSavedView(
  projectId: string,
  viewId: string,
): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/projects/${projectId}/roadmap-views/${viewId}`, {
    method: "DELETE",
  });
}

export function createRoadmapDependency(
  itemId: string,
  input: CreateRoadmapDependencyInput,
): Promise<RoadmapDependencyDto> {
  return apiFetch<RoadmapDependencyDto>(`/roadmap-items/${itemId}/dependencies`, json(input));
}

export function listRoadmapDependencies(itemId: string): Promise<RoadmapDependencyDto[]> {
  return apiFetch<RoadmapDependencyDto[]>(`/roadmap-items/${itemId}/dependencies`);
}

export function deleteRoadmapDependency(
  itemId: string,
  edgeId: string,
): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/roadmap-items/${itemId}/dependencies/${edgeId}`, {
    method: "DELETE",
  });
}

export function getRoadmapDependencyAnalysis(
  roadmapId: string,
): Promise<RoadmapDependencyAnalysis> {
  return apiFetch<RoadmapDependencyAnalysis>(`/roadmaps/${roadmapId}/dependency-analysis`);
}

export function prioritizeRoadmapItem(
  itemId: string,
  input: RoadmapPrioritizationInput,
): Promise<RoadmapItemDto> {
  return apiFetch<RoadmapItemDto>(`/roadmap-items/${itemId}/prioritize`, json(input));
}

export function previewRoadmapPrioritization(
  roadmapId: string,
  input: RoadmapPrioritizationInput,
): Promise<RoadmapPrioritizationPreview> {
  return apiFetch<RoadmapPrioritizationPreview>(
    `/roadmaps/${roadmapId}/prioritize-preview`,
    json(input),
  );
}

export function getRoadmapRanking(roadmapId: string): Promise<RoadmapRanking> {
  return apiFetch<RoadmapRanking>(`/roadmaps/${roadmapId}/ranking`);
}

export function createCapacityPlan(
  projectId: string,
  input: CreateCapacityPlanInput,
): Promise<CapacityPlanDto> {
  return apiFetch<CapacityPlanDto>(`/projects/${projectId}/capacity-plans`, json(input));
}

export function listCapacityPlans(projectId: string): Promise<CapacityPlanDto[]> {
  return apiFetch<CapacityPlanDto[]>(`/projects/${projectId}/capacity-plans`);
}

export function createCapacityEntry(
  planId: string,
  input: CreateCapacityEntryInput,
): Promise<CapacityEntryDto> {
  return apiFetch<CapacityEntryDto>(`/capacity-plans/${planId}/entries`, json(input));
}

export function listCapacityEntries(planId: string): Promise<CapacityEntryDto[]> {
  return apiFetch<CapacityEntryDto[]>(`/capacity-plans/${planId}/entries`);
}

export function getCapacityWorkload(planId: string): Promise<CapacityWorkload> {
  return apiFetch<CapacityWorkload>(`/capacity-plans/${planId}/workload`);
}

export function calculateRoadmapSchedule(
  roadmapId: string,
  input: CalculateScheduleInput,
): Promise<RoadmapSchedule> {
  return apiFetch<RoadmapSchedule>(`/roadmaps/${roadmapId}/schedule/calculate`, json(input));
}

export function createRoadmapScenario(
  roadmapId: string,
  input: Omit<CreateRoadmapScenarioInput, "roadmapId">,
): Promise<RoadmapScenarioDto> {
  return apiFetch<RoadmapScenarioDto>(`/roadmaps/${roadmapId}/scenarios`, json(input));
}

export function listRoadmapScenarios(roadmapId: string): Promise<RoadmapScenarioDto[]> {
  return apiFetch<RoadmapScenarioDto[]>(`/roadmaps/${roadmapId}/scenarios`);
}

export function getRoadmapScenario(
  roadmapId: string,
  scenarioId: string,
): Promise<RoadmapScenarioDto> {
  return apiFetch<RoadmapScenarioDto>(`/roadmaps/${roadmapId}/scenarios/${scenarioId}`);
}

export function updateRoadmapScenario(
  roadmapId: string,
  scenarioId: string,
  input: UpdateRoadmapScenarioInput,
): Promise<RoadmapScenarioDto> {
  return apiFetch<RoadmapScenarioDto>(`/roadmaps/${roadmapId}/scenarios/${scenarioId}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function deleteRoadmapScenario(
  roadmapId: string,
  scenarioId: string,
): Promise<{ deleted: true }> {
  return apiFetch<{ deleted: true }>(`/roadmaps/${roadmapId}/scenarios/${scenarioId}`, {
    method: "DELETE",
  });
}

export function simulateRoadmapScenario(
  roadmapId: string,
  input: SimulateRoadmapScenarioInput,
): Promise<SimulateRoadmapScenarioOutput> {
  return apiFetch<SimulateRoadmapScenarioOutput>(
    `/roadmaps/${roadmapId}/scenarios/simulate`,
    json(input),
  );
}

export function adoptRoadmapScenario(
  roadmapId: string,
  scenarioId: string,
  input: AdoptRoadmapScenarioInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/roadmaps/${roadmapId}/scenarios/${scenarioId}/adopt`, json(input));
}

export function explainRoadmapScenario(
  roadmapId: string,
  scenarioId: string,
): Promise<RoadmapScenarioExplanation> {
  return apiFetch<RoadmapScenarioExplanation>(
    `/roadmaps/${roadmapId}/scenarios/${scenarioId}/explain`,
    json({}),
  );
}

export function detectRoadmapRisks(
  roadmapId: string,
  input: DetectRoadmapRisksInput,
): Promise<RoadmapRiskDto[]> {
  return apiFetch<RoadmapRiskDto[]>(`/roadmaps/${roadmapId}/risks/detect`, json(input));
}

export function listRoadmapRisks(roadmapId: string): Promise<RoadmapRiskDto[]> {
  return apiFetch<RoadmapRiskDto[]>(`/roadmaps/${roadmapId}/risks`);
}

export function updateRoadmapRisk(
  roadmapId: string,
  riskId: string,
  input: UpdateRoadmapRiskInput,
): Promise<RoadmapRiskDto> {
  return apiFetch<RoadmapRiskDto>(`/roadmaps/${roadmapId}/risks/${riskId}`, {
    ...json(input),
    method: "PATCH",
  });
}

export function runRoadmapAgentTool(
  roadmapId: string,
  input: RoadmapAgentRunInput,
): Promise<RoadmapAgentRunOutput> {
  return apiFetch<RoadmapAgentRunOutput>(`/roadmaps/${roadmapId}/agent/run`, json(input));
}

export function planRoadmapAgent(
  roadmapId: string,
  input: RoadmapAgentPlanInput,
): Promise<RoadmapAgentPlanOutput> {
  return apiFetch<RoadmapAgentPlanOutput>(`/roadmaps/${roadmapId}/agent/plan`, json(input));
}

export function previewRoadmapImpact(
  roadmapId: string,
  input: RoadmapImpactPreviewInput,
): Promise<RoadmapImpactReport> {
  return apiFetch<RoadmapImpactReport>(`/roadmaps/${roadmapId}/impact-preview`, json(input));
}

export function getRequirementRoadmapImpact(requirementId: string): Promise<RoadmapImpactReport> {
  return apiFetch<RoadmapImpactReport>(`/requirements/${requirementId}/roadmap-impact`);
}

export function transitionRoadmapLifecycle(
  roadmapId: string,
  input: RoadmapLifecycleTransitionInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/roadmaps/${roadmapId}/lifecycle`, json(input));
}

export function createRoadmapBaseline(
  roadmapId: string,
  input: CreateRoadmapBaselineInput,
): Promise<RoadmapBaselineDto> {
  return apiFetch<RoadmapBaselineDto>(`/roadmaps/${roadmapId}/baselines`, json(input));
}

export function listRoadmapBaselines(roadmapId: string): Promise<RoadmapBaselineDto[]> {
  return apiFetch<RoadmapBaselineDto[]>(`/roadmaps/${roadmapId}/baselines`);
}

export function getRoadmapBaseline(
  roadmapId: string,
  baselineId: string,
): Promise<RoadmapBaselineDto> {
  return apiFetch<RoadmapBaselineDto>(`/roadmaps/${roadmapId}/baselines/${baselineId}`);
}

export function diffRoadmapBaseline(
  roadmapId: string,
  baselineId: string,
): Promise<RoadmapBaselineDiff> {
  return apiFetch<RoadmapBaselineDiff>(`/roadmaps/${roadmapId}/baselines/${baselineId}/diff`);
}

export function restoreRoadmapBaseline(
  roadmapId: string,
  baselineId: string,
): Promise<RoadmapRestoreOutput> {
  return apiFetch<RoadmapRestoreOutput>(
    `/roadmaps/${roadmapId}/baselines/${baselineId}/restore`,
    json({}),
  );
}

export function createRoadmapApprovalRequest(
  roadmapId: string,
  input: CreateRoadmapApprovalRequestInput,
): Promise<RoadmapApprovalRequestDto> {
  return apiFetch<RoadmapApprovalRequestDto>(
    `/roadmaps/${roadmapId}/approval-requests`,
    json(input),
  );
}

export function listRoadmapApprovalRequests(
  roadmapId: string,
): Promise<RoadmapApprovalRequestDto[]> {
  return apiFetch<RoadmapApprovalRequestDto[]>(`/roadmaps/${roadmapId}/approval-requests`);
}

export function decideRoadmapApprovalRequest(
  roadmapId: string,
  requestId: string,
  input: DecideRoadmapApprovalRequestInput,
): Promise<RoadmapApprovalRequestDto> {
  return apiFetch<RoadmapApprovalRequestDto>(
    `/roadmaps/${roadmapId}/approval-requests/${requestId}/decide`,
    json(input),
  );
}

export function createRoadmapShare(
  roadmapId: string,
  input: CreateRoadmapShareInput,
): Promise<RoadmapShareCreated> {
  return apiFetch<RoadmapShareCreated>(`/roadmaps/${roadmapId}/shares`, json(input));
}

export function listRoadmapShares(roadmapId: string): Promise<RoadmapShareDto[]> {
  return apiFetch<RoadmapShareDto[]>(`/roadmaps/${roadmapId}/shares`);
}

export function revokeRoadmapShare(roadmapId: string, shareId: string): Promise<RoadmapShareDto> {
  return apiFetch<RoadmapShareDto>(`/roadmaps/${roadmapId}/shares/${shareId}/revoke`, json({}));
}

const EXPORT_API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export async function downloadRoadmapExport(
  roadmapId: string,
  query: { format: RoadmapExportFormat; audience: RoadmapExportAudience; baselineId?: string },
): Promise<{ blob: Blob; filename: string }> {
  const params = new URLSearchParams({ format: query.format, audience: query.audience });
  if (query.baselineId) params.set("baselineId", query.baselineId);
  const res = await fetch(`${EXPORT_API_BASE}/roadmaps/${roadmapId}/export?${params.toString()}`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  return {
    blob: await res.blob(),
    filename: match?.[1] ?? `roadmap-export.${query.format.toLowerCase()}`,
  };
}

/* Stage 3.9.20: collaboration (comments, bulk updates, activity, branches). */

export function createRoadmapComment(
  roadmapId: string,
  input: CreateRoadmapCommentInput,
): Promise<RoadmapCommentDto> {
  return apiFetch<RoadmapCommentDto>(`/roadmaps/${roadmapId}/comments`, json(input));
}

export function listRoadmapComments(
  roadmapId: string,
  itemId?: string,
): Promise<RoadmapCommentDto[]> {
  const qs = itemId ? `?itemId=${encodeURIComponent(itemId)}` : "";
  return apiFetch<RoadmapCommentDto[]>(`/roadmaps/${roadmapId}/comments${qs}`);
}

export function resolveRoadmapComment(
  roadmapId: string,
  commentId: string,
): Promise<RoadmapCommentDto> {
  return apiFetch<RoadmapCommentDto>(
    `/roadmaps/${roadmapId}/comments/${commentId}/resolve`,
    json({}),
  );
}

export function bulkUpdateRoadmapItems(
  roadmapId: string,
  input: RoadmapBulkUpdateInput,
): Promise<RoadmapBulkUpdateResult> {
  return apiFetch<RoadmapBulkUpdateResult>(`/roadmaps/${roadmapId}/items/bulk-update`, json(input));
}

export function getRoadmapActivity(roadmapId: string): Promise<RoadmapActivityEntry[]> {
  return apiFetch<RoadmapActivityEntry[]>(`/roadmaps/${roadmapId}/activity`);
}

export function createRoadmapBranch(
  roadmapId: string,
  input: CreateRoadmapBranchInput,
): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>(`/roadmaps/${roadmapId}/branches`, json(input));
}
