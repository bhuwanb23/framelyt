import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  calculateScheduleInputSchema,
  type CalculateScheduleInput,
  type RoadmapSchedule,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsSchedulingService } from "./roadmaps-scheduling.service.js";

/** Stage 3.9.12: deterministic CPM schedule calculation. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsSchedulingController {
  constructor(
    @Inject(RoadmapsSchedulingService) private readonly scheduling: RoadmapsSchedulingService,
  ) {}

  @Post("roadmaps/:id/schedule/calculate")
  @ApiOperation({ summary: "Compute a dependency-aware schedule (CPM, working days)" })
  calculate(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(calculateScheduleInputSchema)) body: CalculateScheduleInput,
  ): Promise<RoadmapSchedule> {
    return this.scheduling.calculate(req.user?.id ?? "", roadmapId, body);
  }
}
