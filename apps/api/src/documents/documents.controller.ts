import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
/** Minimal structural slice of the Express response used for binary export. */
interface BinaryResponse {
  setHeader(name: string, value: string): void;
  status(code: number): BinaryResponse;
  send(body: Buffer): void;
}
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  applyPartialRequestSchema,
  createCommentRequestSchema,
  createDocumentBranchRequestSchema,
  createDocumentSchema,
  duplicateDocumentSchema,
  exportDocumentRequestSchema,
  generateDocumentRequestSchema,
  generateSectionRequestSchema,
  importDocumentRequestSchema,
  labelVersionRequestSchema,
  replyCommentRequestSchema,
  resolveCommentRequestSchema,
  resolveFindingRequestSchema,
  reviseSuggestionRequestSchema,
  runQualityReportRequestSchema,
  suggestEditRequestSchema,
  updateDocumentSchema,
  type CreateDocumentBranchInput,
  type CreateDocumentInput,
  type DocumentBranchCompareDto,
  type DocumentBranchDto,
  type DocumentDto,
  type DocumentSummaryDto,
  type ApplyPartialRequestInput,
  type ApplyPartialResultDto,
  type CitationResolutionDto,
  type CreateCommentRequestInput,
  type DocumentImpactEntryDto,
  type DocumentCommentDto,
  type DocumentReferenceResolutionDto,
  type DuplicateDocumentInput,
  type EmbedResolutionDto,
  type ExportDocumentRequestInput,
  type ImportDocumentRequestInput,
  type ImportDocumentResultDto,
  type GenerateDocumentPreviewDto,
  type GenerateDocumentRequestInput,
  type GenerateSectionRequestInput,
  type GenerateSectionResultDto,
  type LabelVersionRequestInput,
  type LabelVersionResultDto,
  type QualityReportDto,
  type ReplyCommentRequestInput,
  type ResolveCommentRequestInput,
  type ResolveFindingRequestInput,
  type RunQualityReportRequestInput,
  type ReviseSuggestionRequestInput,
  type StagedChangeDto,
  type SuggestEditRequestInput,
  type SuggestEditResultDto,
  type UpdateDocumentInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { DocumentEditService } from "./document-edit.service.js";
import { DocumentGenerationService } from "./document-generation.service.js";
import { DocumentCommentsService } from "./document-comments.service.js";
import { DocumentExportService } from "./document-export.service.js";
import { DocumentsService } from "./documents.service.js";
import { QualityService } from "./quality.service.js";

/**
 * 3.4.2: Document Studio routes. `:id` is the artifact id (documents are
 * addressed through their artifact, 1:1). Content/version semantics are
 * the Artifact Engine's; this controller only adds document metadata.
 */
@ApiTags("documents")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DocumentsController {
  constructor(
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(DocumentGenerationService) private readonly generation: DocumentGenerationService,
    @Inject(DocumentEditService) private readonly edits: DocumentEditService,
    @Inject(QualityService) private readonly quality: QualityService,
    @Inject(DocumentCommentsService) private readonly comments: DocumentCommentsService,
    @Inject(DocumentExportService) private readonly transfer: DocumentExportService,
  ) {}

  @Post("projects/:id/documents")
  @ApiOperation({ summary: "Create a document (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createDocumentSchema)) body: CreateDocumentInput,
  ): Promise<DocumentDto> {
    return this.documents.createDocument(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/documents")
  @ApiOperation({ summary: "List document summaries in a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentSummaryDto[]> {
    return this.documents.listDocuments(req.user?.id ?? "", id);
  }

  @Get("documents/:id")
  @ApiOperation({ summary: "Get one document with content (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentDto> {
    return this.documents.getDocument(req.user?.id ?? "", id);
  }

  @Patch("documents/:id")
  @ApiOperation({ summary: "Update title/status/content (member+; needs expectedVersion)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateDocumentSchema)) body: UpdateDocumentInput,
  ): Promise<DocumentDto> {
    return this.documents.updateDocument(req.user?.id ?? "", id, body);
  }

  // 3.4.6: preview-only generation — nothing persists until the client
  // saves the preview through POST projects/:id/documents.
  @Post("projects/:id/documents/generate")
  @ApiOperation({ summary: "Generate a document preview with AI (member+; not persisted)" })
  generate(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateDocumentRequestSchema)) body: GenerateDocumentRequestInput,
  ): Promise<GenerateDocumentPreviewDto> {
    return this.generation.generatePreview(req.user?.id ?? "", id, body);
  }

  @Post("documents/:id/generate-section")
  @ApiOperation({ summary: "Generate one section's paragraphs with AI (member+; not persisted)" })
  generateSection(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateSectionRequestSchema)) body: GenerateSectionRequestInput,
  ): Promise<GenerateSectionResultDto> {
    return this.generation.generateSection(req.user?.id ?? "", id, body);
  }

  // 3.4.7: inline AI editing — suggestions stage through
  // StagedChanges/Approvals; nothing applies until approval.
  @Post("documents/:id/suggest-edit")
  @ApiOperation({ summary: "Stage an AI edit suggestion for selected blocks (member+)" })
  suggestEdit(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(suggestEditRequestSchema)) body: SuggestEditRequestInput,
  ): Promise<SuggestEditResultDto> {
    return this.edits.suggestEdit(req.user?.id ?? "", id, body);
  }

  @Post("documents/:id/suggest-edit/revise")
  @ApiOperation({ summary: "Replace a pending suggestion with edited ops (requester)" })
  reviseSuggestion(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(reviseSuggestionRequestSchema)) body: ReviseSuggestionRequestInput,
  ): Promise<SuggestEditResultDto> {
    return this.edits.reviseSuggestion(req.user?.id ?? "", id, body);
  }

  // 3.4.13: accept individual changes from a staged suggestion.
  @Post("documents/:id/suggest-edit/apply-partial")
  @ApiOperation({ summary: "Apply a subset of staged AI ops (approver; stale base → 409)" })
  applyPartial(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(applyPartialRequestSchema)) body: ApplyPartialRequestInput,
  ): Promise<ApplyPartialResultDto> {
    return this.edits.applyPartial(req.user?.id ?? "", id, body);
  }

  @Get("documents/:id/review-history")
  @ApiOperation({ summary: "Staged-change review history for one document (member only)" })
  reviewHistory(@Req() req: AuthedRequest, @Param("id") id: string): Promise<StagedChangeDto[]> {
    return this.edits.listReviewHistory(req.user?.id ?? "", id);
  }

  @Post("documents/:id/duplicate")
  @ApiOperation({ summary: "Duplicate a document as a new DRAFT (member+)" })
  duplicate(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(duplicateDocumentSchema)) body: DuplicateDocumentInput,
  ): Promise<DocumentDto> {
    return this.documents.duplicateDocument(req.user?.id ?? "", id, body);
  }

  // 3.4.18: lean Document Branches (duplicate-backed; compare is read-only,
  // no automatic merge — apply back via the suggest-edit pipeline).
  @Post("documents/:id/branch")
  @ApiOperation({ summary: "Create a duplicate-backed branch of a document (member+)" })
  createBranch(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createDocumentBranchRequestSchema))
    body: CreateDocumentBranchInput,
  ): Promise<DocumentBranchDto> {
    return this.documents.createBranch(req.user?.id ?? "", id, body);
  }

  @Get("documents/:id/branches")
  @ApiOperation({ summary: "List branches of a document" })
  branches(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentBranchDto[]> {
    return this.documents.listBranches(req.user?.id ?? "", id);
  }

  @Get("documents/:id/branches/:branchId/compare")
  @ApiOperation({ summary: "Read-only block compare of a branch head vs the source head" })
  compareBranch(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("branchId") branchId: string,
  ): Promise<DocumentBranchCompareDto> {
    return this.documents.compareBranch(req.user?.id ?? "", id, branchId);
  }

  // 3.4.9–3.4.11: resolution endpoints (read-only; member access via the
  // document itself, outsiders get 404 from getArtifact).
  @Get("documents/:id/references")
  @ApiOperation({ summary: "Resolve Product Brain reference nodes (missing → found:false)" })
  references(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<DocumentReferenceResolutionDto[]> {
    return this.documents.getReferenceResolutions(req.user?.id ?? "", id);
  }

  @Get("documents/:id/citations")
  @ApiOperation({
    summary: "Validate citation nodes (supported/unsupported/stale-version/missing)",
  })
  citations(@Req() req: AuthedRequest, @Param("id") id: string): Promise<CitationResolutionDto[]> {
    return this.documents.getCitationResolutions(req.user?.id ?? "", id);
  }

  @Get("documents/:id/impact")
  @ApiOperation({ summary: "Living Documents impact scan (deterministic stale checks)" })
  impact(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentImpactEntryDto[]> {
    return this.documents.getImpact(req.user?.id ?? "", id);
  }

  @Get("documents/:id/embeds")
  @ApiOperation({
    summary: "Resolve embedded artifacts (live/pinned-current/outdated/missing/forbidden)",
  })
  embeds(@Req() req: AuthedRequest, @Param("id") id: string): Promise<EmbedResolutionDto[]> {
    return this.documents.getEmbedResolutions(req.user?.id ?? "", id);
  }

  // 3.4.16: comments & review feedback.
  @Post("documents/:id/comments")
  @ApiOperation({ summary: "Add a comment (member+)" })
  createComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createCommentRequestSchema)) body: CreateCommentRequestInput,
  ): Promise<DocumentCommentDto> {
    return this.comments.createComment(req.user?.id ?? "", id, body);
  }

  @Get("documents/:id/comments")
  @ApiOperation({ summary: "List comments oldest-first (member)" })
  listComments(@Req() req: AuthedRequest, @Param("id") id: string): Promise<DocumentCommentDto[]> {
    return this.comments.listComments(req.user?.id ?? "", id);
  }

  @Post("documents/:id/comments/:commentId/replies")
  @ApiOperation({ summary: "Reply to a comment thread (member+)" })
  replyComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(replyCommentRequestSchema)) body: ReplyCommentRequestInput,
  ): Promise<DocumentCommentDto> {
    return this.comments.replyComment(req.user?.id ?? "", id, commentId, body);
  }

  @Patch("documents/:id/comments/:commentId")
  @ApiOperation({ summary: "Resolve/reopen a comment (author or owner/admin)" })
  resolveComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(resolveCommentRequestSchema)) body: ResolveCommentRequestInput,
  ): Promise<DocumentCommentDto> {
    return this.comments.setResolved(req.user?.id ?? "", id, commentId, body);
  }

  // 3.4.15: quality reports (deterministic checks + optional AI critique).
  @Post("documents/:id/quality/report")
  @ApiOperation({ summary: "Run quality checks and persist a report (member+)" })
  runQualityReport(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(runQualityReportRequestSchema)) body: RunQualityReportRequestInput,
  ): Promise<QualityReportDto> {
    return this.quality.runReport(req.user?.id ?? "", id, body.includeAi);
  }

  @Get("documents/:id/quality/report")
  @ApiOperation({ summary: "Latest quality report (404 until one is run)" })
  latestQualityReport(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<QualityReportDto> {
    return this.quality.getLatestReport(req.user?.id ?? "", id);
  }

  @Patch("documents/:id/quality/report/:reportId/resolve")
  @ApiOperation({ summary: "Toggle a finding resolved (member+)" })
  resolveQualityFinding(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("reportId") reportId: string,
    @Body(new ZodValidationPipe(resolveFindingRequestSchema)) body: ResolveFindingRequestInput,
  ): Promise<QualityReportDto> {
    return this.quality.resolveFinding(req.user?.id ?? "", id, reportId, body);
  }

  // 3.4.12: name/note a version (member+).
  @Patch("documents/:id/versions/:version/label")
  @ApiOperation({ summary: "Set label/note on one document version (member+)" })
  labelVersion(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("version") version: string,
    @Body(new ZodValidationPipe(labelVersionRequestSchema)) body: LabelVersionRequestInput,
  ): Promise<LabelVersionResultDto> {
    const parsed = Number.parseInt(version, 10);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new BadRequestException("Version must be a positive integer.");
    }
    return this.documents.labelVersion(req.user?.id ?? "", id, parsed, body);
  }

  // 3.4.17: export renders canonical PM JSON server-side and streams
  // bytes (member+; binary response, not a DTO).
  @Post("documents/:id/export")
  @ApiOperation({ summary: "Export a document to pdf/docx/markdown/html/text (member+)" })
  async export(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(exportDocumentRequestSchema)) body: ExportDocumentRequestInput,
    @Res() res: BinaryResponse,
  ): Promise<void> {
    const exported = await this.transfer.exportDocument(req.user?.id ?? "", id, body);
    res.setHeader("Content-Type", exported.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${exported.filename}"`);
    res.setHeader("Content-Length", String(exported.buffer.length));
    res.status(200).send(exported.buffer);
  }

  // 3.4.17: import external content as a new document (member+).
  // Binary formats travel base64-encoded (no multipart path exists).
  @Post("projects/:id/documents/import")
  @ApiOperation({
    summary: "Import markdown/html/text/docx/pdf content as a new document (member+)",
  })
  import(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(importDocumentRequestSchema)) body: ImportDocumentRequestInput,
  ): Promise<ImportDocumentResultDto> {
    return this.transfer.importDocument(req.user?.id ?? "", id, body);
  }
}
