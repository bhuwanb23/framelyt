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
  acquireResearchSourceRequestSchema,
  createResearchClaimInputSchema,
  createResearchFindingInputSchema,
  createResearchRequestSchema,
  createResearchSourceInputSchema,
  discoverResearchSourcesRequestSchema,
  generateCompetitorAnalysisRequestSchema,
  generateCustomerAnalysisRequestSchema,
  generateOpportunityAnalysisRequestSchema,
  generateTechnicalAnalysisRequestSchema,
  generateVerificationRequestSchema,
  generateCriticRequestSchema,
  generateMarketAnalysisRequestSchema,
  researchConnectorFetchRequestSchema,
  researchConnectorSearchRequestSchema,
  researchPlanEditRequestSchema,
  reviewResearchClaimInputSchema,
  updateResearchClaimInputSchema,
  updateResearchRequestSchema,
  type AcquireResearchSourceRequestInput,
  type CreateResearchClaimInput,
  type CreateResearchFindingInput,
  type CreateResearchRequestInput,
  type CreateResearchSourceInput,
  type DiscoveredResearchSource,
  type DiscoverResearchSourcesRequestInput,
  type ExtractResearchClaimsResult,
  type CompetitorAnalysisDto,
  type CustomerAnalysisDto,
  type GenerateCustomerAnalysisRequestInput,
  type GenerateOpportunityAnalysisRequestInput,
  type GenerateTechnicalAnalysisRequestInput,
  type GenerateVerificationRequestInput,
  type GenerateCriticRequestInput,
  type CriticAnalysisDto,
  type OpportunityAnalysisDto,
  type TechnicalAnalysisDto,
  type VerificationAnalysisDto,
  type CompetitorCompare,
  type GenerateCompetitorAnalysisRequestInput,
  type GenerateMarketAnalysisRequestInput,
  type MarketAnalysisDto,
  type ResearchClaim,
  type ResearchClaimHistoryEntry,
  type ResearchEvidenceRepository,
  type ResearchSourceComparison,
  type ReviewResearchClaimInput,
  type UpdateResearchClaimInput,
  type ResearchConnectorFetchRequestInput,
  type ResearchConnectorHealth,
  type ResearchConnectorInfo,
  type ResearchConnectorSearchRequestInput,
  type ResearchFinding,
  type ResearchPlanDto,
  type ResearchPlanEditRequestInput,
  type ResearchRunDto,
  type ResearchRunStep,
  type ResearchSessionDetail,
  type ResearchSource,
  type UpdateResearchRequestInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ResearchAcquisitionService, type AcquireResult } from "./research-acquisition.service.js";
import {
  ResearchConnectorsService,
  type ConnectorFetchResponse,
  type ConnectorSearchResponse,
} from "./research-connectors.service.js";
import { ResearchEnginesService } from "./research-engines.service.js";
import { ResearchEvidenceService } from "./research-evidence.service.js";
import { ResearchRuntimeService } from "./research-runtime.service.js";
import { ResearchService } from "./research.service.js";

/**
 * Stage 3.5.3: research session routes.
 * Sessions belong to one project. `:id` is the session id; project-scoped
 * routes use the project id. All routes require auth (401) and project
 * access (outsider 404, viewer 403 on writes).
 */
@ApiTags("research")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ResearchController {
  constructor(
    @Inject(ResearchService) private readonly research: ResearchService,
    @Inject(ResearchConnectorsService) private readonly connectors: ResearchConnectorsService,
    @Inject(ResearchAcquisitionService) private readonly acquisition: ResearchAcquisitionService,
    @Inject(ResearchEvidenceService) private readonly evidence: ResearchEvidenceService,
    @Inject(ResearchRuntimeService) private readonly runtime: ResearchRuntimeService,
    @Inject(ResearchEnginesService) private readonly engines: ResearchEnginesService,
  ) {}

  @Post("projects/:id/research")
  @ApiOperation({ summary: "Create a research session (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createResearchRequestSchema)) body: CreateResearchRequestInput,
  ): Promise<ResearchSessionDetail> {
    return this.research.createSession(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/research")
  @ApiOperation({ summary: "List research sessions in a project (member only)" })
  list(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<ResearchSessionDetail[]> {
    return this.research.listSessions(req.user?.id ?? "", projectId);
  }

  // 3.5.5: connector routes are declared before the `research/:id` routes so
  // the literal path wins. No project scope: connectors are server settings.
  @Get("research/connectors")
  @ApiOperation({ summary: "List research connectors with capabilities and status" })
  listConnectors(@Req() req: AuthedRequest): ResearchConnectorInfo[] {
    return this.connectors.listConnectors(req.user?.id ?? "");
  }

  @Get("research/connectors/health")
  @ApiOperation({ summary: "Connector health check (configured vs not configured)" })
  connectorHealth(@Req() req: AuthedRequest): ResearchConnectorHealth {
    return this.connectors.health(req.user?.id ?? "");
  }

  @Post("research/connectors/:connectorId/search")
  @ApiOperation({ summary: "Search through an authorized connector (rate limited)" })
  connectorSearch(
    @Req() req: AuthedRequest,
    @Param("connectorId") connectorId: string,
    @Body(new ZodValidationPipe(researchConnectorSearchRequestSchema))
    body: ResearchConnectorSearchRequestInput,
  ): Promise<ConnectorSearchResponse> {
    return this.connectors.search(req.user?.id ?? "", connectorId, body.query, body.limit ?? 5);
  }

  @Post("research/connectors/:connectorId/fetch")
  @ApiOperation({ summary: "Fetch one page through an authorized connector (guarded)" })
  connectorFetch(
    @Req() req: AuthedRequest,
    @Param("connectorId") connectorId: string,
    @Body(new ZodValidationPipe(researchConnectorFetchRequestSchema))
    body: ResearchConnectorFetchRequestInput,
  ): Promise<ConnectorFetchResponse> {
    return this.connectors.fetch(req.user?.id ?? "", connectorId, body.url);
  }

  @Get("research/:id")
  @ApiOperation({ summary: "Get one research session with its latest plan and counts" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchSessionDetail> {
    return this.research.getSession(req.user?.id ?? "", id);
  }

  @Patch("research/:id")
  @ApiOperation({ summary: "Update a research session or its status (member+)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateResearchRequestSchema)) body: UpdateResearchRequestInput,
  ): Promise<ResearchSessionDetail> {
    return this.research.updateSession(req.user?.id ?? "", id, body);
  }

  @Post("research/:id/plan")
  @ApiOperation({ summary: "Generate the AI investigation plan for a session (member+)" })
  plan(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchPlanDto> {
    return this.research.planSession(req.user?.id ?? "", id);
  }

  @Patch("research/:id/plan")
  @ApiOperation({ summary: "Edit the investigation plan and store a new version (member+)" })
  editPlan(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(researchPlanEditRequestSchema)) body: ResearchPlanEditRequestInput,
  ): Promise<ResearchPlanDto> {
    return this.research.editPlanSession(req.user?.id ?? "", id, body);
  }

  @Post("research/:id/runs")
  @ApiOperation({ summary: "Queue a research run from an approved plan (member+)" })
  createRun(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchRunDto> {
    return this.research.createRun(req.user?.id ?? "", id);
  }

  @Get("research/:id/runs")
  @ApiOperation({ summary: "List research runs for a session" })
  listRuns(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchRunDto[]> {
    return this.research.listRuns(req.user?.id ?? "", id);
  }

  // 3.5.8: bounded stepwise runtime execution (no background queue; each
  // call executes a deterministic, durable sequence of checkpointed steps).
  @Post("research/:id/runs/:runId/step")
  @ApiOperation({ summary: "Execute the next runtime step of a run (member+)" })
  executeStep(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("runId") runId: string,
  ): Promise<{ run: ResearchRunDto; step: ResearchRunStep | null }> {
    return this.runtime.executeNextStep(req.user?.id ?? "", id, runId);
  }

  @Post("research/:id/runs/:runId/execute")
  @ApiOperation({ summary: "Run a research run to completion within its limits (member+)" })
  executeRun(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("runId") runId: string,
  ): Promise<ResearchRunDto> {
    return this.runtime.executeAll(req.user?.id ?? "", id, runId);
  }

  @Post("research/:id/runs/:runId/pause")
  @ApiOperation({ summary: "Pause a running research run (member+)" })
  pauseRun(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("runId") runId: string,
  ): Promise<ResearchRunDto> {
    return this.runtime.pauseRun(req.user?.id ?? "", id, runId);
  }

  @Post("research/:id/runs/:runId/resume")
  @ApiOperation({ summary: "Resume a paused research run (member+)" })
  resumeRun(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("runId") runId: string,
  ): Promise<ResearchRunDto> {
    return this.runtime.resumeRun(req.user?.id ?? "", id, runId);
  }

  @Post("research/:id/runs/:runId/cancel")
  @ApiOperation({ summary: "Cancel a research run, preserving evidence (member+)" })
  cancelRun(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("runId") runId: string,
  ): Promise<ResearchRunDto> {
    return this.runtime.cancelRun(req.user?.id ?? "", id, runId);
  }

  @Get("research/:id/runs/:runId/steps")
  @ApiOperation({ summary: "List the durable step timeline of a run" })
  listRunSteps(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("runId") runId: string,
  ): Promise<ResearchRunStep[]> {
    return this.runtime.listSteps(req.user?.id ?? "", id, runId);
  }

  // 3.5.9: lean market engine — validated synthesis persisted as a snapshot.
  @Post("research/:id/market-analysis")
  @ApiOperation({ summary: "Generate a market analysis from session claims (member+)" })
  generateMarketAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateMarketAnalysisRequestSchema))
    body: GenerateMarketAnalysisRequestInput,
  ): Promise<MarketAnalysisDto> {
    return this.engines.generateMarketAnalysis(req.user?.id ?? "", id, body.runId ?? null);
  }

  @Get("research/:id/market-analysis")
  @ApiOperation({ summary: "List market analysis snapshots for a session" })
  listMarketAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<MarketAnalysisDto[]> {
    return this.engines.listMarketAnalyses(req.user?.id ?? "", id);
  }

  @Get("research/:id/market-analysis/:analysisId")
  @ApiOperation({ summary: "Get one market analysis snapshot" })
  getMarketAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<MarketAnalysisDto> {
    return this.engines.getMarketAnalysis(req.user?.id ?? "", id, analysisId);
  }

  // 3.5.10: lean competitor engine — grounded profiles + snapshot diffs.
  // NOTE: compare is declared BEFORE :analysisId so "compare" is not
  // captured as an analysis id.
  @Post("research/:id/competitor-analysis")
  @ApiOperation({ summary: "Generate competitor profiles from session claims (member+)" })
  generateCompetitorAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateCompetitorAnalysisRequestSchema))
    body: GenerateCompetitorAnalysisRequestInput,
  ): Promise<CompetitorAnalysisDto> {
    return this.engines.generateCompetitorAnalysis(req.user?.id ?? "", id, body.runId ?? null);
  }

  @Get("research/:id/competitor-analysis")
  @ApiOperation({ summary: "List competitor analysis snapshots for a session" })
  listCompetitorAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CompetitorAnalysisDto[]> {
    return this.engines.listCompetitorAnalyses(req.user?.id ?? "", id);
  }

  @Get("research/:id/competitor-analysis/compare")
  @ApiOperation({ summary: "Diff two competitor snapshots (from/to query ids)" })
  compareCompetitorAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("from") from: string,
    @Query("to") to: string,
  ): Promise<CompetitorCompare> {
    return this.engines.compareCompetitorAnalyses(req.user?.id ?? "", id, from ?? "", to ?? "");
  }

  @Get("research/:id/competitor-analysis/:analysisId")
  @ApiOperation({ summary: "Get one competitor analysis snapshot" })
  getCompetitorAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<CompetitorAnalysisDto> {
    return this.engines.getCompetitorAnalysis(req.user?.id ?? "", id, analysisId);
  }

  // 3.5.11: lean customer engine — verbatim quotes, recomputed counts.
  @Post("research/:id/customer-analysis")
  @ApiOperation({ summary: "Generate customer themes from session claims (member+)" })
  generateCustomerAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateCustomerAnalysisRequestSchema))
    body: GenerateCustomerAnalysisRequestInput,
  ): Promise<CustomerAnalysisDto> {
    return this.engines.generateCustomerAnalysis(req.user?.id ?? "", id, body.runId ?? null);
  }

  @Get("research/:id/customer-analysis")
  @ApiOperation({ summary: "List customer analysis snapshots for a session" })
  listCustomerAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CustomerAnalysisDto[]> {
    return this.engines.listCustomerAnalyses(req.user?.id ?? "", id);
  }

  @Get("research/:id/customer-analysis/:analysisId")
  @ApiOperation({ summary: "Get one customer analysis snapshot" })
  getCustomerAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<CustomerAnalysisDto> {
    return this.engines.getCustomerAnalysis(req.user?.id ?? "", id, analysisId);
  }

  // 3.5.12: opportunity engine — gated synthesis, server-computed scores.
  @Post("research/:id/opportunity-analysis")
  @ApiOperation({ summary: "Generate ranked product opportunities (member+)" })
  generateOpportunityAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateOpportunityAnalysisRequestSchema))
    body: GenerateOpportunityAnalysisRequestInput,
  ): Promise<OpportunityAnalysisDto> {
    return this.engines.generateOpportunityAnalysis(
      req.user?.id ?? "",
      id,
      body.runId ?? null,
      body.framework,
      body.humanScores,
    );
  }

  @Get("research/:id/opportunity-analysis")
  @ApiOperation({ summary: "List opportunity analysis snapshots for a session" })
  listOpportunityAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<OpportunityAnalysisDto[]> {
    return this.engines.listOpportunityAnalyses(req.user?.id ?? "", id);
  }

  @Get("research/:id/opportunity-analysis/:analysisId")
  @ApiOperation({ summary: "Get one opportunity analysis snapshot" })
  getOpportunityAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<OpportunityAnalysisDto> {
    return this.engines.getOpportunityAnalysis(req.user?.id ?? "", id, analysisId);
  }

  // 3.5.13: technical feasibility — options x criteria, benchmark-gated claims.
  @Post("research/:id/technical-analysis")
  @ApiOperation({ summary: "Generate a technical feasibility comparison (member+)" })
  generateTechnicalAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateTechnicalAnalysisRequestSchema))
    body: GenerateTechnicalAnalysisRequestInput,
  ): Promise<TechnicalAnalysisDto> {
    return this.engines.generateTechnicalAnalysis(req.user?.id ?? "", id, body.runId ?? null);
  }

  @Get("research/:id/technical-analysis")
  @ApiOperation({ summary: "List technical analysis snapshots for a session" })
  listTechnicalAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<TechnicalAnalysisDto[]> {
    return this.engines.listTechnicalAnalyses(req.user?.id ?? "", id);
  }

  @Get("research/:id/technical-analysis/:analysisId")
  @ApiOperation({ summary: "Get one technical analysis snapshot" })
  getTechnicalAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<TechnicalAnalysisDto> {
    return this.engines.getTechnicalAnalysis(req.user?.id ?? "", id, analysisId);
  }

  // 3.5.14: deterministic verification — no gateway, evidence re-checked.
  @Post("research/:id/verification")
  @ApiOperation({ summary: "Run deterministic evidence verification (member+)" })
  runVerification(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateVerificationRequestSchema))
    body: GenerateVerificationRequestInput,
  ): Promise<VerificationAnalysisDto> {
    return this.engines.runVerification(req.user?.id ?? "", id, body.runId ?? null);
  }

  @Get("research/:id/verification")
  @ApiOperation({ summary: "List verification snapshots for a session" })
  listVerifications(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<VerificationAnalysisDto[]> {
    return this.engines.listVerifications(req.user?.id ?? "", id);
  }

  @Get("research/:id/verification/:analysisId")
  @ApiOperation({ summary: "Get one verification snapshot" })
  getVerification(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<VerificationAnalysisDto> {
    return this.engines.getVerification(req.user?.id ?? "", id, analysisId);
  }

  // 3.5.15: critic & challenge agent — detectors + validated gateway phrasing.
  @Post("research/:id/critic")
  @ApiOperation({ summary: "Generate critic challenges for a session (member+)" })
  generateCriticAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateCriticRequestSchema))
    body: GenerateCriticRequestInput,
  ): Promise<CriticAnalysisDto> {
    return this.engines.generateCriticAnalysis(req.user?.id ?? "", id, body.runId ?? null);
  }

  @Get("research/:id/critic")
  @ApiOperation({ summary: "List critic snapshots for a session" })
  listCriticAnalyses(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<CriticAnalysisDto[]> {
    return this.engines.listCriticAnalyses(req.user?.id ?? "", id);
  }

  @Get("research/:id/critic/:analysisId")
  @ApiOperation({ summary: "Get one critic snapshot" })
  getCriticAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("analysisId") analysisId: string,
  ): Promise<CriticAnalysisDto> {
    return this.engines.getCriticAnalysis(req.user?.id ?? "", id, analysisId);
  }

  @Get("research/:id/sources")
  @ApiOperation({ summary: "List captured sources for a session" })
  listSources(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchSource[]> {
    return this.research.listSources(req.user?.id ?? "", id);
  }

  @Post("research/:id/sources")
  @ApiOperation({ summary: "Add a captured source to a session (member+)" })
  addSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchSourceInputSchema)) body: CreateResearchSourceInput,
  ): Promise<ResearchSource> {
    return this.research.addSource(req.user?.id ?? "", id, body);
  }

  // 3.5.6: discover candidate URLs and capture a URL through the pipeline.
  @Post("research/:id/sources/discover")
  @ApiOperation({ summary: "Discover candidate sources through the web-search connector" })
  discoverSources(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(discoverResearchSourcesRequestSchema))
    body: DiscoverResearchSourcesRequestInput,
  ): Promise<DiscoveredResearchSource[]> {
    return this.acquisition.discover(req.user?.id ?? "", id, body.query, body.limit ?? 5);
  }

  @Post("research/:id/sources/acquire")
  @ApiOperation({ summary: "Capture, extract, hash, deduplicate, and index a URL source" })
  acquireSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(acquireResearchSourceRequestSchema))
    body: AcquireResearchSourceRequestInput,
  ): Promise<AcquireResult> {
    return this.acquisition.acquireUrl(req.user?.id ?? "", id, body);
  }

  @Get("research/:id/sources/compare")
  @ApiOperation({ summary: "Compare 2-5 captured sources and their claims" })
  compareSources(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("ids") ids?: string,
  ): Promise<ResearchSourceComparison> {
    const list = (ids ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    return this.evidence.compareSources(req.user?.id ?? "", id, list);
  }

  // 3.5.7: evidence repository routes.
  @Get("research/:id/claims")
  @ApiOperation({ summary: "List claims extracted or written for this session" })
  listClaims(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchClaim[]> {
    return this.evidence.listClaims(req.user?.id ?? "", id);
  }

  @Post("research/:id/claims")
  @ApiOperation({ summary: "Add a claim linked to a captured source (member+)" })
  addClaim(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchClaimInputSchema)) body: CreateResearchClaimInput,
  ): Promise<ResearchClaim> {
    return this.evidence.addClaim(req.user?.id ?? "", id, body);
  }

  @Post("research/:id/sources/:sourceId/extract-claims")
  @ApiOperation({ summary: "Extract grounded claims from a captured source (member+)" })
  extractClaims(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("sourceId") sourceId: string,
  ): Promise<ExtractResearchClaimsResult> {
    return this.evidence.extractClaims(req.user?.id ?? "", id, sourceId);
  }

  @Patch("research/:id/claims/:claimId")
  @ApiOperation({ summary: "Edit a claim (text, quote, status) with history (member+)" })
  updateClaim(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("claimId") claimId: string,
    @Body(new ZodValidationPipe(updateResearchClaimInputSchema)) body: UpdateResearchClaimInput,
  ): Promise<ResearchClaim> {
    return this.evidence.updateClaim(req.user?.id ?? "", id, claimId, body);
  }

  @Post("research/:id/claims/:claimId/review")
  @ApiOperation({ summary: "Review a claim with a note and optional status (member+)" })
  reviewClaim(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("claimId") claimId: string,
    @Body(new ZodValidationPipe(reviewResearchClaimInputSchema)) body: ReviewResearchClaimInput,
  ): Promise<ResearchClaim> {
    return this.evidence.reviewClaim(req.user?.id ?? "", id, claimId, body);
  }

  @Get("research/:id/claims/:claimId/history")
  @ApiOperation({ summary: "List the evidence review history for a claim" })
  claimHistory(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("claimId") claimId: string,
  ): Promise<ResearchClaimHistoryEntry[]> {
    return this.evidence.claimHistory(req.user?.id ?? "", id, claimId);
  }

  @Get("research/:id/evidence")
  @ApiOperation({
    summary: "Evidence repository: sources, claims, findings, duplicates, conflicts",
  })
  evidenceRepository(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ResearchEvidenceRepository> {
    return this.evidence.repository(req.user?.id ?? "", id);
  }

  @Get("research/:id/findings")
  @ApiOperation({ summary: "List findings with their evidence source ids" })
  listFindings(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ResearchFinding[]> {
    return this.research.listFindings(req.user?.id ?? "", id);
  }

  @Post("research/:id/findings")
  @ApiOperation({ summary: "Add a finding with evidence source ids (member+)" })
  addFinding(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createResearchFindingInputSchema)) body: CreateResearchFindingInput,
  ): Promise<ResearchFinding> {
    return this.research.addFinding(req.user?.id ?? "", id, body);
  }

  @Post("research/:id/findings/:findingId/save-to-brain")
  @ApiOperation({ summary: "Save a finding to Product Brain as a DRAFT insight (member+)" })
  saveFinding(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("findingId") findingId: string,
  ): Promise<ResearchFinding> {
    return this.research.saveFindingToBrain(req.user?.id ?? "", id, findingId);
  }
}
