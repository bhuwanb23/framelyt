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
