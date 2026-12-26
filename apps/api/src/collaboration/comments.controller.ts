import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createCommentSchema,
  updateCommentSchema,
  type CommentDto,
  type CreateCollaborationCommentInput,
  type UpdateCommentInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { CommentsService } from "./comments.service.js";

// Stage 3.15.11: unified collaboration comment routes, scoped to a
// workspace. Targets are polymorphic (see CommentsService.resolveTarget).

@ApiTags("collaboration-comments")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/comments")
@UseGuards(AuthGuard)
export class CommentsController {
  constructor(@Inject(CommentsService) private readonly comments: CommentsService) {}

  @Post()
  @ApiOperation({ summary: "Create a comment (or reply) on a target" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createCommentSchema)) body: CreateCollaborationCommentInput,
  ): Promise<CommentDto> {
    return this.comments.createComment(req.user?.id ?? "", workspaceId, body);
  }

  @Get()
  @ApiOperation({ summary: "List comments for a target (threaded by parentId)" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("targetType") targetType: string,
    @Query("targetId") targetId: string,
  ): Promise<CommentDto[]> {
    return this.comments.listComments(
      req.user?.id ?? "",
      workspaceId,
      targetType ?? "",
      targetId ?? "",
    );
  }

  @Get("resolve-target")
  @ApiOperation({ summary: "Resolve a tab record id to a comment/review targetType (3.15.22)" })
  resolveTarget(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("targetId") targetId: string,
  ): Promise<{ targetType: string; targetId: string }> {
    return this.comments.resolveTargetType(req.user?.id ?? "", workspaceId, targetId ?? "");
  }

  @Patch(":commentId")
  @ApiOperation({ summary: "Edit body (author) or resolve/reopen (author/editors+)" })
  update(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(updateCommentSchema)) body: UpdateCommentInput,
  ): Promise<CommentDto> {
    return this.comments.updateComment(req.user?.id ?? "", workspaceId, commentId, body);
  }

  @Delete(":commentId")
  @ApiOperation({ summary: "Soft-delete a comment (author or workspace admin)" })
  remove(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("commentId") commentId: string,
  ): Promise<CommentDto> {
    return this.comments.deleteComment(req.user?.id ?? "", workspaceId, commentId);
  }
}
