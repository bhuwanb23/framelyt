import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  generateRoadmapPreviewInputSchema,
  type GenerateRoadmapPreviewInput,
  type RoadmapGenerateOutput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsAiService } from "./roadmaps-ai.service.js";

/** Stage 3.9.5: AI roadmap generation preview (creates nothing). */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsAiController {
  constructor(@Inject(RoadmapsAiService) private readonly ai: RoadmapsAiService) {}

  @Post("projects/:id/roadmaps/generate-preview")
  @ApiOperation({ summary: "Preview an AI-generated roadmap draft (creates nothing)" })
  generatePreview(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(generateRoadmapPreviewInputSchema))
    body: GenerateRoadmapPreviewInput,
  ): Promise<RoadmapGenerateOutput> {
    return this.ai.generatePreview(req.user?.id ?? "", projectId, body);
  }
}
