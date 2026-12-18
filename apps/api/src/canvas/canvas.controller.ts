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
  createCanvasRequestSchema,
  duplicateCanvasRequestSchema,
  instantiateCanvasFromTemplateRequestSchema,
  saveCanvasRevisionRequestSchema,
  updateCanvasRequestSchema,
  type CanvasDto,
  type CanvasRevisionDetail,
  type CanvasRevisionSummary,
  type CanvasSummaryDto,
  type CanvasTemplateSummary,
  type CreateCanvasRequestInput,
  type InstantiateCanvasFromTemplateRequestInput,
  type DuplicateCanvasRequestInput,
  type SaveCanvasRevisionRequestInput,
  type UpdateCanvasRequestInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { CanvasService } from "./canvas.service.js";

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
  constructor(@Inject(CanvasService) private readonly canvases: CanvasService) {}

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
