import type {
  CreateRequirementInput,
  RequirementDto,
  RequirementListQuery,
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
