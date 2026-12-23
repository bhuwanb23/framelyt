import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createRoadmapDependencyInputSchema,
  type CreateRoadmapDependencyInput,
  type RoadmapDependencyAnalysis,
  type RoadmapDependencyDto,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsDependenciesService } from "./roadmaps-dependencies.service.js";

/** Stage 3.9.9: item dependencies + dependency analysis. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsDependenciesController {
  constructor(
    @Inject(RoadmapsDependenciesService) private readonly dependencies: RoadmapsDependenciesService,
  ) {}

  @Post("roadmap-items/:id/dependencies")
  @ApiOperation({ summary: "Add an item dependency (member+)" })
  createDependency(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
    @Body(new ZodValidationPipe(createRoadmapDependencyInputSchema))
    body: CreateRoadmapDependencyInput,
  ): Promise<RoadmapDependencyDto> {
    return this.dependencies.createDependency(req.user?.id ?? "", itemId, body);
  }

  @Get("roadmap-items/:id/dependencies")
  @ApiOperation({ summary: "List dependencies touching an item" })
  listDependencies(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
  ): Promise<RoadmapDependencyDto[]> {
    return this.dependencies.listDependencies(req.user?.id ?? "", itemId);
  }

  @Delete("roadmap-items/:id/dependencies/:edgeId")
  @ApiOperation({ summary: "Remove an item dependency (member+)" })
  deleteDependency(
    @Req() req: AuthedRequest,
    @Param("id") itemId: string,
    @Param("edgeId") edgeId: string,
  ): Promise<{ deleted: true }> {
    return this.dependencies.deleteDependency(req.user?.id ?? "", itemId, edgeId);
  }

  @Get("roadmaps/:id/dependency-analysis")
  @ApiOperation({ summary: "Critical path, blockers, upstream/downstream for a roadmap" })
  getAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapDependencyAnalysis> {
    return this.dependencies.getAnalysis(req.user?.id ?? "", roadmapId);
  }
}
