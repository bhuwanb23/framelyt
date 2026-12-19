import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  adoptElementsPreviewRequestSchema,
  branchCanvasRequestSchema,
  compareCanvasesRequestSchema,
  createCanvasCommentRequestSchema,
  critiqueCanvasRequestSchema,
  exportCanvasRequestSchema,
  replyCanvasCommentRequestSchema,
  resolveCanvasCommentRequestSchema,
  resolveCritiqueFindingsRequestSchema,
  restoreCanvasRevisionRequestSchema,
  setRevisionLabelRequestSchema,
  type AdoptElementsPreviewDto,
  type AdoptElementsPreviewRequestInput,
  type BranchCanvasRequestInput,
  type CanvasActivityEntry,
  type CanvasBranchSummary,
  type CanvasCommentDto,
  type CanvasDocumentDiffDto,
  type CanvasDto,
  type CanvasExportResult,
  type CanvasRevisionSummary,
  type CompareCanvasesRequestInput,
  type CreateCanvasCommentRequestInput,
  type CritiqueCanvasRequestInput,
  type CritiqueReportDto,
  type ExportCanvasRequestInput,
  type ReplyCanvasCommentRequestInput,
  type ResolveCanvasCommentRequestInput,
  type ResolveCritiqueFindingsRequestInput,
  type RestoreCanvasRevisionRequestInput,
  type SetRevisionLabelRequestInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { CanvasCommentsService } from "./canvas-comments.service.js";
import { CanvasCritiqueService } from "./canvas-critique.service.js";
import { CanvasExportService } from "./canvas-export.service.js";
import { CanvasHistoryService } from "./canvas-history.service.js";

/**
 * 3.6.15–3.6.19 lifecycle routes: versioning/branching, comments,
 * AI critique, and export. Split from canvas.controller.ts to hold
 * the line-length discipline. Every route is AuthGuard-gated and
 * service-gated (outsider 404, viewer 403 on writes).
 */

@ApiTags("canvas-lifecycle")
@Controller()
@UseGuards(AuthGuard)
export class CanvasLifecycleController {
  constructor(
    @Inject(CanvasHistoryService) private readonly history: CanvasHistoryService,
    @Inject(CanvasCommentsService) private readonly comments: CanvasCommentsService,
    @Inject(CanvasCritiqueService) private readonly critique: CanvasCritiqueService,
    @Inject(CanvasExportService) private readonly export_: CanvasExportService,
  ) {}

  // --- 3.6.15 history: restore, labels, compare, branches, adopt ----

  @Post("canvases/compare")
  @ApiOperation({ summary: "3.6.15: diff two canvases' current revisions" })
  async compareCanvases(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(compareCanvasesRequestSchema)) body: CompareCanvasesRequestInput,
  ): Promise<CanvasDocumentDiffDto> {
    return this.history.compareCanvases(req.user?.id ?? "", body);
  }

  @Post("canvases/:id/revisions/:version/restore")
  @ApiOperation({ summary: "3.6.15: copy-forward restore (new revision, history untouched)" })
  async restoreRevision(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("version", ParseIntPipe) version: number,
    @Body(new ZodValidationPipe(restoreCanvasRevisionRequestSchema))
    body: RestoreCanvasRevisionRequestInput,
  ): Promise<CanvasDto> {
    return this.history.restoreRevision(req.user?.id ?? "", id, { ...body, version });
  }

  @Post("canvases/:id/revisions/:version/label")
  @ApiOperation({ summary: "3.6.15: set a named snapshot label on a revision" })
  async setRevisionLabel(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("version", ParseIntPipe) version: number,
    @Body(new ZodValidationPipe(setRevisionLabelRequestSchema)) body: SetRevisionLabelRequestInput,
  ): Promise<CanvasRevisionSummary> {
    return this.history.setRevisionLabel(req.user?.id ?? "", id, version, body);
  }

  @Get("canvases/:id/revisions/:left/compare/:right")
  @ApiOperation({ summary: "3.6.15: diff two revisions of one canvas" })
  async compareRevisions(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("left", ParseIntPipe) left: number,
    @Param("right", ParseIntPipe) right: number,
  ): Promise<CanvasDocumentDiffDto> {
    return this.history.compareRevisions(req.user?.id ?? "", id, left, right);
  }

  @Post("canvases/:id/branches")
  @ApiOperation({ summary: "3.6.15: create a duplicate-backed branch" })
  async createBranch(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(branchCanvasRequestSchema)) body: BranchCanvasRequestInput,
  ): Promise<CanvasBranchSummary> {
    return this.history.createBranch(req.user?.id ?? "", id, body);
  }

  @Get("canvases/:id/branches")
  @ApiOperation({ summary: "3.6.15: list branches of this canvas" })
  async listBranches(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CanvasBranchSummary[]> {
    return this.history.listBranches(req.user?.id ?? "", id);
  }

  @Post("canvases/:id/adopt-preview")
  @ApiOperation({
    summary: "3.6.15: preview adopting elements from another canvas (apply via ai-edit/apply)",
  })
  async adoptPreview(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(adoptElementsPreviewRequestSchema))
    body: AdoptElementsPreviewRequestInput,
  ): Promise<AdoptElementsPreviewDto> {
    return this.history.adoptPreview(req.user?.id ?? "", id, body);
  }

  // --- 3.6.16 comments + activity ------------------------------------

  @Get("canvases/:id/comments")
  @ApiOperation({ summary: "3.6.16: list threaded canvas comments" })
  async listComments(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CanvasCommentDto[]> {
    return this.comments.listComments(req.user?.id ?? "", id);
  }

  @Post("canvases/:id/comments")
  @ApiOperation({ summary: "3.6.16: post a comment (optionally anchored to an element)" })
  async createComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createCanvasCommentRequestSchema))
    body: CreateCanvasCommentRequestInput,
  ): Promise<CanvasCommentDto> {
    return this.comments.createComment(req.user?.id ?? "", id, body);
  }

  @Post("canvases/:id/comments/:commentId/replies")
  @ApiOperation({ summary: "3.6.16: reply to a comment thread" })
  async replyToComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(replyCanvasCommentRequestSchema))
    body: ReplyCanvasCommentRequestInput,
  ): Promise<CanvasCommentDto> {
    return this.comments.replyToComment(req.user?.id ?? "", id, commentId, body);
  }

  @Post("canvases/:id/comments/:commentId/resolve")
  @ApiOperation({ summary: "3.6.16: resolve or reopen a comment" })
  async resolveComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(resolveCanvasCommentRequestSchema))
    body: ResolveCanvasCommentRequestInput,
  ): Promise<CanvasCommentDto> {
    return this.comments.resolveComment(req.user?.id ?? "", id, commentId, body);
  }

  @Get("canvases/:id/activity")
  @ApiOperation({ summary: "3.6.16: recent canvas activity (audit feed)" })
  async listActivity(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CanvasActivityEntry[]> {
    return this.comments.listActivity(req.user?.id ?? "", id);
  }

  // --- 3.6.19 critique ------------------------------------------------

  @Post("canvases/:id/critique")
  @ApiOperation({ summary: "3.6.19: run deterministic + AI critique and persist the report" })
  async critiqueCanvas(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(critiqueCanvasRequestSchema)) body: CritiqueCanvasRequestInput,
  ): Promise<CritiqueReportDto> {
    return this.critique.critiqueCanvas(req.user?.id ?? "", id, body);
  }

  @Get("canvases/:id/critique")
  @ApiOperation({ summary: "3.6.19: latest critique report (null before the first run)" })
  async getCritique(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CritiqueReportDto | null> {
    return this.critique.getLatestReport(req.user?.id ?? "", id);
  }

  @Post("canvases/:id/critique/resolve")
  @ApiOperation({ summary: "3.6.19: mark findings resolved/reopened on the latest report" })
  async resolveCritiqueFindings(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(resolveCritiqueFindingsRequestSchema))
    body: ResolveCritiqueFindingsRequestInput,
  ): Promise<CritiqueReportDto> {
    return this.critique.resolveFindings(req.user?.id ?? "", id, body);
  }

  // --- 3.6.18 export ---------------------------------------------------

  @Post("canvases/:id/export")
  @ApiOperation({ summary: "3.6.18: export SVG/PDF/JSON/Mermaid (base64 payload)" })
  async exportCanvas(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(exportCanvasRequestSchema)) body: ExportCanvasRequestInput,
  ): Promise<CanvasExportResult> {
    return this.export_.exportCanvas(req.user?.id ?? "", id, body);
  }
}
