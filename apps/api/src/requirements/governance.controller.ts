import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  createBaselineInputSchema,
  impactPreviewInputSchema,
  recordReviewInputSchema,
  restoreRevisionInputSchema,
  type BaselineCompare,
  type CreateBaselineInput,
  type ImpactAnalysis,
  type ImpactPreviewInput,
  type RecordReviewInput,
  type RecordReviewResult,
  type RequirementBaselineDto,
  type RequirementBaselineSummary,
  type RequirementDto,
  type RequirementReviewDto,
  type RequirementRevisionDetail,
  type RequirementRevisionDiff,
  type RequirementRevisionSummary,
  type RestoreRevisionInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { BaselineService } from "./baseline.service.js";
import { HistoryService } from "./history.service.js";
import { ImpactService } from "./impact.service.js";
import { ReviewService } from "./review.service.js";

const diffQuerySchema = z.object({
  from: z.coerce.number().int().min(1),
  to: z.coerce.number().int().min(1).optional(),
});

function parseVersion(raw: string): number {
  const v = Number(raw);
  if (!Number.isInteger(v) || v < 1) {
    throw new BadRequestException(`Invalid revision version: ${raw}`);
  }
  return v;
}

/**
 * Stage 3.8 Wave E routes: reviews (3.8.15), baselines (3.8.15), revision
 * history + diff + restore (3.8.16), impact preview (3.8.17). All guarded;
 * writes require member via the underlying services.
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class GovernanceController {
  constructor(
    @Inject(ReviewService) private readonly reviews: ReviewService,
    @Inject(BaselineService) private readonly baselines: BaselineService,
    @Inject(HistoryService) private readonly history: HistoryService,
    @Inject(ImpactService) private readonly impact: ImpactService,
  ) {}

  // ---- 3.8.15 reviews ----

  @Post("requirements/:id/reviews")
  @ApiOperation({
    summary: "Record a review action (submit/approve/request changes/reject/supersede)",
  })
  recordReview(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Body(new ZodValidationPipe(recordReviewInputSchema)) body: RecordReviewInput,
  ): Promise<RecordReviewResult> {
    return this.reviews.recordReview(req.user?.id ?? "", entityId, body);
  }

  @Get("requirements/:id/reviews")
  @ApiOperation({ summary: "Review history for a requirement" })
  listReviews(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
  ): Promise<RequirementReviewDto[]> {
    return this.reviews.listReviews(req.user?.id ?? "", entityId);
  }

  // ---- 3.8.15 baselines ----

  @Post("projects/:id/requirements/baselines")
  @ApiOperation({ summary: "Create an immutable baseline of APPROVED requirements (member+)" })
  createBaseline(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createBaselineInputSchema)) body: CreateBaselineInput,
  ): Promise<RequirementBaselineDto> {
    return this.baselines.createBaseline(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/requirements/baselines")
  @ApiOperation({ summary: "List baselines in a project" })
  listBaselines(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<RequirementBaselineSummary[]> {
    return this.baselines.listBaselines(req.user?.id ?? "", projectId);
  }

  @Get("requirements/baselines/:baselineId")
  @ApiOperation({ summary: "Baseline detail with snapshot items" })
  getBaseline(
    @Req() req: AuthedRequest,
    @Param("baselineId") baselineId: string,
  ): Promise<RequirementBaselineDto> {
    return this.baselines.getBaseline(req.user?.id ?? "", baselineId);
  }

  @Get("requirements/baselines/:baselineId/compare")
  @ApiOperation({ summary: "Compare a baseline against current requirements" })
  compareBaseline(
    @Req() req: AuthedRequest,
    @Param("baselineId") baselineId: string,
  ): Promise<BaselineCompare> {
    return this.baselines.compareBaseline(req.user?.id ?? "", baselineId);
  }

  // ---- 3.8.16 history ----

  @Get("requirements/:id/revisions")
  @ApiOperation({ summary: "Revision history (actor, reason, version)" })
  listRevisions(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
  ): Promise<RequirementRevisionSummary[]> {
    return this.history.listRevisions(req.user?.id ?? "", entityId);
  }

  @Get("requirements/:id/revisions/diff")
  @ApiOperation({ summary: "Field-level diff between two revisions (to=current when omitted)" })
  diffRevisions(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Query(new ZodValidationPipe(diffQuerySchema)) query: z.infer<typeof diffQuerySchema>,
  ): Promise<RequirementRevisionDiff> {
    return this.history.diffRevisions(req.user?.id ?? "", entityId, query.from, query.to);
  }

  @Get("requirements/:id/revisions/:version")
  @ApiOperation({ summary: "One revision snapshot" })
  getRevision(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Param("version") version: string,
  ): Promise<RequirementRevisionDetail> {
    return this.history.getRevision(req.user?.id ?? "", entityId, parseVersion(version));
  }

  @Post("requirements/:id/revisions/:version/restore")
  @ApiOperation({ summary: "Restore a revision copy-forward as a new version (member+)" })
  restoreRevision(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Param("version") version: string,
    @Body(new ZodValidationPipe(restoreRevisionInputSchema)) body: RestoreRevisionInput,
  ): Promise<RequirementDto> {
    return this.history.restoreRevision(req.user?.id ?? "", entityId, parseVersion(version), body);
  }

  // ---- 3.8.17 impact ----

  @Post("requirements/:id/impact-preview")
  @ApiOperation({ summary: "Preview downstream impact of a proposed change (writes nothing)" })
  previewImpact(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Body(new ZodValidationPipe(impactPreviewInputSchema)) body: ImpactPreviewInput,
  ): Promise<ImpactAnalysis> {
    return this.impact.previewImpact(req.user?.id ?? "", entityId, body);
  }
}
