import type { ArtifactDto } from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.1.3 + 3.1.4: artifact reads and explorer and editor actions. */

export function getArtifact(artifactId: string): Promise<ArtifactDto> {
  return apiFetch<ArtifactDto>(`/artifacts/${artifactId}`);
}

export function updateArtifactContent(
  artifactId: string,
  title: string,
  content: string,
  expectedVersion: number,
): Promise<ArtifactDto> {
  return apiFetch<ArtifactDto>(`/artifacts/${artifactId}`, {
    method: "PATCH",
    body: JSON.stringify({ title, content, expectedVersion }),
  });
}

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
