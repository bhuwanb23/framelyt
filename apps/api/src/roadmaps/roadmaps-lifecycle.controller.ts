import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createRoadmapApprovalRequestInputSchema,
  createRoadmapBaselineInputSchema,
  decideRoadmapApprovalRequestInputSchema,
  roadmapLifecycleTransitionInputSchema,
  type CreateRoadmapApprovalRequestInput,
  type CreateRoadmapBaselineInput,
  type DecideRoadmapApprovalRequestInput,
  type RoadmapApprovalRequestDto,
  type RoadmapBaselineDiff,
  type RoadmapBaselineDto,
  type RoadmapDto,
  type RoadmapLifecycleTransitionInput,
  type RoadmapRestoreOutput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsBaselinesService } from "./roadmaps-baselines.service.js";
import { RoadmapsLifecycleService } from "./roadmaps-lifecycle.service.js";

/** Stage 3.9.18: lifecycle transitions, baselines, approval requests. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsLifecycleController {
  constructor(
    @Inject(RoadmapsLifecycleService) private readonly lifecycle: RoadmapsLifecycleService,
    @Inject(RoadmapsBaselinesService) private readonly baselines: RoadmapsBaselinesService,
  ) {}

  @Post("roadmaps/:id/lifecycle")
  @ApiOperation({ summary: "Transition roadmap lifecycle (validated, version-checked)" })
  transition(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(roadmapLifecycleTransitionInputSchema))
    body: RoadmapLifecycleTransitionInput,
  ): Promise<RoadmapDto> {
    return this.lifecycle.transition(req.user?.id ?? "", roadmapId, body);
  }

  @Post("roadmaps/:id/baselines")
  @ApiOperation({ summary: "Capture an immutable named baseline (APPROVED/ACTIVE only)" })
  createBaseline(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(createRoadmapBaselineInputSchema)) body: CreateRoadmapBaselineInput,
  ): Promise<RoadmapBaselineDto> {
    return this.baselines.createBaseline(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/baselines")
  @ApiOperation({ summary: "List baselines of a roadmap" })
  listBaselines(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapBaselineDto[]> {
    return this.baselines.listBaselines(req.user?.id ?? "", roadmapId);
  }

  @Get("roadmaps/:id/baselines/:baselineId")
  @ApiOperation({ summary: "Get one baseline (metadata; snapshots are immutable)" })
  getBaseline(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("baselineId") baselineId: string,
  ): Promise<RoadmapBaselineDto> {
    return this.baselines.getBaseline(req.user?.id ?? "", roadmapId, baselineId);
  }

  @Get("roadmaps/:id/baselines/:baselineId/diff")
  @ApiOperation({ summary: "Field-level diff of a baseline vs current canonical roadmap" })
  diffBaseline(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("baselineId") baselineId: string,
  ): Promise<RoadmapBaselineDiff> {
    return this.baselines.diff(req.user?.id ?? "", roadmapId, baselineId);
  }

  @Post("roadmaps/:id/baselines/:baselineId/restore")
  @ApiOperation({ summary: "Copy-forward restore a baseline (new revisions; baseline untouched)" })
  restoreBaseline(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("baselineId") baselineId: string,
  ): Promise<RoadmapRestoreOutput> {
    return this.baselines.restore(req.user?.id ?? "", roadmapId, baselineId);
  }

  @Post("roadmaps/:id/approval-requests")
  @ApiOperation({ summary: "Request roadmap approval (DRAFT moves to IN_REVIEW)" })
  createApprovalRequest(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(createRoadmapApprovalRequestInputSchema))
    body: CreateRoadmapApprovalRequestInput,
  ): Promise<RoadmapApprovalRequestDto> {
    return this.lifecycle.createApprovalRequest(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/approval-requests")
  @ApiOperation({ summary: "List approval requests of a roadmap" })
  listApprovalRequests(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapApprovalRequestDto[]> {
    return this.lifecycle.listApprovalRequests(req.user?.id ?? "", roadmapId);
  }

  @Post("roadmaps/:id/approval-requests/:requestId/decide")
  @ApiOperation({ summary: "Decide an approval request (not by the requester)" })
  decideApprovalRequest(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("requestId") requestId: string,
    @Body(new ZodValidationPipe(decideRoadmapApprovalRequestInputSchema))
    body: DecideRoadmapApprovalRequestInput,
  ): Promise<RoadmapApprovalRequestDto> {
    return this.lifecycle.decide(req.user?.id ?? "", roadmapId, requestId, body);
  }
}
