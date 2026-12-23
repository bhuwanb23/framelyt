import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  roadmapPrioritizationInputSchema,
  type RoadmapItemDto,
  type RoadmapPrioritizationInput,
  type RoadmapPrioritizationPreview,
  type RoadmapRanking,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsPrioritizationService } from "./roadmaps-prioritization.service.js";

/** Stage 3.9.10: deterministic prioritization preview/apply + ranking. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsPrioritizationController {
  constructor(
    @Inject(RoadmapsPrioritizationService)
    private readonly prioritization: RoadmapsPrioritizationService,
  ) {}

  @Post("roadmap-items/:id/prioritize")
  @ApiOperation({ summary: "Score and store an item's prioritization (member+)" })
  prioritize(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
    @Body(new ZodValidationPipe(roadmapPrioritizationInputSchema))
    body: RoadmapPrioritizationInput,
  ): Promise<RoadmapItemDto> {
    return this.prioritization.prioritize(req.user?.id ?? "", itemId, body);
  }

  @Post("roadmaps/:id/prioritize-preview")
  @ApiOperation({ summary: "Preview a prioritization score without writing" })
  preview(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(roadmapPrioritizationInputSchema))
    body: RoadmapPrioritizationInput,
  ): Promise<RoadmapPrioritizationPreview> {
    return this.prioritization.previewForRoadmap(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/ranking")
  @ApiOperation({ summary: "Items ranked by stored prioritization score" })
  ranking(@Req() req: AuthedRequest, @Param("id") roadmapId: string): Promise<RoadmapRanking> {
    return this.prioritization.ranking(req.user?.id ?? "", roadmapId);
  }
}
