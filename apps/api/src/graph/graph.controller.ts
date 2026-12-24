import { Controller, Get, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  graphBoolQuerySchema,
  graphDepthQuerySchema,
  graphDirectionSchema,
  graphKindsQuerySchema,
  graphLimitQuerySchema,
  graphOffsetQuerySchema,
  graphSearchQuerySchema,
  graphTypesQuerySchema,
  type GraphDirection,
  type ProductEntityType,
  type RelationshipType,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { GraphQueryService } from "./graph-query.service.js";

@ApiTags("graph")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class GraphController {
  constructor(@Inject(GraphQueryService) private readonly graphQuery: GraphQueryService) {}

  @Get("projects/:projectId/graph")
  @ApiOperation({ summary: "Project impact graph with kind/type filters and node pagination" })
  projectGraph(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("kinds", new ZodValidationPipe(graphKindsQuerySchema)) kinds?: ProductEntityType[],
    @Query("types", new ZodValidationPipe(graphTypesQuerySchema)) types?: RelationshipType[],
    @Query("limit", new ZodValidationPipe(graphLimitQuerySchema.optional())) limit?: number,
    @Query("offset", new ZodValidationPipe(graphOffsetQuerySchema.optional())) offset?: number,
    @Query("q", new ZodValidationPipe(graphSearchQuerySchema.optional())) q?: string,
    @Query("stale", new ZodValidationPipe(graphBoolQuerySchema)) stale?: "true" | "false",
    @Query("hasEvidence", new ZodValidationPipe(graphBoolQuerySchema))
    hasEvidence?: "true" | "false",
  ) {
    return this.graphQuery.getProjectGraph(req.user?.id ?? "", projectId, {
      kinds,
      types,
      limit,
      offset,
      q,
      stale: stale === undefined ? undefined : stale === "true",
      hasEvidence: hasEvidence === undefined ? undefined : hasEvidence === "true",
    });
  }

  @Get("entities/:id/graph/expand")
  @ApiOperation({ summary: "Depth-bounded neighborhood expansion around an entity" })
  expandNeighborhood(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("depth", new ZodValidationPipe(graphDepthQuerySchema.optional())) depth?: number,
    @Query("direction", new ZodValidationPipe(graphDirectionSchema.optional()))
    direction?: GraphDirection,
    @Query("types", new ZodValidationPipe(graphTypesQuerySchema)) types?: RelationshipType[],
    @Query("kinds", new ZodValidationPipe(graphKindsQuerySchema)) kinds?: ProductEntityType[],
    @Query("q", new ZodValidationPipe(graphSearchQuerySchema.optional())) q?: string,
    @Query("stale", new ZodValidationPipe(graphBoolQuerySchema)) stale?: "true" | "false",
    @Query("hasEvidence", new ZodValidationPipe(graphBoolQuerySchema))
    hasEvidence?: "true" | "false",
  ) {
    return this.graphQuery.expandNeighborhood(req.user?.id ?? "", id, {
      depth,
      direction,
      types,
      kinds,
      q,
      stale: stale === undefined ? undefined : stale === "true",
      hasEvidence: hasEvidence === undefined ? undefined : hasEvidence === "true",
    });
  }
}
