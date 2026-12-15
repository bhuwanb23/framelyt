import type { ArtifactDto } from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.1.3: explorer artifact actions. All calls go to the real API. */

export function renameArtifact(
  artifactId: string,
  title: string,
  expectedVersion: number,
): Promise<ArtifactDto> {
  return apiFetch<ArtifactDto>(`/artifacts/${artifactId}`, {
    method: "PATCH",
    body: JSON.stringify({ title, expectedVersion }),
  });
}

export function duplicateArtifact(artifactId: string): Promise<ArtifactDto> {
  return apiFetch<ArtifactDto>(`/artifacts/${artifactId}/duplicate`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function archiveArtifact(artifactId: string): Promise<ArtifactDto> {
  return apiFetch<ArtifactDto>(`/artifacts/${artifactId}/archive`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function restoreArtifact(artifactId: string): Promise<ArtifactDto> {
  return apiFetch<ArtifactDto>(`/artifacts/${artifactId}/restore-status`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}
