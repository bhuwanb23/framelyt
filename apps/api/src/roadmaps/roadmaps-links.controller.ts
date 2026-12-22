import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createRoadmapLinkInputSchema,
  createRoadmapSavedViewInputSchema,
  type CreateRoadmapLinkInput,
  type CreateRoadmapSavedViewInput,
  type RoadmapLinkDto,
  type RoadmapLinkTarget,
  type RoadmapSavedViewDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsLinksService } from "./roadmaps-links.service.js";

/** Stage 3.9.6/3.9.7: item links, link targets, per-user saved views. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsLinksController {
  constructor(@Inject(RoadmapsLinksService) private readonly links: RoadmapsLinksService) {}

  @Post("roadmap-items/:id/links")
  @ApiOperation({ summary: "Link a roadmap item to a requirement or goal (member+)" })
  createLink(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
    @Body(new ZodValidationPipe(createRoadmapLinkInputSchema)) body: CreateRoadmapLinkInput,
  ): Promise<RoadmapLinkDto> {
    return this.links.createLink(req.user?.id ?? "", itemId, body);
  }

  @Get("roadmap-items/:id/links")
  @ApiOperation({ summary: "List links of a roadmap item" })
  listLinks(@Req() req: AuthedRequest, @Param("id") itemId: string): Promise<RoadmapLinkDto[]> {
    return this.links.listLinks(req.user?.id ?? "", itemId);
  }

  @Delete("roadmap-items/:id/links/:linkId")
  @ApiOperation({ summary: "Remove a roadmap item link (member+)" })
  deleteLink(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
    @Param("linkId") linkId: string,
  ): Promise<{ deleted: true }> {
    return this.links.deleteLink(req.user?.id ?? "", itemId, linkId);
  }

  @Get("projects/:id/roadmap-link-targets")
  @ApiOperation({ summary: "Linkable requirements and goals in the project" })
  listLinkTargets(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<RoadmapLinkTarget[]> {
    return this.links.listLinkTargets(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/roadmap-views")
  @ApiOperation({ summary: "Save a roadmap view (member+)" })
  createSavedView(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createRoadmapSavedViewInputSchema))
    body: CreateRoadmapSavedViewInput,
  ): Promise<RoadmapSavedViewDto> {
    return this.links.createSavedView(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/roadmap-views")
  @ApiOperation({ summary: "List my saved roadmap views" })
  listSavedViews(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<RoadmapSavedViewDto[]> {
    return this.links.listSavedViews(req.user?.id ?? "", projectId);
  }

  @Delete("projects/:id/roadmap-views/:viewId")
  @ApiOperation({ summary: "Delete one of my saved roadmap views" })
  deleteSavedView(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("viewId") viewId: string,
  ): Promise<{ deleted: true }> {
    return this.links.deleteSavedView(req.user?.id ?? "", projectId, viewId);
  }
}
