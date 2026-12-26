import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createReviewRequestSchema,
  reviewActionRequestSchema,
  type CreateReviewRequestInput,
  type ReviewActionRequest,
  type ReviewRequestDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ReviewsService } from "./reviews.service.js";

// Stage 3.15.13–3.15.14: structured review request routes, workspace-scoped.

@ApiTags("collaboration-reviews")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/reviews")
@UseGuards(AuthGuard)
export class ReviewsController {
  constructor(@Inject(ReviewsService) private readonly reviews: ReviewsService) {}

  @Post()
  @ApiOperation({ summary: "Create a review request (DRAFT) pinned to the target version" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createReviewRequestSchema)) body: CreateReviewRequestInput,
  ): Promise<ReviewRequestDto> {
    return this.reviews.createReview(req.user?.id ?? "", workspaceId, body);
  }

  @Get()
  @ApiOperation({ summary: "List review requests for a target" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Query("targetType") targetType: string,
    @Query("targetId") targetId: string,
  ): Promise<ReviewRequestDto[]> {
    return this.reviews.listReviews(
      req.user?.id ?? "",
      workspaceId,
      targetType ?? "",
      targetId ?? "",
    );
  }

  @Get("pending-mine")
  @ApiOperation({ summary: "Pending reviews assigned to the caller (Review Inbox source)" })
  pendingMine(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<ReviewRequestDto[]> {
    return this.reviews.listPendingForUser(req.user?.id ?? "", workspaceId);
  }

  @Post(":reviewId/actions")
  @ApiOperation({ summary: "Lifecycle action: submit/start/approve/request_changes/reject/cancel" })
  act(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("reviewId") reviewId: string,
    @Body(new ZodValidationPipe(reviewActionRequestSchema)) body: ReviewActionRequest,
  ): Promise<ReviewRequestDto> {
    return this.reviews.act(req.user?.id ?? "", workspaceId, reviewId, body);
  }
}
