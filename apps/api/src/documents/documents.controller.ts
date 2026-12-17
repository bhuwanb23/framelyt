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
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  applyPartialRequestSchema,
  createDocumentSchema,
  duplicateDocumentSchema,
  generateDocumentRequestSchema,
  generateSectionRequestSchema,
  labelVersionRequestSchema,
  reviseSuggestionRequestSchema,
  suggestEditRequestSchema,
  updateDocumentSchema,
  type CreateDocumentInput,
  type DocumentDto,
  type DocumentSummaryDto,
  type ApplyPartialRequestInput,
  type ApplyPartialResultDto,
  type CitationResolutionDto,
  type DocumentReferenceResolutionDto,
  type DuplicateDocumentInput,
  type EmbedResolutionDto,
  type GenerateDocumentPreviewDto,
  type GenerateDocumentRequestInput,
  type GenerateSectionRequestInput,
  type GenerateSectionResultDto,
  type LabelVersionRequestInput,
  type LabelVersionResultDto,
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
import { DocumentsService } from "./documents.service.js";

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

  @Get("documents/:id/embeds")
  @ApiOperation({
    summary: "Resolve embedded artifacts (live/pinned-current/outdated/missing/forbidden)",
  })
  embeds(@Req() req: AuthedRequest, @Param("id") id: string): Promise<EmbedResolutionDto[]> {
    return this.documents.getEmbedResolutions(req.user?.id ?? "", id);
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
}
