import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createRoadmapShareInputSchema,
  roadmapExportQuerySchema,
  type CreateRoadmapShareInput,
  type RoadmapExportQuery,
  type RoadmapShareCreated,
  type RoadmapShareDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsExportService } from "./roadmaps-export.service.js";

interface TextResponse {
  setHeader(name: string, value: string): void;
  status(code: number): TextResponse;
  send(body: string): void;
}

/** Stage 3.9.19: roadmap export downloads + share management (member+). */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsExportController {
  constructor(@Inject(RoadmapsExportService) private readonly exports: RoadmapsExportService) {}

  @Get("roadmaps/:id/export")
  @ApiOperation({
    summary: "Export roadmap as JSON/CSV/SVG for an audience (canonical or baseline)",
  })
  async exportRoadmap(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Query(new ZodValidationPipe(roadmapExportQuerySchema)) query: RoadmapExportQuery,
    @Res() res: TextResponse,
  ): Promise<void> {
    const out = await this.exports.exportRoadmap(req.user?.id ?? "", roadmapId, query);
    res.setHeader("Content-Type", out.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${out.filename}"`);
    res.setHeader("Content-Length", String(Buffer.byteLength(out.body, "utf8")));
    res.status(200).send(out.body);
  }

  @Post("roadmaps/:id/shares")
  @ApiOperation({ summary: "Create a share link (plaintext token returned once)" })
  createShare(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(createRoadmapShareInputSchema)) body: CreateRoadmapShareInput,
  ): Promise<RoadmapShareCreated> {
    return this.exports.createShare(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/shares")
  @ApiOperation({ summary: "List shares of a roadmap (no tokens)" })
  listShares(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapShareDto[]> {
    return this.exports.listShares(req.user?.id ?? "", roadmapId);
  }

  @Post("roadmaps/:id/shares/:shareId/revoke")
  @ApiOperation({ summary: "Revoke a share link (idempotent)" })
  revokeShare(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("shareId") shareId: string,
  ): Promise<RoadmapShareDto> {
    return this.exports.revokeShare(req.user?.id ?? "", roadmapId, shareId);
  }
}
