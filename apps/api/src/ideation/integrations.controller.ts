import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  attachEvidenceInputSchema,
  convertApplyInputSchema,
  convertPreviewInputSchema,
  launchResearchInputSchema,
  removeEvidenceInputSchema,
  visualizeConceptInputSchema,
  type AttachEvidenceInput,
  type Concept,
  type ConvertApplyInput,
  type ConvertPreview,
  type ConvertPreviewInput,
  type ConvertResult,
  type EvidenceHealthItem,
  type LaunchResearchInput,
  type RemoveEvidenceInput,
  type VisualizeConceptInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ConversionService } from "./conversion.service.js";
import { IntegrationService } from "./integration.service.js";

/**
 * Stage 3.7.14–3.7.16 routes: evidence attach/health, concept visualization,
 * research launch, and concept→artifact conversion (preview → confirm).
 * Auth (401) + project access (outsider 404, viewer 403 on writes).
 */
@ApiTags("ideation-integrations")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class IntegrationsController {
  constructor(
    @Inject(IntegrationService) private readonly integrations: IntegrationService,
    @Inject(ConversionService) private readonly conversions: ConversionService,
  ) {}

  @Post("concepts/:id/evidence")
  @ApiOperation({ summary: "Attach evidence to a concept (member+)" })
  attach(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(attachEvidenceInputSchema)) body: AttachEvidenceInput,
  ): Promise<Concept> {
    return this.integrations.attachEvidence(req.user?.id ?? "", conceptId, body);
  }

  @Post("concepts/:id/evidence/remove")
  @ApiOperation({ summary: "Remove evidence from a concept (member+)" })
  remove(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(removeEvidenceInputSchema)) body: RemoveEvidenceInput,
  ): Promise<Concept> {
    return this.integrations.removeEvidence(req.user?.id ?? "", conceptId, body);
  }

  @Get("concepts/:id/evidence-health")
  @ApiOperation({ summary: "Deterministic evidence health (FRESH/STALE/BROKEN)" })
  health(@Req() req: AuthedRequest, @Param("id") conceptId: string): Promise<EvidenceHealthItem[]> {
    return this.integrations.evidenceHealth(req.user?.id ?? "", conceptId);
  }

  @Post("concepts/:id/visualize")
  @ApiOperation({ summary: "Visualize a concept as a canvas (member+)" })
  visualize(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(visualizeConceptInputSchema)) body: VisualizeConceptInput,
  ): Promise<{ artifactId: string; canvasId: string; concept: Concept }> {
    return this.integrations.visualizeConcept(req.user?.id ?? "", conceptId, body);
  }

  @Post("ideas/:id/research-session")
  @ApiOperation({ summary: "Launch a research session from an idea (member+)" })
  launchResearch(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(launchResearchInputSchema)) body: LaunchResearchInput,
  ): Promise<{ sessionId: string; title: string }> {
    return this.integrations.launchResearchSession(req.user?.id ?? "", ideaId, body);
  }

  @Post("concepts/:id/convert-preview")
  @ApiOperation({ summary: "Preview concept conversion (deterministic, not persisted)" })
  convertPreview(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(convertPreviewInputSchema)) body: ConvertPreviewInput,
  ): Promise<ConvertPreview> {
    return this.conversions.preview(req.user?.id ?? "", conceptId, body.target);
  }

  @Post("concepts/:id/convert")
  @ApiOperation({ summary: "Convert a concept to an artifact (member+, provenance stamped)" })
  convert(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(convertApplyInputSchema)) body: ConvertApplyInput,
  ): Promise<ConvertResult> {
    return this.conversions.apply(req.user?.id ?? "", conceptId, body);
  }
}
