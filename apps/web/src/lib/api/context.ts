import type { BuildContextResultDto } from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.1.1: context build through the Stage 2.5 engine. No model call here. */
export function buildContext(projectId: string, prompt: string): Promise<BuildContextResultDto> {
  return apiFetch<BuildContextResultDto>(`/projects/${projectId}/context`, {
    method: "POST",
    body: JSON.stringify({ prompt }),
  });
}
