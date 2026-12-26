import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  aiSlideEditInputSchema,
  createFromTemplateInputSchema,
  generateSlidesInputSchema,
  narrativeOutlineInputSchema,
  createPresentationInputSchema,
  createSlideInputSchema,
  deleteSlideElementInputSchema,
  deleteSlideInputSchema,
  presentationListQuerySchema,
  presentationTransitionInputSchema,
  reorderSlidesInputSchema,
  updatePresentationInputSchema,
  updateSlideInputSchema,
  upsertSlideElementInputSchema,
  type CreateFromTemplateInput,
  type CreatePresentationInput,
  type CreateSlideInput,
  type DeleteSlideElementInput,
  type AiSlideEditInput,
  type AiSlideEditResult,
  type DeleteSlideInput,
  type GenerateSlidesInput,
  type NarrativeOutlineInput,
  type PresentationDto,
  type PresentationGenerationResult,
  type PresentationQualityReport,
  type PresentationStaleReport,
  type RefreshProposalsResult,
  type ApplyRefreshInput,
  type ApplyRefreshResult,
  applyRefreshInputSchema,
  requestRefreshProposalsInputSchema,
  type RequestRefreshProposalsInput,
  type CreatePresentationBranchInput,
  type MergeSlidesInput,
  type NameRevisionInput,
  type PresentationDiff,
  type PresentationDiffQuery,
  type RestorePresentationInput,
  createPresentationBranchInputSchema,
  createPresentationCommentInputSchema,
  createPresentationExportInputSchema,
  createPresentationShareInputSchema,
  mergeSlidesInputSchema,
  type CreatePresentationShareInput,
  type PresentationShareCreated,
  type PresentationShareDto,
  type CreatePresentationExportInput,
  type PresentationExportJobDto,
  resolvePresentationCommentInputSchema,
  updatePresentationCommentInputSchema,
  type CreatePresentationCommentInput,
  type PresentationActivityEntry,
  type PresentationComment,
  type ResolvePresentationCommentInput,
  type UpdatePresentationCommentInput,
  nameRevisionInputSchema,
  presentationDiffQuerySchema,
  restorePresentationInputSchema,
  type SlideVisualsResponse,
  type AddSlideReferenceInput,
  type DeckSourceIndexResponse,
  type RemoveSlideReferenceInput,
  type SlideReferencesResponse,
  addSlideReferenceInputSchema,
  convertDocumentInputSchema,
  removeSlideReferenceInputSchema,
  type ConvertDocumentInput,
  type ConvertDocumentResult,
  type GenerateFromSourceInput,
  type GenerateFromSourceResult,
  generateFromSourceInputSchema,
  type SpeakerNotesInput,
  type SpeakerNotesResult,
  speakerNotesInputSchema,
  type PresentationOutline,
  type PresentationListQuery,
  type PresentationRevisionDto,
  type PresentationTransitionInput,
  type ReorderSlidesInput,
  type SlideSummaryDto,
  type UpdatePresentationInput,
  type UpdateSlideInput,
  type UpsertSlideElementInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { PresentationsEditingService } from "./presentations-editing.service.js";
import { PresentationsGenerationService } from "./presentations-generation.service.js";
import { PresentationsNarrativeService } from "./presentations-narrative.service.js";
import { PresentationsService } from "./presentations.service.js";
import { PresentationsVisualsService } from "./presentations-visuals.service.js";
import { PresentationsEvidenceService } from "./presentations-evidence.service.js";
import { PresentationsConversionService } from "./presentations-conversion.service.js";
import { PresentationsSourceService } from "./presentations-source.service.js";
import { PresentationsNotesService } from "./presentations-notes.service.js";
import {
  PresentationsQualityService,
  qualityReviewInputSchema,
  type QualityReviewInput,
} from "./presentations-quality.service.js";
import { PresentationsLivingService } from "./presentations-living.service.js";
import { PresentationsVersionsService } from "./presentations-versions.service.js";
import { PresentationsCommentsService } from "./presentations-comments.service.js";
import { PresentationsExportService } from "./presentations-export.service.js";
import { PresentationsSharingService } from "./presentations-sharing.service.js";

/** Minimal structural slice of the Express response used for binary export. */
interface BinaryResponse {
  setHeader(name: string, value: string): void;
  status(code: number): BinaryResponse;
  send(body: Buffer): void;
}
import type { PresentationSlideDto } from "./presentations.mappers.js";

@ApiTags("presentations")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class PresentationsController {
  constructor(
    @Inject(PresentationsService)
    private readonly presentations: PresentationsService,
    @Inject(PresentationsNarrativeService)
    private readonly narrative: PresentationsNarrativeService,
    @Inject(PresentationsGenerationService)
    private readonly generation: PresentationsGenerationService,
    @Inject(PresentationsEditingService)
    private readonly editing: PresentationsEditingService,
    @Inject(PresentationsVisualsService)
    private readonly visuals: PresentationsVisualsService,
    @Inject(PresentationsEvidenceService)
    private readonly evidence: PresentationsEvidenceService,
    @Inject(PresentationsConversionService)
    private readonly conversion: PresentationsConversionService,
    @Inject(PresentationsSourceService)
    private readonly source: PresentationsSourceService,
    @Inject(PresentationsNotesService)
    private readonly notes: PresentationsNotesService,
    @Inject(PresentationsQualityService)
    private readonly quality: PresentationsQualityService,
    @Inject(PresentationsLivingService)
    private readonly living: PresentationsLivingService,
    @Inject(PresentationsVersionsService)
    private readonly versions: PresentationsVersionsService,
    @Inject(PresentationsCommentsService)
    private readonly comments: PresentationsCommentsService,
    @Inject(PresentationsExportService)
    private readonly exports: PresentationsExportService,
    @Inject(PresentationsSharingService)
    private readonly sharing: PresentationsSharingService,
  ) {}

  @Post("projects/:id/presentations")
  @ApiOperation({ summary: "Create a presentation deck (3.13.2)" })
  createPresentation(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createPresentationInputSchema))
    body: CreatePresentationInput,
  ): Promise<PresentationDto> {
    return this.presentations.createPresentation(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/presentations/from-template")
  @ApiOperation({ summary: "Create a presentation from a template (3.13.7)" })
  createPresentationFromTemplate(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createFromTemplateInputSchema))
    body: CreateFromTemplateInput,
  ): Promise<PresentationDto> {
    return this.presentations.createPresentationFromTemplate(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/presentations/from-document")
  @ApiOperation({ summary: "Convert a Document Studio document into a deck + outline (3.13.13)" })
  convertDocument(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(convertDocumentInputSchema))
    body: ConvertDocumentInput,
  ): Promise<ConvertDocumentResult> {
    return this.conversion.convertDocument(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/presentations/from-source")
  @ApiOperation({ summary: "Generate a presentation from another studio's entities (3.13.14)" })
  generateFromSource(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(generateFromSourceInputSchema))
    body: GenerateFromSourceInput,
  ): Promise<GenerateFromSourceResult> {
    return this.source.generateFromSource(req.user?.id ?? "", projectId, body);
  }

  @Post("presentations/:id/speaker-notes")
  @ApiOperation({ summary: "Generate grounded speaker notes for every slide (3.13.15)" })
  generateSpeakerNotes(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(speakerNotesInputSchema))
    body: SpeakerNotesInput,
  ): Promise<SpeakerNotesResult> {
    return this.notes.generateSpeakerNotes(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/quality")
  @ApiOperation({ summary: "Deterministic quality report for a deck (3.13.16)" })
  getQuality(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationQualityReport> {
    return this.quality.getQuality(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/quality-review")
  @ApiOperation({ summary: "AI narrative critique merged with deterministic findings (3.13.16)" })
  reviewQuality(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(qualityReviewInputSchema))
    body: QualityReviewInput,
  ): Promise<PresentationQualityReport> {
    return this.quality.reviewQuality(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/stale")
  @ApiOperation({ summary: "Living Presentations stale sweep (3.13.17)" })
  getStaleReport(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationStaleReport> {
    return this.living.getStaleReport(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/refresh-proposals")
  @ApiOperation({
    summary: "Propose refreshed elements for stale slides — never auto-applied (3.13.17)",
  })
  requestRefreshProposals(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(requestRefreshProposalsInputSchema))
    _body: RequestRefreshProposalsInput,
  ): Promise<RefreshProposalsResult> {
    return this.living.requestRefreshProposals(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/apply-refresh")
  @ApiOperation({ summary: "Apply accepted refresh proposals (3.13.17)" })
  applyRefresh(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(applyRefreshInputSchema))
    body: ApplyRefreshInput,
  ): Promise<ApplyRefreshResult> {
    return this.living.applyRefresh(req.user?.id ?? "", deckId, body);
  }

  @Patch("presentations/:id/history/:version")
  @ApiOperation({ summary: "Name (or clear) a version (3.13.18)" })
  nameRevision(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("version") version: string,
    @Body(new ZodValidationPipe(nameRevisionInputSchema))
    body: NameRevisionInput,
  ): Promise<PresentationRevisionDto> {
    return this.versions.nameRevision(req.user?.id ?? "", deckId, version, body);
  }

  @Post("presentations/:id/restore")
  @ApiOperation({ summary: "Restore the deck to a revision snapshot (3.13.18)" })
  restorePresentation(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(restorePresentationInputSchema))
    body: RestorePresentationInput,
  ): Promise<PresentationDto> {
    return this.versions.restorePresentation(req.user?.id ?? "", deckId, body);
  }

  @Post("presentations/:id/branches")
  @ApiOperation({ summary: "Clone-based branch of this deck (3.13.18)" })
  createBranch(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(createPresentationBranchInputSchema))
    body: CreatePresentationBranchInput,
  ): Promise<PresentationDto> {
    return this.versions.createBranch(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/branches")
  @ApiOperation({ summary: "List this deck's branch group (3.13.18)" })
  listBranches(@Req() req: AuthedRequest, @Param("id") deckId: string): Promise<PresentationDto[]> {
    return this.versions.listBranches(req.user?.id ?? "", deckId);
  }

  @Get("presentations/:id/diff")
  @ApiOperation({ summary: "Diff two revision snapshots (3.13.18)" })
  getDiff(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Query(new ZodValidationPipe(presentationDiffQuerySchema))
    query: PresentationDiffQuery,
  ): Promise<PresentationDiff> {
    return this.versions.getDiff(req.user?.id ?? "", deckId, query);
  }

  @Post("presentations/:id/merge-slides")
  @ApiOperation({ summary: "Selectively merge slides from a revision (3.13.18)" })
  mergeSlides(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(mergeSlidesInputSchema))
    body: MergeSlidesInput,
  ): Promise<PresentationDto> {
    return this.versions.mergeSlides(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/comments")
  @ApiOperation({ summary: "List review comments (3.13.19)" })
  listComments(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationComment[]> {
    return this.comments.listComments(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/comments")
  @ApiOperation({
    summary: "Add a review comment (slide/element anchored, @mentions resolved) (3.13.19)",
  })
  createComment(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(createPresentationCommentInputSchema))
    body: CreatePresentationCommentInput,
  ): Promise<PresentationComment> {
    return this.comments.createComment(req.user?.id ?? "", deckId, body);
  }

  @Patch("presentations/:id/comments/:commentId")
  @ApiOperation({ summary: "Edit own comment (author only) (3.13.19)" })
  updateComment(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(updatePresentationCommentInputSchema))
    body: UpdatePresentationCommentInput,
  ): Promise<PresentationComment> {
    return this.comments.updateComment(req.user?.id ?? "", deckId, commentId, body);
  }

  @Post("presentations/:id/comments/:commentId/resolve")
  @ApiOperation({ summary: "Resolve/reopen a comment (3.13.19)" })
  resolveComment(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(resolvePresentationCommentInputSchema))
    body: ResolvePresentationCommentInput,
  ): Promise<PresentationComment> {
    return this.comments.resolveComment(req.user?.id ?? "", deckId, commentId, body);
  }

  @Delete("presentations/:id/comments/:commentId")
  @ApiOperation({ summary: "Delete own comment (author only) (3.13.19)" })
  deleteComment(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("commentId") commentId: string,
  ): Promise<{ deleted: true }> {
    return this.comments.deleteComment(req.user?.id ?? "", deckId, commentId);
  }

  @Get("presentations/:id/activity")
  @ApiOperation({ summary: "Deck activity history from the audit trail (3.13.19)" })
  getActivity(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationActivityEntry[]> {
    return this.comments.getActivity(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/exports")
  @ApiOperation({ summary: "Start (or reuse) an idempotent export job (3.13.20)" })
  createExport(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(createPresentationExportInputSchema))
    body: CreatePresentationExportInput,
  ): Promise<PresentationExportJobDto> {
    return this.exports.createExport(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/exports")
  @ApiOperation({ summary: "List export jobs for a deck (3.13.20)" })
  listExports(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationExportJobDto[]> {
    return this.exports.listExports(req.user?.id ?? "", deckId);
  }

  @Get("presentations/:id/exports/:exportId")
  @ApiOperation({ summary: "Export job status (3.13.20)" })
  getExport(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("exportId") exportId: string,
  ): Promise<PresentationExportJobDto> {
    return this.exports.getExport(req.user?.id ?? "", deckId, exportId);
  }

  @Get("presentations/:id/exports/:exportId/download")
  @ApiOperation({ summary: "Download a completed export artifact (3.13.20)" })
  async downloadExport(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("exportId") exportId: string,
    @Res() res: BinaryResponse,
  ): Promise<void> {
    const out = await this.exports.downloadExport(req.user?.id ?? "", deckId, exportId);
    res.setHeader("Content-Type", out.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${out.fileName}"`);
    res.setHeader("Content-Length", String(out.buffer.length));
    res.status(200).send(out.buffer);
  }

  @Post("presentations/:id/shares")
  @ApiOperation({ summary: "Create a share link (token returned once) (3.13.21)" })
  createShare(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(createPresentationShareInputSchema))
    body: CreatePresentationShareInput,
  ): Promise<PresentationShareCreated> {
    return this.sharing.createShare(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/shares")
  @ApiOperation({ summary: "List shares of a presentation (no tokens) (3.13.21)" })
  listShares(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationShareDto[]> {
    return this.sharing.listShares(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/shares/:shareId/revoke")
  @ApiOperation({ summary: "Revoke a share link (3.13.21)" })
  revokeShare(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("shareId") shareId: string,
  ): Promise<PresentationShareDto> {
    return this.sharing.revokeShare(req.user?.id ?? "", deckId, shareId);
  }

  @Post("presentations/:id/narrative-outline")
  @ApiOperation({ summary: "Generate an AI narrative outline (3.13.8)" })
  generateNarrativeOutline(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(narrativeOutlineInputSchema))
    body: NarrativeOutlineInput,
  ): Promise<PresentationOutline> {
    return this.narrative.generateOutline(req.user?.id ?? "", deckId, body);
  }

  @Post("presentations/:id/generate-slides")
  @ApiOperation({ summary: "Generate slides from an outline (3.13.9)" })
  generateSlides(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(generateSlidesInputSchema))
    body: GenerateSlidesInput,
  ): Promise<PresentationGenerationResult> {
    return this.generation.generateSlides(req.user?.id ?? "", deckId, body);
  }

  @Post("presentations/:id/slides/:slideId/ai-edit")
  @ApiOperation({ summary: "AI-edit one slide with typed operations (3.13.10)" })
  aiEditSlide(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("slideId") slideId: string,
    @Body(new ZodValidationPipe(aiSlideEditInputSchema))
    body: AiSlideEditInput,
  ): Promise<AiSlideEditResult> {
    return this.editing.editSlide(req.user?.id ?? "", deckId, slideId, body);
  }

  @Get("presentations/:id/slides/:slideId/visuals")
  @ApiOperation({ summary: "Resolve live visual bindings for one slide (3.13.11)" })
  getSlideVisuals(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("slideId") slideId: string,
  ): Promise<SlideVisualsResponse> {
    return this.visuals.getSlideVisuals(req.user?.id ?? "", deckId, slideId);
  }

  @Get("presentations/:id/slides/:slideId/references")
  @ApiOperation({ summary: "List resolved evidence references for one slide (3.13.12)" })
  listSlideReferences(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("slideId") slideId: string,
  ): Promise<SlideReferencesResponse> {
    return this.evidence.listSlideReferences(req.user?.id ?? "", deckId, slideId);
  }

  @Post("presentations/:id/slides/:slideId/references")
  @ApiOperation({ summary: "Attach an evidence reference, stamped at the live version (3.13.12)" })
  addSlideReference(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("slideId") slideId: string,
    @Body(new ZodValidationPipe(addSlideReferenceInputSchema))
    body: AddSlideReferenceInput,
  ): Promise<SlideReferencesResponse> {
    return this.evidence.addSlideReference(req.user?.id ?? "", deckId, slideId, body);
  }

  @Delete("presentations/:id/slides/:slideId/references")
  @ApiOperation({ summary: "Detach an evidence reference from a slide (3.13.12)" })
  removeSlideReference(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Param("slideId") slideId: string,
    @Body(new ZodValidationPipe(removeSlideReferenceInputSchema))
    body: RemoveSlideReferenceInput,
  ): Promise<SlideReferencesResponse> {
    return this.evidence.removeSlideReference(req.user?.id ?? "", deckId, slideId, body);
  }

  @Get("presentations/:id/references")
  @ApiOperation({ summary: "Deck-level evidence source index (3.13.12)" })
  getDeckSourceIndex(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<DeckSourceIndexResponse> {
    return this.evidence.getDeckSourceIndex(req.user?.id ?? "", deckId);
  }

  @Get("projects/:id/presentations")
  @ApiOperation({ summary: "List presentations (status/search filters)" })
  listPresentations(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query(new ZodValidationPipe(presentationListQuerySchema))
    query: PresentationListQuery,
  ): Promise<PresentationDto[]> {
    return this.presentations.listPresentations(req.user?.id ?? "", projectId, query);
  }

  @Get("presentations/:id")
  @ApiOperation({ summary: "Get one presentation deck" })
  getPresentation(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationDto> {
    return this.presentations.getPresentation(req.user?.id ?? "", deckId);
  }

  @Patch("presentations/:id")
  @ApiOperation({ summary: "Update a deck (optimistic version check, revision written)" })
  updatePresentation(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(updatePresentationInputSchema))
    body: UpdatePresentationInput,
  ): Promise<PresentationDto> {
    return this.presentations.updatePresentation(req.user?.id ?? "", deckId, body);
  }

  @Post("presentations/:id/transition")
  @ApiOperation({
    summary: "Presentation status transition (submit/approve/publish/archive/reopen)",
  })
  transitionPresentation(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(presentationTransitionInputSchema))
    body: PresentationTransitionInput,
  ): Promise<PresentationDto> {
    return this.presentations.transitionPresentation(req.user?.id ?? "", deckId, body);
  }

  @Get("presentations/:id/history")
  @ApiOperation({ summary: "Presentation revision history" })
  getHistory(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
  ): Promise<PresentationRevisionDto[]> {
    return this.presentations.getHistory(req.user?.id ?? "", deckId);
  }

  @Get("presentations/:id/slides")
  @ApiOperation({ summary: "List slide summaries in deck order" })
  listSlides(@Req() req: AuthedRequest, @Param("id") deckId: string): Promise<SlideSummaryDto[]> {
    return this.presentations.listSlides(req.user?.id ?? "", deckId);
  }

  @Post("presentations/:id/slides")
  @ApiOperation({ summary: "Add a slide (expectedVersion = deck version)" })
  addSlide(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(createSlideInputSchema)) body: CreateSlideInput,
  ): Promise<PresentationSlideDto> {
    return this.presentations.addSlide(req.user?.id ?? "", deckId, body);
  }

  @Post("presentations/:id/slides/reorder")
  @ApiOperation({ summary: "Reorder slides (full permutation, deck version checked)" })
  reorderSlides(
    @Req() req: AuthedRequest,
    @Param("id") deckId: string,
    @Body(new ZodValidationPipe(reorderSlidesInputSchema)) body: ReorderSlidesInput,
  ): Promise<PresentationDto> {
    return this.presentations.reorderSlides(req.user?.id ?? "", deckId, body);
  }

  @Get("slides/:slideId")
  @ApiOperation({ summary: "Get one slide with full element content" })
  getSlide(
    @Req() req: AuthedRequest,
    @Param("slideId") slideId: string,
  ): Promise<PresentationSlideDto> {
    return this.presentations.getSlide(req.user?.id ?? "", slideId);
  }

  @Patch("slides/:slideId")
  @ApiOperation({ summary: "Update slide content (expectedVersion = slide version)" })
  updateSlide(
    @Req() req: AuthedRequest,
    @Param("slideId") slideId: string,
    @Body(new ZodValidationPipe(updateSlideInputSchema)) body: UpdateSlideInput,
  ): Promise<PresentationSlideDto> {
    return this.presentations.updateSlide(req.user?.id ?? "", slideId, body);
  }

  @Delete("slides/:slideId")
  @ApiOperation({ summary: "Delete a slide (expectedVersion = deck version)" })
  deleteSlide(
    @Req() req: AuthedRequest,
    @Param("slideId") slideId: string,
    @Body(new ZodValidationPipe(deleteSlideInputSchema)) body: DeleteSlideInput,
  ): Promise<{ deleted: boolean }> {
    return this.presentations.deleteSlide(req.user?.id ?? "", slideId, body);
  }

  @Post("slides/:slideId/elements")
  @ApiOperation({ summary: "Add a slide element (expectedVersion = slide version)" })
  addElement(
    @Req() req: AuthedRequest,
    @Param("slideId") slideId: string,
    @Body(new ZodValidationPipe(upsertSlideElementInputSchema))
    body: UpsertSlideElementInput,
  ): Promise<PresentationSlideDto> {
    return this.presentations.addElement(req.user?.id ?? "", slideId, body);
  }

  @Put("slides/:slideId/elements/:elementId")
  @ApiOperation({ summary: "Replace a slide element (full replacement)" })
  updateElement(
    @Req() req: AuthedRequest,
    @Param("slideId") slideId: string,
    @Param("elementId") elementId: string,
    @Body(new ZodValidationPipe(upsertSlideElementInputSchema))
    body: UpsertSlideElementInput,
  ): Promise<PresentationSlideDto> {
    return this.presentations.updateElement(req.user?.id ?? "", slideId, elementId, body);
  }

  @Delete("slides/:slideId/elements/:elementId")
  @ApiOperation({ summary: "Delete a slide element (expectedVersion = slide version)" })
  deleteElement(
    @Req() req: AuthedRequest,
    @Param("slideId") slideId: string,
    @Param("elementId") elementId: string,
    @Body(new ZodValidationPipe(deleteSlideElementInputSchema))
    body: DeleteSlideElementInput,
  ): Promise<PresentationSlideDto> {
    return this.presentations.deleteElement(req.user?.id ?? "", slideId, elementId, body);
  }
}
