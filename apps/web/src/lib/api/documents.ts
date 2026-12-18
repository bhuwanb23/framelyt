import type {
  ApplyPartialRequestInput,
  ApplyPartialResultDto,
  CitationResolutionDto,
  CreateCommentRequestInput,
  CreateDocumentBranchInput,
  CreateDocumentInput,
  DocumentBranchCompareDto,
  DocumentBranchDto,
  DocumentCommentDto,
  DocumentDto,
  DocumentImpactEntryDto,
  DocumentExportFormat,
  DocumentReferenceResolutionDto,
  DocumentSummaryDto,
  DocumentTemplateDto,
  DuplicateDocumentInput,
  EmbedResolutionDto,
  GenerateDocumentPreviewDto,
  GenerateDocumentRequestInput,
  GenerateSectionRequestInput,
  GenerateSectionResultDto,
  ImportDocumentRequestInput,
  ImportDocumentResultDto,
  InstantiateTemplateInput,
  LabelVersionRequestInput,
  LabelVersionResultDto,
  QualityReportDto,
  ReplyCommentRequestInput,
  ResolveCommentRequestInput,
  ResolveFindingRequestInput,
  RunQualityReportRequestInput,
  ReviseSuggestionRequestInput,
  StagedChangeDto,
  SuggestEditRequestInput,
  SuggestEditResultDto,
  UpdateDocumentInput,
} from "@onesource/shared";
import { apiFetch, apiFetchBlob } from "../api-client";

/** 3.4.2+: Document Studio API client (documents are artifacts 1:1). */

export function createDocument(
  projectId: string,
  input: CreateDocumentInput,
): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(`/projects/${projectId}/documents`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listDocuments(projectId: string): Promise<DocumentSummaryDto[]> {
  return apiFetch<DocumentSummaryDto[]>(`/projects/${projectId}/documents`);
}

export function getDocument(artifactId: string): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(`/documents/${artifactId}`);
}

export function updateDocument(
  artifactId: string,
  input: UpdateDocumentInput,
): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(`/documents/${artifactId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function duplicateDocument(
  artifactId: string,
  input: DuplicateDocumentInput = {},
): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(`/documents/${artifactId}/duplicate`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// 3.4.5: document templates.

export function listTemplates(projectId: string): Promise<DocumentTemplateDto[]> {
  return apiFetch<DocumentTemplateDto[]>(`/projects/${projectId}/templates`);
}

export function instantiateTemplate(
  templateId: string,
  input: InstantiateTemplateInput,
): Promise<DocumentDto> {
  return apiFetch<DocumentDto>(`/templates/${templateId}/instantiate`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// 3.4.6: AI generation (preview first; nothing persists until create).

export function generateDocumentPreview(
  projectId: string,
  input: GenerateDocumentRequestInput,
): Promise<GenerateDocumentPreviewDto> {
  return apiFetch<GenerateDocumentPreviewDto>(`/projects/${projectId}/documents/generate`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function generateSection(
  artifactId: string,
  input: GenerateSectionRequestInput,
): Promise<GenerateSectionResultDto> {
  return apiFetch<GenerateSectionResultDto>(`/documents/${artifactId}/generate-section`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// 3.4.7: inline AI editing (suggestions stage server-side; accept/reject
// go through the staged-changes endpoints).

export function suggestEdit(
  artifactId: string,
  input: SuggestEditRequestInput,
): Promise<SuggestEditResultDto> {
  return apiFetch<SuggestEditResultDto>(`/documents/${artifactId}/suggest-edit`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function reviseSuggestion(
  artifactId: string,
  input: ReviseSuggestionRequestInput,
): Promise<SuggestEditResultDto> {
  return apiFetch<SuggestEditResultDto>(`/documents/${artifactId}/suggest-edit/revise`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// 3.4.13: accept individual staged changes + review history.

export function applyPartialSuggestion(
  artifactId: string,
  input: ApplyPartialRequestInput,
): Promise<ApplyPartialResultDto> {
  return apiFetch<ApplyPartialResultDto>(`/documents/${artifactId}/suggest-edit/apply-partial`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getReviewHistory(artifactId: string): Promise<StagedChangeDto[]> {
  return apiFetch<StagedChangeDto[]>(`/documents/${artifactId}/review-history`);
}

// 3.4.9–3.4.11: reference/citation/embed resolution (read-only).

export function getReferenceResolutions(
  artifactId: string,
): Promise<DocumentReferenceResolutionDto[]> {
  return apiFetch<DocumentReferenceResolutionDto[]>(`/documents/${artifactId}/references`);
}

export function getCitationResolutions(artifactId: string): Promise<CitationResolutionDto[]> {
  return apiFetch<CitationResolutionDto[]>(`/documents/${artifactId}/citations`);
}

export function getEmbedResolutions(artifactId: string): Promise<EmbedResolutionDto[]> {
  return apiFetch<EmbedResolutionDto[]>(`/documents/${artifactId}/embeds`);
}

// 3.4.14: Living Documents deterministic impact scan.

export function getDocumentImpact(artifactId: string): Promise<DocumentImpactEntryDto[]> {
  return apiFetch<DocumentImpactEntryDto[]>(`/documents/${artifactId}/impact`);
}

// 3.4.15: quality intelligence.

export function runQualityReport(
  artifactId: string,
  input: RunQualityReportRequestInput,
): Promise<QualityReportDto> {
  return apiFetch<QualityReportDto>(`/documents/${artifactId}/quality/report`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getLatestQualityReport(artifactId: string): Promise<QualityReportDto> {
  return apiFetch<QualityReportDto>(`/documents/${artifactId}/quality/report`);
}

// 3.4.16: comments & review feedback.

export function createDocumentComment(
  artifactId: string,
  input: CreateCommentRequestInput,
): Promise<DocumentCommentDto> {
  return apiFetch<DocumentCommentDto>(`/documents/${artifactId}/comments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listDocumentComments(artifactId: string): Promise<DocumentCommentDto[]> {
  return apiFetch<DocumentCommentDto[]>(`/documents/${artifactId}/comments`);
}

export function replyDocumentComment(
  artifactId: string,
  commentId: string,
  input: ReplyCommentRequestInput,
): Promise<DocumentCommentDto> {
  return apiFetch<DocumentCommentDto>(`/documents/${artifactId}/comments/${commentId}/replies`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function setDocumentCommentResolved(
  artifactId: string,
  commentId: string,
  input: ResolveCommentRequestInput,
): Promise<DocumentCommentDto> {
  return apiFetch<DocumentCommentDto>(`/documents/${artifactId}/comments/${commentId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function resolveQualityFinding(
  artifactId: string,
  reportId: string,
  input: ResolveFindingRequestInput,
): Promise<QualityReportDto> {
  return apiFetch<QualityReportDto>(`/documents/${artifactId}/quality/report/${reportId}/resolve`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

// 3.4.12: name/note a revision (history never deleted; restore stays copy-forward).

export function labelDocumentVersion(
  artifactId: string,
  version: number,
  input: LabelVersionRequestInput,
): Promise<LabelVersionResultDto> {
  return apiFetch<LabelVersionResultDto>(`/documents/${artifactId}/versions/${version}/label`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

// 3.4.17: export (binary download) + import (JSON; binary formats base64).
const EXPORT_EXT: Record<DocumentExportFormat, string> = {
  markdown: "md",
  html: "html",
  text: "txt",
  docx: "docx",
  pdf: "pdf",
};

export async function exportDocument(
  artifactId: string,
  format: DocumentExportFormat,
): Promise<{ blob: Blob; filename: string }> {
  const { blob, filename } = await apiFetchBlob(`/documents/${artifactId}/export`, {
    method: "POST",
    body: JSON.stringify({ format }),
  });
  return { blob, filename: filename ?? `document.${EXPORT_EXT[format]}` };
}

export function importDocument(
  projectId: string,
  input: ImportDocumentRequestInput,
): Promise<ImportDocumentResultDto> {
  return apiFetch<ImportDocumentResultDto>(`/projects/${projectId}/documents/import`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// 3.4.18: lean Document Branches (duplicate-backed; read-only compare).

export function createDocumentBranch(
  artifactId: string,
  input: CreateDocumentBranchInput,
): Promise<DocumentBranchDto> {
  return apiFetch<DocumentBranchDto>(`/documents/${artifactId}/branch`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listDocumentBranches(artifactId: string): Promise<DocumentBranchDto[]> {
  return apiFetch<DocumentBranchDto[]>(`/documents/${artifactId}/branches`);
}

export function compareDocumentBranch(
  artifactId: string,
  branchArtifactId: string,
): Promise<DocumentBranchCompareDto> {
  return apiFetch<DocumentBranchCompareDto>(
    `/documents/${artifactId}/branches/${branchArtifactId}/compare`,
  );
}
