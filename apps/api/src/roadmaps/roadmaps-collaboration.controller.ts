import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createRoadmapBranchInputSchema,
  createRoadmapCommentInputSchema,
  roadmapBulkUpdateInputSchema,
  type CreateRoadmapBranchInput,
  type CreateRoadmapCommentInput,
  type RoadmapActivityEntry,
  type RoadmapBulkUpdateInput,
  type RoadmapBulkUpdateResult,
  type RoadmapCommentDto,
  type RoadmapDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsBranchesService } from "./roadmaps-branches.service.js";
import { RoadmapsCollaborationService } from "./roadmaps-collaboration.service.js";

/** Stage 3.9.20: comments, bulk updates, activity, branches. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsCollaborationController {
  constructor(
    @Inject(RoadmapsCollaborationService)
    private readonly collaboration: RoadmapsCollaborationService,
    @Inject(RoadmapsBranchesService) private readonly branches: RoadmapsBranchesService,
  ) {}

  @Post("roadmaps/:id/comments")
  @ApiOperation({ summary: "Add a comment or one-level reply (mentions stored, not sent)" })
  createComment(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(createRoadmapCommentInputSchema)) body: CreateRoadmapCommentInput,
  ): Promise<RoadmapCommentDto> {
    return this.collaboration.createComment(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/comments")
  @ApiOperation({ summary: "List comment threads (optional ?itemId filter)" })
  listComments(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Query("itemId") itemId?: string,
  ): Promise<RoadmapCommentDto[]> {
    return this.collaboration.listComments(req.user?.id ?? "", roadmapId, itemId || undefined);
  }

  @Post("roadmaps/:id/comments/:commentId/resolve")
  @ApiOperation({ summary: "Resolve a comment thread (idempotent)" })
  resolveComment(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("commentId") commentId: string,
  ): Promise<RoadmapCommentDto> {
    return this.collaboration.resolveComment(req.user?.id ?? "", roadmapId, commentId);
  }

  @Post("roadmaps/:id/items/bulk-update")
  @ApiOperation({ summary: "Bulk-update items with per-item updated/skipped outcomes" })
  bulkUpdateItems(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(roadmapBulkUpdateInputSchema)) body: RoadmapBulkUpdateInput,
  ): Promise<RoadmapBulkUpdateResult> {
    return this.collaboration.bulkUpdateItems(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/activity")
  @ApiOperation({ summary: "Unified activity timeline (revisions, audits, comments, approvals)" })
  getActivity(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapActivityEntry[]> {
    return this.collaboration.getActivity(req.user?.id ?? "", roadmapId);
  }

  @Post("roadmaps/:id/branches")
  @ApiOperation({ summary: "Create a named branch copy with lineage (independent roadmap)" })
  createBranch(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(createRoadmapBranchInputSchema)) body: CreateRoadmapBranchInput,
  ): Promise<RoadmapDto> {
    return this.branches.createBranch(req.user?.id ?? "", roadmapId, body);
  }
}
