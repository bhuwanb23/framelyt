import type {
  CanvasDto,
  CanvasRevisionDetail,
  CanvasRevisionSummary,
  CanvasSummaryDto,
  CreateCanvasRequestInput,
  CanvasTemplateSummary,
  DuplicateCanvasRequestInput,
  InstantiateCanvasFromTemplateRequestInput,
  SaveCanvasRevisionRequestInput,
  UpdateCanvasRequestInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

/**
 * 3.6.2: Canvas Studio API client.
 * Revision saves are optimistic: the caller passes the revision it loaded
 * as `expectedRevision`; a 409 means someone else saved first.
 */

export function createCanvas(
  projectId: string,
  input: CreateCanvasRequestInput,
): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/projects/${projectId}/canvases`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listCanvases(projectId: string): Promise<CanvasSummaryDto[]> {
  return apiFetch<CanvasSummaryDto[]>(`/projects/${projectId}/canvases`);
}

export function getCanvas(canvasId: string): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/canvases/${canvasId}`);
}

export function updateCanvas(
  canvasId: string,
  input: UpdateCanvasRequestInput,
): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/canvases/${canvasId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function saveCanvasRevision(
  canvasId: string,
  input: SaveCanvasRevisionRequestInput,
): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/canvases/${canvasId}/revisions`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function listCanvasRevisions(canvasId: string): Promise<CanvasRevisionSummary[]> {
  return apiFetch<CanvasRevisionSummary[]>(`/canvases/${canvasId}/revisions`);
}

export function getCanvasRevision(
  canvasId: string,
  version: number,
): Promise<CanvasRevisionDetail> {
  return apiFetch<CanvasRevisionDetail>(`/canvases/${canvasId}/revisions/${version}`);
}

export function duplicateCanvas(
  canvasId: string,
  input: DuplicateCanvasRequestInput = {},
): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/canvases/${canvasId}/duplicate`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listCanvasTemplates(projectId: string): Promise<CanvasTemplateSummary[]> {
  return apiFetch<CanvasTemplateSummary[]>(`/projects/${projectId}/canvases/templates`);
}

export function instantiateCanvasFromTemplate(
  projectId: string,
  input: InstantiateCanvasFromTemplateRequestInput,
): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/projects/${projectId}/canvases/from-template`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
