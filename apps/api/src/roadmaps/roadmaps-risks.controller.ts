import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  detectRoadmapRisksInputSchema,
  updateRoadmapRiskInputSchema,
  type DetectRoadmapRisksInput,
  type RoadmapRiskDto,
  type UpdateRoadmapRiskInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsRisksService } from "./roadmaps-risks.service.js";

/** Stage 3.9.14: risk detection + review endpoints. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsRisksController {
  constructor(@Inject(RoadmapsRisksService) private readonly risks: RoadmapsRisksService) {}

  @Post("roadmaps/:id/risks/detect")
  @ApiOperation({ summary: "Run deterministic risk detection (upsert by risk key)" })
  detect(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(detectRoadmapRisksInputSchema)) body: DetectRoadmapRisksInput,
  ): Promise<RoadmapRiskDto[]> {
    return this.risks.detect(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/risks")
  @ApiOperation({ summary: "List detected risks (severity order)" })
  listRisks(@Req() req: AuthedRequest, @Param("id") roadmapId: string): Promise<RoadmapRiskDto[]> {
    return this.risks.listRisks(req.user?.id ?? "", roadmapId);
  }

  @Patch("roadmaps/:id/risks/:riskId")
  @ApiOperation({ summary: "Review a risk: status, owner, mitigation" })
  patchRisk(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("riskId") riskId: string,
    @Body(new ZodValidationPipe(updateRoadmapRiskInputSchema)) body: UpdateRoadmapRiskInput,
  ): Promise<RoadmapRiskDto> {
    return this.risks.patchRisk(req.user?.id ?? "", roadmapId, riskId, body);
  }
}
