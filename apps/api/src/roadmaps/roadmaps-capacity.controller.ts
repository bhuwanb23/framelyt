import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createCapacityEntryInputSchema,
  createCapacityPlanInputSchema,
  type CapacityEntryDto,
  type CapacityPlanDto,
  type CapacityWorkload,
  type CreateCapacityEntryInput,
  type CreateCapacityPlanInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsCapacityService } from "./roadmaps-capacity.service.js";

/** Stage 3.9.11: capacity plans, entries, and workload analysis. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsCapacityController {
  constructor(
    @Inject(RoadmapsCapacityService) private readonly capacity: RoadmapsCapacityService,
  ) {}

  @Post("projects/:id/capacity-plans")
  @ApiOperation({ summary: "Create a capacity plan (member+)" })
  createPlan(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createCapacityPlanInputSchema)) body: CreateCapacityPlanInput,
  ): Promise<CapacityPlanDto> {
    return this.capacity.createPlan(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/capacity-plans")
  @ApiOperation({ summary: "List capacity plans in a project" })
  listPlans(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<CapacityPlanDto[]> {
    return this.capacity.listPlans(req.user?.id ?? "", projectId);
  }

  @Post("capacity-plans/:id/entries")
  @ApiOperation({ summary: "Add a capacity entry (member+)" })
  createEntry(
    @Req() req: AuthedRequest,
    @Param("id") planId: string,
    @Body(new ZodValidationPipe(createCapacityEntryInputSchema)) body: CreateCapacityEntryInput,
  ): Promise<CapacityEntryDto> {
    return this.capacity.createEntry(req.user?.id ?? "", planId, body);
  }

  @Get("capacity-plans/:id/entries")
  @ApiOperation({ summary: "List entries of a capacity plan" })
  listEntries(@Req() req: AuthedRequest, @Param("id") planId: string): Promise<CapacityEntryDto[]> {
    return this.capacity.listEntries(req.user?.id ?? "", planId);
  }

  @Get("capacity-plans/:id/workload")
  @ApiOperation({ summary: "Per-user/period workload with over-allocation warnings" })
  workload(@Req() req: AuthedRequest, @Param("id") planId: string): Promise<CapacityWorkload> {
    return this.capacity.workload(req.user?.id ?? "", planId);
  }
}
