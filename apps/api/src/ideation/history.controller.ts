import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createCommentInputSchema,
  createDecisionInputSchema,
  type ActivityItem,
  type Concept,
  type ConceptDecision,
  type CreateCommentInput,
  type CreateDecisionInput,
  type Idea,
  type IdeationComment,
  type RevisionDiffItem,
  type RevisionSummary,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { CommentService } from "./comment.service.js";
import { HistoryService } from "./history.service.js";

/**
 * Stage 3.7.17–3.7.18 routes: revision history (list/get/diff/copy-forward
 * restore), concept decisions, activity feed, and comments. Auth (401) +
 * project access (outsider 404, viewer 403 on writes) everywhere.
 */
@ApiTags("ideation-history")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class HistoryController {
  constructor(
    @Inject(HistoryService) private readonly history: HistoryService,
    @Inject(CommentService) private readonly comments: CommentService,
  ) {}

  // ── Revisions ──

  @Get("ideas/:id/revisions")
  @ApiOperation({ summary: "Idea revision history" })
  listIdeaRevisions(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
  ): Promise<RevisionSummary[]> {
    return this.history.listRevisions(req.user?.id ?? "", "IDEA", ideaId);
  }

  @Get("concepts/:id/revisions")
  @ApiOperation({ summary: "Concept revision history" })
  listConceptRevisions(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
  ): Promise<RevisionSummary[]> {
    return this.history.listRevisions(req.user?.id ?? "", "CONCEPT", conceptId);
  }

  @Get("ideas/:id/revisions/:version")
  @ApiOperation({ summary: "One idea revision snapshot" })
  getIdeaRevision(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Param("version") version: string,
  ): Promise<{ summary: RevisionSummary; snapshot: Record<string, unknown> }> {
    return this.history.getRevision(req.user?.id ?? "", "IDEA", ideaId, Number(version));
  }

  @Get("concepts/:id/revisions/:version")
  @ApiOperation({ summary: "One concept revision snapshot" })
  getConceptRevision(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Param("version") version: string,
  ): Promise<{ summary: RevisionSummary; snapshot: Record<string, unknown> }> {
    return this.history.getRevision(req.user?.id ?? "", "CONCEPT", conceptId, Number(version));
  }

  @Get("ideas/:id/revisions/:from/diff/:to")
  @ApiOperation({ summary: "Field diff between two idea revisions" })
  diffIdeaRevisions(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Param("from") from: string,
    @Param("to") to: string,
  ): Promise<RevisionDiffItem[]> {
    return this.history.diffRevisions(req.user?.id ?? "", "IDEA", ideaId, Number(from), Number(to));
  }

  @Get("concepts/:id/revisions/:from/diff/:to")
  @ApiOperation({ summary: "Field diff between two concept revisions" })
  diffConceptRevisions(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Param("from") from: string,
    @Param("to") to: string,
  ): Promise<RevisionDiffItem[]> {
    return this.history.diffRevisions(
      req.user?.id ?? "",
      "CONCEPT",
      conceptId,
      Number(from),
      Number(to),
    );
  }

  @Post("ideas/:id/revisions/:version/restore")
  @ApiOperation({ summary: "Copy-forward restore of an idea revision (member+)" })
  restoreIdea(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Param("version") version: string,
  ): Promise<Idea> {
    return this.history.restoreIdeaRevision(req.user?.id ?? "", ideaId, Number(version));
  }

  @Post("concepts/:id/revisions/:version/restore")
  @ApiOperation({ summary: "Copy-forward restore of a concept revision (member+)" })
  restoreConcept(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Param("version") version: string,
  ): Promise<Concept> {
    return this.history.restoreConceptRevision(req.user?.id ?? "", conceptId, Number(version));
  }

  // ── Decisions ──

  @Post("concepts/:id/decisions")
  @ApiOperation({ summary: "Record a concept decision with rationale (member+)" })
  createDecision(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(createDecisionInputSchema)) body: CreateDecisionInput,
  ): Promise<ConceptDecision> {
    return this.history.createDecision(req.user?.id ?? "", conceptId, body);
  }

  @Get("concepts/:id/decisions")
  @ApiOperation({ summary: "Decision history for a concept" })
  listDecisions(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
  ): Promise<ConceptDecision[]> {
    return this.history.listDecisions(req.user?.id ?? "", conceptId);
  }

  @Get("ideas/:id/decisions")
  @ApiOperation({ summary: "Decision history for an idea" })
  listIdeaDecisions(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
  ): Promise<ConceptDecision[]> {
    return this.history.listIdeaDecisions(req.user?.id ?? "", ideaId);
  }

  @Get("ideas/:id/activity")
  @ApiOperation({ summary: "Activity feed for an idea (audit-projected)" })
  activity(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<ActivityItem[]> {
    return this.history.activity(req.user?.id ?? "", ideaId);
  }

  // ── Comments ──

  @Post("ideas/:id/comments")
  @ApiOperation({ summary: "Comment on an idea (member+)" })
  commentOnIdea(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(createCommentInputSchema)) body: CreateCommentInput,
  ): Promise<IdeationComment> {
    return this.comments.createComment(req.user?.id ?? "", { ...body, ideaId });
  }

  @Post("concepts/:id/comments")
  @ApiOperation({ summary: "Comment on a concept (member+)" })
  commentOnConcept(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(createCommentInputSchema)) body: CreateCommentInput,
  ): Promise<IdeationComment> {
    return this.comments.createComment(req.user?.id ?? "", { ...body, conceptId });
  }

  @Get("ideas/:id/comments")
  @ApiOperation({ summary: "Comments on an idea" })
  listIdeaComments(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
  ): Promise<IdeationComment[]> {
    return this.comments.listForIdea(req.user?.id ?? "", ideaId);
  }

  @Get("concepts/:id/comments")
  @ApiOperation({ summary: "Comments on a concept" })
  listConceptComments(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
  ): Promise<IdeationComment[]> {
    return this.comments.listForConcept(req.user?.id ?? "", conceptId);
  }

  @Patch("comments/:id/resolve")
  @ApiOperation({ summary: "Resolve or reopen a comment thread (member+)" })
  resolveComment(
    @Req() req: AuthedRequest,
    @Param("id") commentId: string,
    @Query("resolve") resolve?: string,
  ): Promise<IdeationComment> {
    return this.comments.setResolved(req.user?.id ?? "", commentId, resolve !== "false");
  }
}
