import type {
  AdoptElementsPreviewDto,
  AdoptElementsPreviewRequestInput,
  AiEditPreviewDto,
  AiEditPreviewRequestInput,
  AiRefreshPreviewRequestInput,
  CanvasDto,
  BranchCanvasRequestInput,
  CanvasActivityEntry,
  CanvasBranchSummary,
  CanvasCommentDto,
  CanvasDocumentDiffDto,
  CanvasExportResult,
  CanvasLinkDto,
  CanvasRevisionDetail,
  CanvasRevisionSummary,
  CanvasSummaryDto,
  CompareCanvasesRequestInput,
  CreateCanvasCommentRequestInput,
  CritiqueCanvasRequestInput,
  CritiqueReportDto,
  ConvertCanvasApplyRequestInput,
  ConvertCanvasPreviewDto,
  ConvertCanvasPreviewRequestInput,
  CreateCanvasRequestInput,
  CanvasTemplateSummary,
  DocumentDto,
  DuplicateCanvasRequestInput,
  FromArtifactPreviewDto,
  FromArtifactPreviewRequestInput,
  GenerateDiagramPreviewDto,
  ExportCanvasRequestInput,
  GenerateDiagramRequestInput,
  InstantiateCanvasFromTemplateRequestInput,
  ReplyCanvasCommentRequestInput,
  ResolveCanvasCommentRequestInput,
  ResolveCritiqueFindingsRequestInput,
  RestoreCanvasRevisionRequestInput,
  SaveCanvasRevisionRequestInput,
  SetRevisionLabelRequestInput,
  UpdateCanvasRequestInput,
  VisualOperationBatch,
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

// --- 3.6.8–3.6.14: AI, links, conversions (preview-first) -------------------

export function generateCanvasPreview(
  projectId: string,
  input: GenerateDiagramRequestInput,
): Promise<GenerateDiagramPreviewDto> {
  return apiFetch<GenerateDiagramPreviewDto>(`/projects/${projectId}/canvases/generate-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function aiEditPreview(
  canvasId: string,
  input: AiEditPreviewRequestInput,
): Promise<AiEditPreviewDto> {
  return apiFetch<AiEditPreviewDto>(`/canvases/${canvasId}/ai-edit-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function aiEditApply(canvasId: string, batch: VisualOperationBatch): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/canvases/${canvasId}/ai-edit/apply`, {
    method: "POST",
    body: JSON.stringify(batch),
  });
}

export function aiRefreshPreview(
  canvasId: string,
  input: AiRefreshPreviewRequestInput,
): Promise<AiEditPreviewDto> {
  return apiFetch<AiEditPreviewDto>(`/canvases/${canvasId}/ai-refresh-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getCanvasLinks(canvasId: string): Promise<CanvasLinkDto[]> {
  return apiFetch<CanvasLinkDto[]>(`/canvases/${canvasId}/links`);
}

export function convertCanvasPreview(
  canvasId: string,
  input: ConvertCanvasPreviewRequestInput,
): Promise<ConvertCanvasPreviewDto> {
  return apiFetch<ConvertCanvasPreviewDto>(`/canvases/${canvasId}/convert-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function convertCanvasApply(
  canvasId: string,
  input: ConvertCanvasApplyRequestInput,
): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(`/canvases/${canvasId}/convert/apply`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function fromArtifactPreview(
  projectId: string,
  input: FromArtifactPreviewRequestInput,
): Promise<FromArtifactPreviewDto> {
  return apiFetch<FromArtifactPreviewDto>(`/projects/${projectId}/canvases/from-artifact-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// --- 3.6.15 history / branching -----------------------------------------

export function restoreCanvasRevision(
  canvasId: string,
  version: number,
  input: RestoreCanvasRevisionRequestInput,
): Promise<CanvasDto> {
  return apiFetch<CanvasDto>(`/canvases/${canvasId}/revisions/${version}/restore`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function setCanvasRevisionLabel(
  canvasId: string,
  version: number,
  input: SetRevisionLabelRequestInput,
): Promise<CanvasRevisionSummary> {
  return apiFetch<CanvasRevisionSummary>(`/canvases/${canvasId}/revisions/${version}/label`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function compareCanvasRevisions(
  canvasId: string,
  left: number,
  right: number,
): Promise<CanvasDocumentDiffDto> {
  return apiFetch<CanvasDocumentDiffDto>(
    `/canvases/${canvasId}/revisions/${left}/compare/${right}`,
  );
}

export function compareCanvases(
  input: CompareCanvasesRequestInput,
): Promise<CanvasDocumentDiffDto> {
  return apiFetch<CanvasDocumentDiffDto>(`/canvases/compare`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createCanvasBranch(
  canvasId: string,
  input: BranchCanvasRequestInput,
): Promise<CanvasBranchSummary> {
  return apiFetch<CanvasBranchSummary>(`/canvases/${canvasId}/branches`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listCanvasBranches(canvasId: string): Promise<CanvasBranchSummary[]> {
  return apiFetch<CanvasBranchSummary[]>(`/canvases/${canvasId}/branches`);
}

export function adoptElementsPreview(
  canvasId: string,
  input: AdoptElementsPreviewRequestInput,
): Promise<AdoptElementsPreviewDto> {
  return apiFetch<AdoptElementsPreviewDto>(`/canvases/${canvasId}/adopt-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// --- 3.6.16 comments + activity ------------------------------------------

export function listCanvasComments(canvasId: string): Promise<CanvasCommentDto[]> {
  return apiFetch<CanvasCommentDto[]>(`/canvases/${canvasId}/comments`);
}

export function createCanvasComment(
  canvasId: string,
  input: CreateCanvasCommentRequestInput,
): Promise<CanvasCommentDto> {
  return apiFetch<CanvasCommentDto>(`/canvases/${canvasId}/comments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function replyCanvasComment(
  canvasId: string,
  commentId: string,
  input: ReplyCanvasCommentRequestInput,
): Promise<CanvasCommentDto> {
  return apiFetch<CanvasCommentDto>(`/canvases/${canvasId}/comments/${commentId}/replies`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function resolveCanvasComment(
  canvasId: string,
  commentId: string,
  input: ResolveCanvasCommentRequestInput,
): Promise<CanvasCommentDto> {
  return apiFetch<CanvasCommentDto>(`/canvases/${canvasId}/comments/${commentId}/resolve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listCanvasActivity(canvasId: string): Promise<CanvasActivityEntry[]> {
  return apiFetch<CanvasActivityEntry[]>(`/canvases/${canvasId}/activity`);
}

// --- 3.6.19 critique ------------------------------------------------------

export function critiqueCanvas(
  canvasId: string,
  input: CritiqueCanvasRequestInput,
): Promise<CritiqueReportDto> {
  return apiFetch<CritiqueReportDto>(`/canvases/${canvasId}/critique`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getCanvasCritique(canvasId: string): Promise<CritiqueReportDto | null> {
  return apiFetch<CritiqueReportDto | null>(`/canvases/${canvasId}/critique`);
}

export function resolveCritiqueFindings(
  canvasId: string,
  input: ResolveCritiqueFindingsRequestInput,
): Promise<CritiqueReportDto> {
  return apiFetch<CritiqueReportDto>(`/canvases/${canvasId}/critique/resolve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// --- 3.6.18 export --------------------------------------------------------

export function exportCanvas(
  canvasId: string,
  input: ExportCanvasRequestInput,
): Promise<CanvasExportResult> {
  return apiFetch<CanvasExportResult>(`/canvases/${canvasId}/export`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
