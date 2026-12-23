import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  extractPreviewInputSchema,
  generatePreviewInputSchema,
  revisePreviewInputSchema,
  type ExtractPreviewInput,
  type ExtractRequirementsOutput,
  type GeneratePreviewInput,
  type GenerateRequirementsOutput,
  type RevisePreviewInput,
  type ReviseRequirementOutput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RequirementsAiService } from "./requirements-ai.service.js";

/**
 * Stage 3.8 AI preview routes (3.8.4/3.8.5/3.8.7). Previews never persist;
 * apply goes through the bulk-create / PATCH endpoints. All routes require
 * auth (401) and project access (outsider 404).
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RequirementsAiController {
  constructor(@Inject(RequirementsAiService) private readonly ai: RequirementsAiService) {}

  @Post("projects/:id/requirements/extract-preview")
  @ApiOperation({ summary: "Extract requirement candidates from a source (preview)" })
  extract(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(extractPreviewInputSchema)) body: ExtractPreviewInput,
  ): Promise<ExtractRequirementsOutput> {
    return this.ai.extractPreview(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/requirements/generate-preview")
  @ApiOperation({ summary: "Generate MVP requirement candidates (preview)" })
  generate(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(generatePreviewInputSchema)) body: GeneratePreviewInput,
  ): Promise<GenerateRequirementsOutput> {
    return this.ai.generatePreview(req.user?.id ?? "", projectId, body);
  }

  @Post("requirements/:id/revise-preview")
  @ApiOperation({ summary: "One editor AI action preview for a requirement" })
  revise(
    @Req() req: AuthedRequest,
    @Param("id") entityId: string,
    @Body(new ZodValidationPipe(revisePreviewInputSchema)) body: RevisePreviewInput,
  ): Promise<ReviseRequirementOutput> {
    return this.ai.revisePreview(req.user?.id ?? "", entityId, body);
  }
}
