import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  graphBoolQuerySchema,
  graphDepthQuerySchema,
  graphDirectionSchema,
  graphKindsQuerySchema,
  graphLimitQuerySchema,
  graphPathTargetQuerySchema,
  graphAskSchema,
  graphSuggestionDecisionSchema,
  graphSimulateImpactSchema,
  type GraphAskInput,
  type GraphSuggestionDecisionInput,
  type GraphSimulateImpactInput,
  graphScenarioRequestSchema,
  type GraphScenarioRequest,
  graphCompareRequestSchema,
  type GraphCompareRequest,
  graphChangeProposalCreateSchema,
  type GraphChangeProposalCreate,
  graphProposalDecisionSchema,
  type GraphProposalDecision,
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
import { GraphProposalsService } from "./graph-proposals.service.js";
import { GraphHistoryService } from "./graph-history.service.js";

@ApiTags("graph")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class GraphController {
  constructor(
    @Inject(GraphQueryService) private readonly graphQuery: GraphQueryService,
    @Inject(GraphProposalsService) private readonly graphProposals: GraphProposalsService,
    @Inject(GraphHistoryService) private readonly graphHistory: GraphHistoryService,
  ) {}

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
  @Get("entities/:id/graph/path")
  @ApiOperation({ summary: "Shortest evidence-carrying trace path between two entities" })
  tracePath(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("toId", new ZodValidationPipe(graphPathTargetQuerySchema)) toId: string,
    @Query("types", new ZodValidationPipe(graphTypesQuerySchema)) types?: RelationshipType[],
    @Query("maxDepth", new ZodValidationPipe(graphDepthQuerySchema.optional())) maxDepth?: number,
  ) {
    return this.graphQuery.getTracePath(req.user?.id ?? "", id, { toId, types, maxDepth });
  }

  @Get("projects/:projectId/graph/analysis")
  @ApiOperation({ summary: "Dependency findings over the project impact graph (3.12.9)" })
  projectAnalysis(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.graphQuery.getAnalysis(req.user?.id ?? "", projectId);
  }

  @Get("projects/:projectId/graph/health")
  @ApiOperation({
    summary: "Graph health: extended quality findings + coverage/statistics (3.12.19)",
  })
  projectHealth(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.graphQuery.getGraphHealth(req.user?.id ?? "", projectId);
  }

  @Post("entities/:id/graph/impact")
  @HttpCode(200)
  @ApiOperation({
    summary: "Simulate REMOVE/UPDATE/ARCHIVE impact for an entity (read-only, 3.12.10)",
  })
  simulateImpact(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(graphSimulateImpactSchema)) body: GraphSimulateImpactInput,
  ) {
    return this.graphQuery.simulateImpact(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/graph/scenarios/simulate")
  @HttpCode(200)
  @ApiOperation({
    summary: "Apply hypothetical scenario operations to a cloned projection (read-only, 3.12.13)",
  })
  simulateScenario(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(graphScenarioRequestSchema)) body: GraphScenarioRequest,
  ) {
    return this.graphQuery.simulateScenario(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/graph/compare")
  @HttpCode(200)
  @ApiOperation({ summary: "Diff two graph states: current/scenario (history from 3.12.17)" })
  compareGraphs(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(graphCompareRequestSchema)) body: GraphCompareRequest,
  ) {
    return this.graphQuery.compareGraphs(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/graph/change-proposals")
  @ApiOperation({
    summary: "Create a graph change proposal (DRAFT) from selection + impact (3.12.15)",
  })
  createChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(graphChangeProposalCreateSchema)) body: GraphChangeProposalCreate,
  ) {
    return this.graphProposals.createProposal(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/graph/change-proposals")
  @ApiOperation({ summary: "List graph change proposals for a project (3.12.15)" })
  listChangeProposals(@Req() req: AuthedRequest, @Param("id") id: string) {
    return this.graphProposals.listProposals(req.user?.id ?? "", id);
  }

  @Get("projects/:id/graph/change-proposals/:proposalId")
  @ApiOperation({ summary: "Get one graph change proposal (3.12.15)" })
  getChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.graphProposals.getProposal(req.user?.id ?? "", id, proposalId);
  }

  @Post("projects/:id/graph/change-proposals/:proposalId/submit")
  @HttpCode(200)
  @ApiOperation({ summary: "Submit a DRAFT graph change proposal for review (3.12.16)" })
  submitChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.graphProposals.submitProposal(req.user?.id ?? "", id, proposalId);
  }

  @Post("projects/:id/graph/change-proposals/:proposalId/approve")
  @HttpCode(200)
  @ApiOperation({
    summary: "Approve a graph change proposal (owner/admin, stale-base gated) (3.12.16)",
  })
  approveChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
    @Body(new ZodValidationPipe(graphProposalDecisionSchema)) body: GraphProposalDecision,
  ) {
    return this.graphProposals.approveProposal(req.user?.id ?? "", id, proposalId, body);
  }

  @Post("projects/:id/graph/change-proposals/:proposalId/reject")
  @HttpCode(200)
  @ApiOperation({ summary: "Reject a graph change proposal (3.12.16)" })
  rejectChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.graphProposals.rejectProposal(req.user?.id ?? "", id, proposalId);
  }

  @Post("projects/:id/graph/change-proposals/:proposalId/cancel")
  @HttpCode(200)
  @ApiOperation({ summary: "Cancel a DRAFT/PENDING graph change proposal (proposer) (3.12.16)" })
  cancelChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.graphProposals.cancelProposal(req.user?.id ?? "", id, proposalId);
  }

  @Post("projects/:id/graph/change-proposals/:proposalId/apply")
  @HttpCode(200)
  @ApiOperation({
    summary: "Apply an approved graph change proposal via domain services (3.12.16)",
  })
  applyChangeProposal(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("proposalId") proposalId: string,
  ) {
    return this.graphProposals.applyProposal(req.user?.id ?? "", id, proposalId);
  }

  @Get("projects/:id/graph/history")
  @ApiOperation({
    summary: "As-of graph reconstruction at a timestamp (hybrid ChangeRecord replay) (3.12.17)",
  })
  getGraphHistory(@Req() req: AuthedRequest, @Param("id") id: string, @Query("at") at: string) {
    return this.graphHistory.getHistoryAt(req.user?.id ?? "", id, at ?? "");
  }

  @Get("projects/:id/graph/freshness")
  @ApiOperation({ summary: "Graph projection freshness version for this project (3.12.18)" })
  getGraphFreshness(@Req() req: AuthedRequest, @Param("id") id: string) {
    return this.graphHistory.getFreshness(req.user?.id ?? "", id);
  }

  @Get("projects/:id/graph/history/entities/:entityId")
  @ApiOperation({ summary: "Change timeline for one entity (3.12.17)" })
  getGraphEntityTimeline(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("entityId") entityId: string,
  ) {
    return this.graphHistory.getEntityTimeline(req.user?.id ?? "", id, entityId);
  }

  @Post("entities/:id/graph/ask")
  @HttpCode(200)
  @ApiOperation({ summary: "Ask the graph assistant about an entity neighborhood (3.12.11)" })
  askEntity(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(graphAskSchema)) body: GraphAskInput,
  ) {
    return this.graphQuery.askGraph(req.user?.id ?? "", { entityId: id }, body);
  }

  @Post("projects/:projectId/graph/ask")
  @HttpCode(200)
  @ApiOperation({ summary: "Ask the graph assistant about a whole project graph (3.12.11)" })
  askProject(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(graphAskSchema)) body: GraphAskInput,
  ) {
    return this.graphQuery.askGraph(req.user?.id ?? "", { projectId }, body);
  }

  @Get("projects/:projectId/graph/suggestions")
  @ApiOperation({ summary: "Deterministic relationship suggestions for a project (3.12.12)" })
  projectSuggestions(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.graphQuery.getSuggestions(req.user?.id ?? "", projectId);
  }

  @Post("projects/:projectId/graph/suggestions/accept")
  @HttpCode(200)
  @ApiOperation({ summary: "Accept a suggestion — the only write path, via RelationshipsService" })
  acceptSuggestion(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(graphSuggestionDecisionSchema)) body: GraphSuggestionDecisionInput,
  ) {
    return this.graphQuery.acceptSuggestion(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/graph/suggestions/reject")
  @HttpCode(200)
  @ApiOperation({ summary: "Dismiss a suggestion (stateless, no writes)" })
  rejectSuggestion(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(graphSuggestionDecisionSchema)) body: GraphSuggestionDecisionInput,
  ) {
    return this.graphQuery.rejectSuggestion(req.user?.id ?? "", projectId, body);
  }
}
