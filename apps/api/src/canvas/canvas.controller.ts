import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  aiEditPreviewRequestSchema,
  aiRefreshPreviewRequestSchema,
  convertCanvasApplyRequestSchema,
  convertCanvasPreviewRequestSchema,
  createCanvasRequestSchema,
  duplicateCanvasRequestSchema,
  fromArtifactPreviewRequestSchema,
  generateDiagramRequestSchema,
  instantiateCanvasFromTemplateRequestSchema,
  saveCanvasRevisionRequestSchema,
  updateCanvasRequestSchema,
  visualOperationBatchSchema,
  type AiEditPreviewDto,
  type AiEditPreviewRequestInput,
  type AiRefreshPreviewRequestInput,
  type CanvasDto,
  type CanvasLinkDto,
  type CanvasRevisionDetail,
  type CanvasRevisionSummary,
  type CanvasSummaryDto,
  type CanvasTemplateSummary,
  type ConvertCanvasApplyRequestInput,
  type ConvertCanvasPreviewDto,
  type ConvertCanvasPreviewRequestInput,
  type CreateCanvasRequestInput,
  type DocumentDto,
  type FromArtifactPreviewDto,
  type FromArtifactPreviewRequestInput,
  type GenerateDiagramPreviewDto,
  type GenerateDiagramRequestInput,
  type InstantiateCanvasFromTemplateRequestInput,
  type DuplicateCanvasRequestInput,
  type SaveCanvasRevisionRequestInput,
  type UpdateCanvasRequestInput,
  type VisualOperationBatch,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { CanvasService } from "./canvas.service.js";
import { CanvasAiService } from "./canvas-ai.service.js";
import { CanvasBrainService } from "./canvas-brain.service.js";
import { CanvasConversionService } from "./canvas-conversion.service.js";

/**
 * 3.6.2: canvas routes. Thin controller — validation via Zod pipes,
 * authz (outsider 404, viewer 403 on writes) in the service, like every
 * other feature controller. Every route sits behind AuthGuard.
 */
@ApiTags("canvas")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class CanvasController {
  constructor(
    @Inject(CanvasService) private readonly canvases: CanvasService,
    @Inject(CanvasAiService) private readonly canvasAi: CanvasAiService,
    @Inject(CanvasBrainService) private readonly canvasBrain: CanvasBrainService,
    @Inject(CanvasConversionService) private readonly canvasConversion: CanvasConversionService,
  ) {}

  @Post("projects/:id/canvases")
  @ApiOperation({ summary: "3.6.2: create a canvas (freeform or structured diagram)" })
  async createCanvas(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createCanvasRequestSchema)) body: CreateCanvasRequestInput,
  ): Promise<CanvasDto> {
    return this.canvases.createCanvas(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/canvases")
  @ApiOperation({ summary: "3.6.2: list canvases in a project" })
  async listCanvases(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CanvasSummaryDto[]> {
    return this.canvases.listCanvases(req.user?.id ?? "", id);
  }

  @Get("projects/:id/canvases/templates")
  @ApiOperation({ summary: "3.6.7: list diagram templates for the gallery" })
  async listCanvasTemplates(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CanvasTemplateSummary[]> {
    return this.canvases.listCanvasTemplates(req.user?.id ?? "", id);
  }

  @Post("projects/:id/canvases/from-template")
  @ApiOperation({ summary: "3.6.7: create a canvas from a template (validated revision 1)" })
  async instantiateFromTemplate(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(instantiateCanvasFromTemplateRequestSchema))
    body: InstantiateCanvasFromTemplateRequestInput,
  ): Promise<CanvasDto> {
    return this.canvases.instantiateFromTemplate(req.user?.id ?? "", id, body);
  }

  @Get("canvases/:id")
  @ApiOperation({ summary: "3.6.2: read a canvas at its current revision" })
  async getCanvas(@Req() req: AuthedRequest, @Param("id") id: string): Promise<CanvasDto> {
    return this.canvases.getCanvas(req.user?.id ?? "", id);
  }

  @Patch("canvases/:id")
  @ApiOperation({ summary: "3.6.2: rename a canvas or change its type/renderer/status" })
  async updateCanvas(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateCanvasRequestSchema)) body: UpdateCanvasRequestInput,
  ): Promise<CanvasDto> {
    return this.canvases.updateCanvas(req.user?.id ?? "", id, body);
  }

  @Put("canvases/:id/revisions")
  @ApiOperation({ summary: "3.6.2: save a new immutable revision (expectedRevision required)" })
  async saveRevision(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(saveCanvasRevisionRequestSchema))
    body: SaveCanvasRevisionRequestInput,
  ): Promise<CanvasDto> {
    return this.canvases.saveRevision(req.user?.id ?? "", id, body);
  }

  @Get("canvases/:id/revisions")
  @ApiOperation({ summary: "3.6.2: list revision summaries (history UI lands in 3.6.15)" })
  async listRevisions(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CanvasRevisionSummary[]> {
    return this.canvases.listRevisions(req.user?.id ?? "", id);
  }

  @Get("canvases/:id/revisions/:version")
  @ApiOperation({ summary: "3.6.2: read one revision's document" })
  async getRevision(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("version", ParseIntPipe) version: number,
  ): Promise<CanvasRevisionDetail> {
    return this.canvases.getRevision(req.user?.id ?? "", id, version);
  }

  @Post("projects/:id/canvases/generate-preview")
  @ApiOperation({ summary: "3.6.8: preview an AI-generated diagram (nothing persisted)" })
  async generatePreview(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateDiagramRequestSchema)) body: GenerateDiagramRequestInput,
  ): Promise<GenerateDiagramPreviewDto> {
    return this.canvasAi.generatePreview(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/canvases/from-artifact-preview")
  @ApiOperation({ summary: "3.6.14: preview a diagram converted from a document" })
  async fromArtifactPreview(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(fromArtifactPreviewRequestSchema))
    body: FromArtifactPreviewRequestInput,
  ): Promise<FromArtifactPreviewDto> {
    return this.canvasConversion.fromArtifactPreview(req.user?.id ?? "", id, body);
  }

  @Post("canvases/:id/ai-edit-preview")
  @ApiOperation({ summary: "3.6.9/3.6.10: preview AI edit operations against baseRevision" })
  async aiEditPreview(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(aiEditPreviewRequestSchema)) body: AiEditPreviewRequestInput,
  ): Promise<AiEditPreviewDto> {
    return this.canvasAi.editPreview(req.user?.id ?? "", id, body);
  }

  @Post("canvases/:id/ai-edit/apply")
  @ApiOperation({ summary: "3.6.9: apply approved AI operations as a new revision" })
  async aiEditApply(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(visualOperationBatchSchema)) body: VisualOperationBatch,
  ): Promise<CanvasDto> {
    return this.canvasAi.applyEdit(req.user?.id ?? "", id, body);
  }

  @Post("canvases/:id/ai-refresh-preview")
  @ApiOperation({ summary: "3.6.12: preview AI corrections for stale linked elements" })
  async aiRefreshPreview(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(aiRefreshPreviewRequestSchema)) body: AiRefreshPreviewRequestInput,
  ): Promise<AiEditPreviewDto> {
    return this.canvasAi.refreshPreview(req.user?.id ?? "", id, body);
  }

  @Get("canvases/:id/links")
  @ApiOperation({ summary: "3.6.11: resolve Product Brain links (broken/stale state)" })
  async canvasLinks(@Req() req: AuthedRequest, @Param("id") id: string): Promise<CanvasLinkDto[]> {
    return this.canvasBrain.getLinks(req.user?.id ?? "", id);
  }

  @Post("canvases/:id/convert-preview")
  @ApiOperation({ summary: "3.6.13: preview a document converted from this canvas" })
  async convertPreview(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(convertCanvasPreviewRequestSchema))
    body: ConvertCanvasPreviewRequestInput,
  ): Promise<ConvertCanvasPreviewDto> {
    return this.canvasConversion.convertPreview(req.user?.id ?? "", id, body);
  }

  @Post("canvases/:id/convert/apply")
  @ApiOperation({ summary: "3.6.13: create the converted document with provenance" })
  async convertApply(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(convertCanvasApplyRequestSchema))
    body: ConvertCanvasApplyRequestInput,
  ): Promise<DocumentDto> {
    return this.canvasConversion.convertApply(req.user?.id ?? "", id, body);
  }

  @Post("canvases/:id/duplicate")
  @ApiOperation({ summary: "3.6.2: duplicate a canvas at its current revision" })
  async duplicateCanvas(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(duplicateCanvasRequestSchema)) body: DuplicateCanvasRequestInput,
  ): Promise<CanvasDto> {
    return this.canvases.duplicateCanvas(req.user?.id ?? "", id, body ?? {});
  }
}
