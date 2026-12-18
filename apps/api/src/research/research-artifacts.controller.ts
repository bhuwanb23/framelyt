import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createResearchArtifactsRequestSchema,
  type CreateResearchArtifactsRequestInput,
  type CreateResearchArtifactsResponse,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ResearchArtifactService } from "./artifacts/research-artifact.service.js";

/** 3.5.18: research-to-artifact workflow routes. `:id` is the session id. */
@ApiTags("research")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResearchArtifactsController {
  constructor(
    @Inject(ResearchArtifactService) private readonly artifacts: ResearchArtifactService,
  ) {}

  @Post("research/:id/artifacts")
  @ApiOperation({ summary: "3.5.18: generate staged draft artifacts from research outputs" })
  async createArtifacts(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchArtifactsRequestSchema))
    body: CreateResearchArtifactsRequestInput,
  ): Promise<CreateResearchArtifactsResponse> {
    return this.artifacts.createArtifacts(req.user?.id ?? "", id, body);
  }
}
