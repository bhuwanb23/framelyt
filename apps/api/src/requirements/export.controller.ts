import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createHandoffDocumentInputSchema,
  requirementExportInputSchema,
  type CreateHandoffDocumentInput,
  type DocumentDto,
  type RequirementExportInput,
  type RequirementExportResult,
  type RequirementIntegrationList,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ExportService } from "./export.service.js";

/**
 * Stage 3.8.18/3.8.19: cross-studio integration read + deterministic exports
 * + Document Studio handoff documents.
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ExportController {
  constructor(@Inject(ExportService) private readonly exports: ExportService) {}

  @Post("projects/:projectId/requirements/export")
  @ApiOperation({ summary: "Export requirements as Markdown, CSV, or JSON" })
  exportRequirements(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(requirementExportInputSchema)) body: RequirementExportInput,
  ): Promise<RequirementExportResult> {
    return this.exports.exportRequirements(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/requirements/handoff-documents")
  @ApiOperation({ summary: "Create a formatted handoff document in Document Studio" })
  createHandoffDocument(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createHandoffDocumentInputSchema)) body: CreateHandoffDocumentInput,
  ): Promise<DocumentDto> {
    return this.exports.createHandoffDocument(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/requirements/integration")
  @ApiOperation({ summary: "Stable requirement read contract for Roadmap/Task stages" })
  getIntegration(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<RequirementIntegrationList> {
    return this.exports.getIntegration(req.user?.id ?? "", projectId);
  }
}
