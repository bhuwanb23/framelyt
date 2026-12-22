import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createRoadmapInputSchema,
  createRoadmapItemInputSchema,
  roadmapListQuerySchema,
  updateRoadmapInputSchema,
  updateRoadmapItemInputSchema,
  type CreateRoadmapInput,
  type CreateRoadmapItemInput,
  type RoadmapDto,
  type RoadmapHierarchyNode,
  type RoadmapItemDto,
  type RoadmapListQuery,
  type UpdateRoadmapInput,
  type UpdateRoadmapItemInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsService, type RoadmapHistoryEntry } from "./roadmaps.service.js";

/**
 * Stage 3.9 roadmap routes. Roadmaps/items are ProductEntity rows (types
 * ROADMAP / ROADMAP_ITEM); `:id` is the project id on project routes and
 * the entity id on roadmap/item routes. All routes require auth (401) and
 * project access (outsider 404, viewer 403 on writes).
 */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsController {
  constructor(@Inject(RoadmapsService) private readonly roadmaps: RoadmapsService) {}

  @Post("projects/:id/roadmaps")
  @ApiOperation({ summary: "Create a roadmap (member+)" })
  createRoadmap(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createRoadmapInputSchema)) body: CreateRoadmapInput,
  ): Promise<RoadmapDto> {
    return this.roadmaps.createRoadmap(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/roadmaps")
  @ApiOperation({ summary: "List roadmaps in a project" })
  listRoadmaps(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query(new ZodValidationPipe(roadmapListQuerySchema)) query: RoadmapListQuery,
  ): Promise<RoadmapDto[]> {
    return this.roadmaps.listRoadmaps(req.user?.id ?? "", projectId, query ?? {});
  }

  @Get("roadmaps/:id")
  @ApiOperation({ summary: "Get one roadmap" })
  getRoadmap(@Req() req: AuthedRequest, @Param("id") roadmapId: string): Promise<RoadmapDto> {
    return this.roadmaps.getRoadmap(req.user?.id ?? "", roadmapId);
  }

  @Patch("roadmaps/:id")
  @ApiOperation({ summary: "Update a roadmap (member+, version-checked)" })
  updateRoadmap(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(updateRoadmapInputSchema)) body: UpdateRoadmapInput,
  ): Promise<RoadmapDto> {
    return this.roadmaps.updateRoadmap(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/history")
  @ApiOperation({ summary: "Roadmap revision history (newest first)" })
  getRoadmapHistory(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapHistoryEntry[]> {
    return this.roadmaps.getRoadmapHistory(req.user?.id ?? "", roadmapId);
  }

  @Post("projects/:id/roadmap-items")
  @ApiOperation({ summary: "Create a roadmap item (member+)" })
  createRoadmapItem(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(createRoadmapItemInputSchema)) body: CreateRoadmapItemInput,
  ): Promise<RoadmapItemDto> {
    return this.roadmaps.createRoadmapItem(req.user?.id ?? "", body);
  }

  @Get("roadmaps/:id/items")
  @ApiOperation({ summary: "List items of a roadmap" })
  listRoadmapItems(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapItemDto[]> {
    return this.roadmaps.listRoadmapItems(req.user?.id ?? "", roadmapId);
  }

  @Get("roadmaps/:id/hierarchy")
  @ApiOperation({ summary: "Roadmap item hierarchy tree" })
  getRoadmapHierarchy(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapHierarchyNode[]> {
    return this.roadmaps.getRoadmapHierarchy(req.user?.id ?? "", roadmapId);
  }

  @Get("roadmap-items/:id")
  @ApiOperation({ summary: "Get one roadmap item" })
  getRoadmapItem(@Req() req: AuthedRequest, @Param("id") itemId: string): Promise<RoadmapItemDto> {
    return this.roadmaps.getRoadmapItem(req.user?.id ?? "", itemId);
  }

  @Patch("roadmap-items/:id")
  @ApiOperation({ summary: "Update a roadmap item (member+, version-checked)" })
  updateRoadmapItem(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
    @Body(new ZodValidationPipe(updateRoadmapItemInputSchema)) body: UpdateRoadmapItemInput,
  ): Promise<RoadmapItemDto> {
    return this.roadmaps.updateRoadmapItem(req.user?.id ?? "", itemId, body);
  }
}
