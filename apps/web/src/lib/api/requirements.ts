import type {
  BulkCreateRequirementsInput,
  BulkCreateRequirementsResult,
  CreateRequirementInput,
  ExtractPreviewInput,
  ExtractRequirementsOutput,
  GeneratePreviewInput,
  GenerateRequirementsOutput,
  RequirementDto,
  RequirementHierarchyNode,
  RequirementListQuery,
  RevisePreviewInput,
  ReviseRequirementOutput,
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
