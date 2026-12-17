import type {
  CreateDocumentInput,
  DocumentDto,
  DocumentSummaryDto,
  DocumentTemplateDto,
  DuplicateDocumentInput,
  GenerateDocumentPreviewDto,
  GenerateDocumentRequestInput,
  GenerateSectionRequestInput,
  GenerateSectionResultDto,
  InstantiateTemplateInput,
  ReviseSuggestionRequestInput,
  SuggestEditRequestInput,
  SuggestEditResultDto,
  UpdateDocumentInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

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
