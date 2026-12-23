import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  roadmapImpactPreviewInputSchema,
  type RoadmapImpactPreviewInput,
  type RoadmapImpactReport,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsImpactService } from "./roadmaps-impact.service.js";

/** Stage 3.9.17: living-roadmap impact analysis (computed-only). */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsImpactController {
  constructor(@Inject(RoadmapsImpactService) private readonly impact: RoadmapsImpactService) {}

  @Get("requirements/:requirementId/roadmap-impact")
  @ApiOperation({ summary: "Impact report for one requirement across linked roadmaps" })
  getForRequirement(
    @Req() req: AuthedRequest,
    @Param("requirementId") requirementId: string,
  ): Promise<RoadmapImpactReport> {
    return this.impact.getForRequirement(req.user?.id ?? "", requirementId);
  }

  @Post("roadmaps/:id/impact-preview")
  @ApiOperation({ summary: "Preview impact of requirement changes on one roadmap (no writes)" })
  preview(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(roadmapImpactPreviewInputSchema)) body: RoadmapImpactPreviewInput,
  ): Promise<RoadmapImpactReport> {
    return this.impact.preview(req.user?.id ?? "", roadmapId, body);
  }
}
