import type {
  ApplyRoadmapPreviewInput,
  ApplyRoadmapTemplateInput,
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
