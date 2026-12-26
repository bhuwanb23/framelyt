import type {
  AiSlideEditInput,
  AiSlideEditResult,
  GenerateSlidesInput,
  NarrativeOutlineInput,
  PresentationGenerationResult,
  PresentationOutline,
  CreateFromTemplateInput,
  CreatePresentationInput,
  CreateSlideInput,
  DeleteSlideElementInput,
  DeleteSlideInput,
  PresentationDto,
  PresentationListQuery,
  PresentationRevisionDto,
  PresentationTransitionInput,
  ReorderSlidesInput,
  SlideElement,
  SlideReference,
  SlideVisualsResponse,
  AddSlideReferenceInput,
  ConvertDocumentInput,
  ConvertDocumentResult,
  DeckSourceIndexResponse,
  GenerateFromSourceInput,
  GenerateFromSourceResult,
  SpeakerNotesInput,
  SpeakerNotesResult,
  PresentationQualityReport,
  CreatePresentationBranchInput,
  CreatePresentationCommentInput,
  CreatePresentationExportInput,
  CreatePresentationShareInput,
  MergeSlidesInput,
  PresentationPublicBundle,
  PresentationShareCreated,
  PresentationShareDto,
  PresentationExportJobDto,
  PresentationActivityEntry,
  PresentationComment,
  ResolvePresentationCommentInput,
  NameRevisionInput,
  PresentationDiff,
  PresentationDiffQuery,
  RestorePresentationInput,
  ApplyRefreshInput,
  ApplyRefreshResult,
  PresentationStaleReport,
  RefreshProposalsResult,
  RemoveSlideReferenceInput,
  SlideReferencesResponse,
  SlideSummaryDto,
  UpdatePresentationInput,
  UpdateSlideInput,
  UpsertSlideElementInput,
} from "@onesource/shared";
import { apiFetch, apiFetchBlob } from "../api-client";

/** Stage 3.13 Presentation Studio client. */
const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const patch = (body: unknown): RequestInit => ({
  ...json(body),
  method: "PATCH",
});

/** Full slide content (mirrors the API PresentationSlideDto). */
export interface PresentationSlide {
  id: string;
  presentationId: string;
  order: number;
  layoutId: string | null;
  elements: SlideElement[];
  speakerNotes: string | null;
  references: SlideReference[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export function createPresentation(
  projectId: string,
  input: CreatePresentationInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/projects/${projectId}/presentations`, json(input));
}

export function createPresentationFromTemplate(
  projectId: string,
  input: CreateFromTemplateInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(
    `/projects/${projectId}/presentations/from-template`,
    json(input),
  );
}

export function generatePresentationSlides(
  deckId: string,
  input: GenerateSlidesInput,
): Promise<PresentationGenerationResult> {
  return apiFetch<PresentationGenerationResult>(
    `/presentations/${deckId}/generate-slides`,
    json(input),
  );
}

export function aiEditSlide(
  deckId: string,
  slideId: string,
  input: AiSlideEditInput,
): Promise<AiSlideEditResult> {
  return apiFetch<AiSlideEditResult>(
    `/presentations/${deckId}/slides/${slideId}/ai-edit`,
    json(input),
  );
}

/** 3.13.13: convert a Document Studio document into a deck + outline. */
export function convertDocumentToPresentation(
  projectId: string,
  input: ConvertDocumentInput,
): Promise<ConvertDocumentResult> {
  return apiFetch<ConvertDocumentResult>(
    `/projects/${projectId}/presentations/from-document`,
    json(input),
  );
}

/** 3.13.14: generate a deck + outline from another studio's entities. */
export function generatePresentationFromSource(
  projectId: string,
  input: GenerateFromSourceInput,
): Promise<GenerateFromSourceResult> {
  return apiFetch<GenerateFromSourceResult>(
    `/projects/${projectId}/presentations/from-source`,
    json(input),
  );
}

/** 3.13.15: generate grounded speaker notes for every slide. */
export function generateSpeakerNotes(
  deckId: string,
  input: SpeakerNotesInput,
): Promise<SpeakerNotesResult> {
  return apiFetch<SpeakerNotesResult>(`/presentations/${deckId}/speaker-notes`, json(input));
}

/** 3.13.16: deterministic quality report for a deck. */
export function getPresentationQuality(deckId: string): Promise<PresentationQualityReport> {
  return apiFetch<PresentationQualityReport>(`/presentations/${deckId}/quality`);
}

/** 3.13.16: AI narrative critique merged over deterministic findings. */
export function runQualityReview(
  deckId: string,
  audience?: string,
): Promise<PresentationQualityReport> {
  return apiFetch<PresentationQualityReport>(
    `/presentations/${deckId}/quality-review`,
    json({ audience }),
  );
}

/** 3.13.17: stale sweep — slides whose references moved upstream. */
export function getPresentationStale(deckId: string): Promise<PresentationStaleReport> {
  return apiFetch<PresentationStaleReport>(`/presentations/${deckId}/stale`);
}

/** 3.13.17: AI refresh proposals (advisory — nothing is written). */
export function requestRefreshProposals(deckId: string): Promise<RefreshProposalsResult> {
  return apiFetch<RefreshProposalsResult>(`/presentations/${deckId}/refresh-proposals`, json({}));
}

/** 3.13.17: apply accepted refresh proposals (version-checked). */
export function applyPresentationRefresh(
  deckId: string,
  input: ApplyRefreshInput,
): Promise<ApplyRefreshResult> {
  return apiFetch<ApplyRefreshResult>(`/presentations/${deckId}/apply-refresh`, json(input));
}

export function generatePresentationOutline(
  deckId: string,
  input: NarrativeOutlineInput,
): Promise<PresentationOutline> {
  return apiFetch<PresentationOutline>(`/presentations/${deckId}/narrative-outline`, json(input));
}

export function listPresentations(
  projectId: string,
  query: PresentationListQuery = {},
): Promise<PresentationDto[]> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.q) params.set("q", query.q);
  if (query.limit) params.set("limit", String(query.limit));
  const qs = params.toString();
  return apiFetch<PresentationDto[]>(`/projects/${projectId}/presentations${qs ? `?${qs}` : ""}`);
}

export function getPresentation(deckId: string): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}`);
}

export function updatePresentation(
  deckId: string,
  input: UpdatePresentationInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}`, patch(input));
}

export function transitionPresentation(
  deckId: string,
  input: PresentationTransitionInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}/transition`, json(input));
}

export function getPresentationHistory(deckId: string): Promise<PresentationRevisionDto[]> {
  return apiFetch<PresentationRevisionDto[]>(`/presentations/${deckId}/history`);
}

/** 3.13.18: name (or clear, label=null) a revision version. */
export function namePresentationRevision(
  deckId: string,
  version: number,
  input: NameRevisionInput,
): Promise<PresentationRevisionDto> {
  return apiFetch<PresentationRevisionDto>(`/presentations/${deckId}/history/${version}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/** 3.13.18: restore the deck to a revision snapshot. */
export function restorePresentation(
  deckId: string,
  input: RestorePresentationInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}/restore`, json(input));
}

/** 3.13.18: create a clone-based branch of the deck. */
export function createPresentationBranch(
  deckId: string,
  input: CreatePresentationBranchInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}/branches`, json(input));
}

/** 3.13.18: list the deck's branch group (root + branches). */
export function listPresentationBranches(deckId: string): Promise<PresentationDto[]> {
  return apiFetch<PresentationDto[]>(`/presentations/${deckId}/branches`);
}

/** 3.13.18: diff two revision snapshots. */
export function getPresentationDiff(
  deckId: string,
  query: PresentationDiffQuery,
): Promise<PresentationDiff> {
  const params = new URLSearchParams({
    fromVersion: String(query.fromVersion),
    toVersion: String(query.toVersion),
  });
  return apiFetch<PresentationDiff>(`/presentations/${deckId}/diff?${params.toString()}`);
}

/** 3.13.19: list review comments for a deck. */
export function listPresentationComments(deckId: string): Promise<PresentationComment[]> {
  return apiFetch<PresentationComment[]>(`/presentations/${deckId}/comments`);
}

/** 3.13.19: add a review comment (slide/element anchored, @mentions). */
export function createPresentationComment(
  deckId: string,
  input: CreatePresentationCommentInput,
): Promise<PresentationComment> {
  return apiFetch<PresentationComment>(`/presentations/${deckId}/comments`, json(input));
}

/** 3.13.19: resolve/reopen a comment. */
export function resolvePresentationComment(
  deckId: string,
  commentId: string,
  input: ResolvePresentationCommentInput,
): Promise<PresentationComment> {
  return apiFetch<PresentationComment>(
    `/presentations/${deckId}/comments/${commentId}/resolve`,
    json(input),
  );
}

/** 3.13.20: start (or reuse) an idempotent export job. */
export function createPresentationExport(
  deckId: string,
  input: CreatePresentationExportInput,
): Promise<PresentationExportJobDto> {
  return apiFetch<PresentationExportJobDto>(`/presentations/${deckId}/exports`, json(input));
}

/** 3.13.20: export job status (poll while QUEUED). */
export function getPresentationExport(
  deckId: string,
  exportId: string,
): Promise<PresentationExportJobDto> {
  return apiFetch<PresentationExportJobDto>(`/presentations/${deckId}/exports/${exportId}`);
}

/** 3.13.20: download a completed export artifact as a blob. */
export function downloadPresentationExport(
  deckId: string,
  exportId: string,
): Promise<{ blob: Blob; filename: string | null }> {
  return apiFetchBlob(`/presentations/${deckId}/exports/${exportId}/download`);
}

/** 3.13.21: create a share link (token returned exactly once). */
export function createPresentationShare(
  deckId: string,
  input: CreatePresentationShareInput,
): Promise<PresentationShareCreated> {
  return apiFetch<PresentationShareCreated>(`/presentations/${deckId}/shares`, json(input));
}

/** 3.13.21: list shares of a deck (no tokens). */
export function listPresentationShares(deckId: string): Promise<PresentationShareDto[]> {
  return apiFetch<PresentationShareDto[]>(`/presentations/${deckId}/shares`);
}

/** 3.13.21: revoke a share link. */
export function revokePresentationShare(
  deckId: string,
  shareId: string,
): Promise<PresentationShareDto> {
  return apiFetch<PresentationShareDto>(
    `/presentations/${deckId}/shares/${shareId}/revoke`,
    json({}),
  );
}

/** 3.13.21: public bundle for a share token (no auth). */
export function getPublicPresentationBundle(token: string): Promise<PresentationPublicBundle> {
  return apiFetch<PresentationPublicBundle>(`/shared-presentations/${token}`);
}

/** 3.13.19: deck activity history from the audit trail. */
export function getPresentationActivity(deckId: string): Promise<PresentationActivityEntry[]> {
  return apiFetch<PresentationActivityEntry[]>(`/presentations/${deckId}/activity`);
}

/** 3.13.18: selectively merge slides from a revision into the live deck. */
export function mergePresentationSlides(
  deckId: string,
  input: MergeSlidesInput,
): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}/merge-slides`, json(input));
}

export function listSlides(deckId: string): Promise<SlideSummaryDto[]> {
  return apiFetch<SlideSummaryDto[]>(`/presentations/${deckId}/slides`);
}

export function addSlide(deckId: string, input: CreateSlideInput): Promise<PresentationSlide> {
  return apiFetch<PresentationSlide>(`/presentations/${deckId}/slides`, json(input));
}

export function reorderSlides(deckId: string, input: ReorderSlidesInput): Promise<PresentationDto> {
  return apiFetch<PresentationDto>(`/presentations/${deckId}/slides/reorder`, json(input));
}

export function getSlide(slideId: string): Promise<PresentationSlide> {
  return apiFetch<PresentationSlide>(`/slides/${slideId}`);
}

/** 3.13.11: resolve live ROADMAP/METRIC/PRODUCT_REFERENCE bindings. */
export function getSlideVisuals(deckId: string, slideId: string): Promise<SlideVisualsResponse> {
  return apiFetch<SlideVisualsResponse>(`/presentations/${deckId}/slides/${slideId}/visuals`);
}

/** 3.13.12: evidence references for one slide, resolved + freshness-flagged. */
export function listSlideReferences(
  deckId: string,
  slideId: string,
): Promise<SlideReferencesResponse> {
  return apiFetch<SlideReferencesResponse>(`/presentations/${deckId}/slides/${slideId}/references`);
}

export function addSlideReference(
  deckId: string,
  slideId: string,
  input: AddSlideReferenceInput,
): Promise<SlideReferencesResponse> {
  return apiFetch<SlideReferencesResponse>(
    `/presentations/${deckId}/slides/${slideId}/references`,
    json(input),
  );
}

export function removeSlideReference(
  deckId: string,
  slideId: string,
  input: RemoveSlideReferenceInput,
): Promise<SlideReferencesResponse> {
  return apiFetch<SlideReferencesResponse>(
    `/presentations/${deckId}/slides/${slideId}/references`,
    { ...json(input), method: "DELETE" },
  );
}

/** 3.13.12: deck-level source index across all slides. */
export function getDeckSourceIndex(deckId: string): Promise<DeckSourceIndexResponse> {
  return apiFetch<DeckSourceIndexResponse>(`/presentations/${deckId}/references`);
}

export function updateSlide(slideId: string, input: UpdateSlideInput): Promise<PresentationSlide> {
  return apiFetch<PresentationSlide>(`/slides/${slideId}`, patch(input));
}

export function deleteSlide(
  slideId: string,
  input: DeleteSlideInput,
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/slides/${slideId}`, {
    ...json(input),
    method: "DELETE",
  });
}

export function addSlideElement(
  slideId: string,
  input: UpsertSlideElementInput,
): Promise<PresentationSlide> {
  return apiFetch<PresentationSlide>(`/slides/${slideId}/elements`, json(input));
}

export function updateSlideElement(
  slideId: string,
  elementId: string,
  input: UpsertSlideElementInput,
): Promise<PresentationSlide> {
  return apiFetch<PresentationSlide>(`/slides/${slideId}/elements/${elementId}`, {
    ...json(input),
    method: "PUT",
  });
}

export function deleteSlideElement(
  slideId: string,
  elementId: string,
  input: DeleteSlideElementInput,
): Promise<PresentationSlide> {
  return apiFetch<PresentationSlide>(`/slides/${slideId}/elements/${elementId}`, {
    ...json(input),
    method: "DELETE",
  });
}
