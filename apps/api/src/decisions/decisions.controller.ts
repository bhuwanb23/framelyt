import {
  Body,
  Controller,
  Delete,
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
  compareAlternativesInputSchema,
  challengeInputSchema,
  analyzeImpactInputSchema,
  confirmDetectionInputSchema,
  applyChangeInputSchema,
  approveChangeInputSchema,
  generateOperationsInputSchema,
  restoreDecisionInputSchema,
  simulateChangeInputSchema,
  dismissDetectionInputSchema,
  changeRequestListQuerySchema,
  changeRequestTransitionInputSchema,
  createChangeRequestInputSchema,
  updateChangeRequestInputSchema,
  type CreateDecisionLinkInput,
  type CreateDecisionReviewInput,
  type DecideDecisionReviewInput,
  type DecisionLifecycleTransitionInput,
  type DecisionReviewDto,
  type DecisionLinksView,
  type MissingLinks,
  type RelatedDecision,
  type SupersessionChain,
  confirmDecisionCaptureInputSchema,
  createDecisionCommentInputSchema,
  createDecisionEvidenceInputSchema,
  createDecisionLinkInputSchema,
  createDecisionReviewInputSchema,
  decideDecisionReviewInputSchema,
  decisionLifecycleTransitionInputSchema,
  createDecisionRecordInputSchema,
  decisionListQuerySchema,
  explainDecisionInputSchema,
  extractDecisionsInputSchema,
  updateDecisionCommentInputSchema,
  updateDecisionEvidenceInputSchema,
  updateDecisionRecordInputSchema,
  type CompareAlternativesInput,
  type CompareAlternativesOutput,
  type CreateDecisionEvidenceInput,
  type ChangeDetectionDto,
  type ConfirmDetectionInput,
  type DecisionEvidenceDto,
  type AnalyzeImpactInput,
  type ChangeSimulationDto,
  type DismissDetectionInput,
  type SimulateChangeInput,
  type ApplyChangeInput,
  type ApproveChangeInput,
  type ChangeApplicationDto,
  type CreateDecisionCommentInput,
  type UpdateDecisionCommentInput,
  type DecisionComment,
  type DecisionReconstruction,
  type DecisionTimelineEntry,
  type DriftFinding,
  type GenerateOperationsInput,
  type RestoreDecisionInput,
  type TimeTravelDiff,
  type ImpactAnalysisReport,
  type ProposalResult,
  type DecisionProvenance,
  type ChallengeDecisionInput,
  type ChangeRequestDto,
  type ChangeRequestListQuery,
  type ChangeRequestTransitionInput,
  type CreateChangeRequestInput,
  type UpdateChangeRequestInput,
  type ChallengeDecisionResult,
  type ConfirmDecisionCaptureInput,
  type ConfirmDecisionCaptureResult,
  type CreateDecisionRecordInput,
  type DecisionDto,
  type DecisionListQuery,
  type DecisionRevisionDto,
  type ExplainDecisionInput,
  type ExplainDecisionResult,
  type ExtractDecisionsInput,
  type ExtractDecisionsOutput,
  type UpdateDecisionEvidenceInput,
  type UpdateDecisionRecordInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DecisionsAnalysisService } from "./decisions-analysis.service.js";
import { DecisionsCaptureService } from "./decisions-capture.service.js";
import { DecisionsChallengeService } from "./decisions-challenge.service.js";
import { ChangeRequestsService } from "./decisions-changes.service.js";
import { DecisionsLifecycleService } from "./decisions-lifecycle.service.js";
import { DecisionsLinksService } from "./decisions-links.service.js";
import { DecisionsDetectionService } from "./decisions-detection.service.js";
import { DecisionsImpactService } from "./decisions-impact.service.js";
import { DecisionsSimulationService } from "./decisions-simulation.service.js";
import { DecisionsProposalService } from "./decisions-proposal.service.js";
import { DecisionsApplicationService } from "./decisions-application.service.js";
import { DecisionsTimeTravelService } from "./decisions-timetravel.service.js";
import { DecisionsDriftService } from "./decisions-drift.service.js";
import { DecisionsCommentsService } from "./decisions-comments.service.js";
import { DecisionsEvidenceService } from "./decisions-evidence.service.js";
import { DecisionsTradeoffService } from "./decisions-tradeoff.service.js";
import { DecisionsService } from "./decisions.service.js";

/** Stage 3.11.2: decision records (hybrid ProductEntity domain). */
@ApiTags("decisions")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DecisionsController {
  constructor(
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
    @Inject(DecisionsCaptureService) private readonly capture: DecisionsCaptureService,
    @Inject(DecisionsAnalysisService) private readonly analysis: DecisionsAnalysisService,
    @Inject(DecisionsTradeoffService) private readonly tradeoff: DecisionsTradeoffService,
    @Inject(DecisionsEvidenceService) private readonly evidence: DecisionsEvidenceService,
    @Inject(DecisionsChallengeService) private readonly challenge: DecisionsChallengeService,
    @Inject(DecisionsLinksService) private readonly links: DecisionsLinksService,
    @Inject(DecisionsLifecycleService) private readonly lifecycle: DecisionsLifecycleService,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(DecisionsDetectionService) private readonly detections: DecisionsDetectionService,
    @Inject(DecisionsImpactService) private readonly impact: DecisionsImpactService,
    @Inject(DecisionsSimulationService) private readonly simulations: DecisionsSimulationService,
    @Inject(DecisionsProposalService) private readonly proposals: DecisionsProposalService,
    @Inject(DecisionsApplicationService) private readonly applications: DecisionsApplicationService,
    @Inject(DecisionsTimeTravelService) private readonly timeTravel: DecisionsTimeTravelService,
    @Inject(DecisionsDriftService) private readonly drift: DecisionsDriftService,
    @Inject(DecisionsCommentsService) private readonly comments: DecisionsCommentsService,
  ) {}

  @Post("projects/:id/decisions")
  @ApiOperation({ summary: "Create a decision draft (DEC key sequenced per project)" })
  createDecision(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createDecisionRecordInputSchema)) body: CreateDecisionRecordInput,
  ): Promise<DecisionDto> {
    return this.decisions.createDecision(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/decisions")
  @ApiOperation({ summary: "List decisions (search/status/category/owner filters)" })
  listDecisions(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query(new ZodValidationPipe(decisionListQuerySchema)) query: DecisionListQuery,
  ): Promise<DecisionDto[]> {
    return this.decisions.listDecisions(req.user?.id ?? "", projectId, query);
  }

  @Get("decisions/:id")
  @ApiOperation({ summary: "Get one decision" })
  getDecision(@Req() req: AuthedRequest, @Param("id") decisionId: string): Promise<DecisionDto> {
    return this.decisions.getDecision(req.user?.id ?? "", decisionId);
  }

  @Patch("decisions/:id")
  @ApiOperation({ summary: "Update a decision (optimistic version check, revision written)" })
  updateDecision(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(updateDecisionRecordInputSchema)) body: UpdateDecisionRecordInput,
  ): Promise<DecisionDto> {
    return this.decisions.updateDecision(req.user?.id ?? "", decisionId, body);
  }

  @Post("projects/:id/decisions/extract")
  @ApiOperation({
    summary: "Extract candidate decisions from source text (read-gated, writes nothing)",
  })
  extractDecisions(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(extractDecisionsInputSchema)) body: ExtractDecisionsInput,
  ): Promise<ExtractDecisionsOutput> {
    return this.capture.extract(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/decisions/capture/confirm")
  @ApiOperation({
    summary: "Confirm extracted candidates into drafts (recommendations/assumptions skipped)",
  })
  confirmCapture(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(confirmDecisionCaptureInputSchema))
    body: ConfirmDecisionCaptureInput,
  ): Promise<ConfirmDecisionCaptureResult> {
    return this.capture.confirm(req.user?.id ?? "", projectId, body);
  }

  @Post("decisions/:id/explain")
  @ApiOperation({
    summary: "Explain a recorded decision from its rationale/evidence/history (read-gated)",
  })
  explainDecision(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(explainDecisionInputSchema)) body: ExplainDecisionInput,
  ): Promise<ExplainDecisionResult> {
    return this.analysis.explain(req.user?.id ?? "", decisionId, body);
  }

  @Post("decisions/:id/compare")
  @ApiOperation({
    summary: "Deterministic weighted trade-off comparison of recorded alternatives (read-gated)",
  })
  compareAlternatives(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(compareAlternativesInputSchema)) body: CompareAlternativesInput,
  ): Promise<CompareAlternativesOutput> {
    return this.tradeoff.compare(req.user?.id ?? "", decisionId, body);
  }

  @Post("decisions/:id/evidence")
  @ApiOperation({ summary: "Add evidence to a decision (member+)" })
  createEvidence(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(createDecisionEvidenceInputSchema))
    body: CreateDecisionEvidenceInput,
  ): Promise<DecisionEvidenceDto> {
    return this.evidence.createEvidence(req.user?.id ?? "", decisionId, body);
  }

  @Get("decisions/:id/evidence")
  @ApiOperation({ summary: "List decision evidence (member)" })
  listEvidence(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionEvidenceDto[]> {
    return this.evidence.listEvidence(req.user?.id ?? "", decisionId);
  }

  @Patch("decisions/:id/evidence/:evidenceId")
  @ApiOperation({ summary: "Update decision evidence (member+)" })
  updateEvidence(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Param("evidenceId") evidenceId: string,
    @Body(new ZodValidationPipe(updateDecisionEvidenceInputSchema))
    body: UpdateDecisionEvidenceInput,
  ): Promise<DecisionEvidenceDto> {
    return this.evidence.updateEvidence(req.user?.id ?? "", decisionId, evidenceId, body);
  }

  @Delete("decisions/:id/evidence/:evidenceId")
  @ApiOperation({ summary: "Remove decision evidence (member+)" })
  removeEvidence(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Param("evidenceId") evidenceId: string,
  ): Promise<{ deleted: true }> {
    return this.evidence.removeEvidence(req.user?.id ?? "", decisionId, evidenceId);
  }

  @Get("decisions/:id/provenance")
  @ApiOperation({
    summary: "Provenance trace: decision, rationale completeness, evidence, history, links",
  })
  getProvenance(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionProvenance> {
    return this.evidence.provenance(req.user?.id ?? "", decisionId);
  }

  @Post("decisions/:id/challenge")
  @ApiOperation({ summary: "AI critique of a recorded decision in a chosen mode (read-gated)" })
  challengeDecision(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(challengeInputSchema)) body: ChallengeDecisionInput,
  ): Promise<ChallengeDecisionResult> {
    return this.challenge.challenge(req.user?.id ?? "", decisionId, body);
  }

  @Post("decisions/:id/links")
  @ApiOperation({ summary: "Create a decision link via the Relationship engine (member+)" })
  createLink(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(createDecisionLinkInputSchema)) body: CreateDecisionLinkInput,
  ) {
    return this.links.createLink(req.user?.id ?? "", decisionId, body);
  }

  @Get("decisions/:id/links")
  @ApiOperation({ summary: "Decision incoming/outgoing links (member)" })
  listLinks(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionLinksView> {
    return this.links.listLinks(req.user?.id ?? "", decisionId);
  }

  @Get("decisions/:id/supersession-chain")
  @ApiOperation({ summary: "Transitive supersession ancestors/successors (member)" })
  supersessionChain(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<SupersessionChain> {
    return this.links.supersessionChain(req.user?.id ?? "", decisionId);
  }

  @Get("decisions/:id/related")
  @ApiOperation({ summary: "Related-decision discovery via shared neighbors (member)" })
  relatedDecisions(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<RelatedDecision[]> {
    return this.links.related(req.user?.id ?? "", decisionId);
  }

  @Get("projects/:id/decisions/missing-links")
  @ApiOperation({ summary: "Approved decisions with zero links / no selected alternative" })
  missingLinks(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<MissingLinks> {
    return this.links.missingLinks(req.user?.id ?? "", projectId);
  }

  @Post("decisions/:id/lifecycle")
  @ApiOperation({ summary: "Guarded lifecycle transition (member+, version-checked)" })
  transitionLifecycle(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(decisionLifecycleTransitionInputSchema))
    body: DecisionLifecycleTransitionInput,
  ): Promise<DecisionDto> {
    return this.lifecycle.transition(req.user?.id ?? "", decisionId, body);
  }

  @Post("decisions/:id/reviews")
  @ApiOperation({ summary: "Assign a reviewer (creates PENDING review, sets reviewerId)" })
  createReview(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(createDecisionReviewInputSchema)) body: CreateDecisionReviewInput,
  ): Promise<DecisionReviewDto> {
    return this.lifecycle.createReview(req.user?.id ?? "", decisionId, body);
  }

  @Get("decisions/:id/reviews")
  @ApiOperation({ summary: "List decision reviews (member)" })
  listReviews(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionReviewDto[]> {
    return this.lifecycle.listReviews(req.user?.id ?? "", decisionId);
  }

  @Post("decisions/:id/reviews/:reviewId/decide")
  @ApiOperation({ summary: "Reviewer decision: APPROVED / CHANGES_REQUESTED / REJECTED" })
  decideReview(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Param("reviewId") reviewId: string,
    @Body(new ZodValidationPipe(decideDecisionReviewInputSchema)) body: DecideDecisionReviewInput,
  ): Promise<DecisionReviewDto> {
    return this.lifecycle.decideReview(req.user?.id ?? "", decisionId, reviewId, body);
  }

  @Post("projects/:id/change-requests")
  @ApiOperation({ summary: "Create a change request draft (member+)" })
  createChangeRequest(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createChangeRequestInputSchema)) body: CreateChangeRequestInput,
  ): Promise<ChangeRequestDto> {
    return this.changes.createChangeRequest(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/change-requests")
  @ApiOperation({ summary: "List change requests for a project (member)" })
  listChangeRequests(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query(new ZodValidationPipe(changeRequestListQuerySchema)) query: ChangeRequestListQuery,
  ): Promise<ChangeRequestDto[]> {
    return this.changes.listChangeRequests(req.user?.id ?? "", projectId, query);
  }

  @Get("change-requests/:id")
  @ApiOperation({ summary: "Get one change request (member)" })
  getChangeRequest(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChangeRequestDto> {
    return this.changes.getChangeRequest(req.user?.id ?? "", id);
  }

  @Patch("change-requests/:id")
  @ApiOperation({ summary: "Revise a change request in a working state (version-checked)" })
  updateChangeRequest(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateChangeRequestInputSchema)) body: UpdateChangeRequestInput,
  ): Promise<ChangeRequestDto> {
    return this.changes.updateChangeRequest(req.user?.id ?? "", id, body);
  }

  @Post("change-requests/:id/transition")
  @ApiOperation({ summary: "Guarded change-request lifecycle transition (tracking only)" })
  transitionChangeRequest(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(changeRequestTransitionInputSchema))
    body: ChangeRequestTransitionInput,
  ): Promise<ChangeRequestDto> {
    return this.changes.transitionChangeRequest(req.user?.id ?? "", id, body);
  }

  @Get("decisions/:id/history")
  @ApiOperation({ summary: "Decision revision history (historical reconstruction)" })
  getHistory(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionRevisionDto[]> {
    return this.decisions.getDecisionHistory(req.user?.id ?? "", decisionId);
  }

  @Post("projects/:id/change-detections/scan")
  @ApiOperation({
    summary: "Scan recorded decision revisions; persist non-cosmetic detections (idempotent)",
  })
  scanDetections(@Req() req: AuthedRequest, @Param("id") projectId: string) {
    return this.detections.scan(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/change-detections")
  @ApiOperation({ summary: "List change detections (review queue; optional status filter)" })
  listDetections(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query("status") status?: string,
  ): Promise<ChangeDetectionDto[]> {
    return this.detections.list(req.user?.id ?? "", projectId, status);
  }

  @Get("change-detections/:id")
  @ApiOperation({ summary: "Get one change detection" })
  getDetection(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChangeDetectionDto> {
    return this.detections.get(req.user?.id ?? "", id);
  }

  @Post("change-detections/:id/confirm")
  @ApiOperation({
    summary: "Confirm a detection (optional reviewer materiality/category override)",
  })
  confirmDetection(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(confirmDetectionInputSchema)) body: ConfirmDetectionInput,
  ): Promise<ChangeDetectionDto> {
    return this.detections.confirm(req.user?.id ?? "", id, body);
  }

  @Post("change-detections/:id/dismiss")
  @ApiOperation({ summary: "Dismiss a detection with a recorded reason" })
  dismissDetection(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(dismissDetectionInputSchema)) body: DismissDetectionInput,
  ): Promise<ChangeDetectionDto> {
    return this.detections.dismiss(req.user?.id ?? "", id, body);
  }

  @Post("change-requests/:id/analyze")
  @ApiOperation({
    summary:
      "Cross-studio impact analysis (traversal + AI POTENTIAL pass; persists frozen assessment)",
  })
  analyzeChangeImpact(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(analyzeImpactInputSchema)) body: AnalyzeImpactInput,
  ): Promise<ImpactAnalysisReport> {
    return this.impact.analyze(req.user?.id ?? "", id, body);
  }

  @Get("change-requests/:id/impact-report")
  @ApiOperation({ summary: "Last persisted impact report for a change request" })
  getChangeImpactReport(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ImpactAnalysisReport> {
    return this.impact.getReport(req.user?.id ?? "", id);
  }

  @Get("projects/:id/time-travel")
  @ApiOperation({ summary: "Decision timeline: recorded revision index per decision" })
  getTimeTravelTimeline(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<DecisionTimelineEntry[]> {
    return this.timeTravel.timeline(req.user?.id ?? "", projectId);
  }

  @Get("decisions/:id/time-travel")
  @ApiOperation({ summary: "Reconstruct a decision at a recorded version (gaps explicit)" })
  getTimeTravelReconstruction(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Query("version") version?: string,
  ): Promise<DecisionReconstruction> {
    const parsed = version !== undefined ? Number.parseInt(version, 10) : null;
    return this.timeTravel.reconstruct(
      req.user?.id ?? "",
      decisionId,
      parsed !== null && Number.isFinite(parsed) ? parsed : null,
    );
  }

  @Get("decisions/:id/time-travel/diff")
  @ApiOperation({ summary: "Before/after diff between two recorded versions (Wave A engine)" })
  getTimeTravelDiff(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ): Promise<TimeTravelDiff> {
    const parse = (v?: string) => {
      if (v === undefined) return null;
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    };
    return this.timeTravel.diff(req.user?.id ?? "", decisionId, parse(from), parse(to));
  }

  @Post("projects/:id/time-travel/restore")
  @ApiOperation({ summary: "Draft a restore proposal (change request) from a recorded version" })
  restoreTimeTravel(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(restoreDecisionInputSchema)) body: RestoreDecisionInput,
  ): Promise<ChangeRequestDto> {
    return this.timeTravel.restore(req.user?.id ?? "", projectId, body);
  }

  @Post("decisions/:id/comments")
  @ApiOperation({ summary: "Comment on a decision (@mentions notify members)" })
  createDecisionComment(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Body(new ZodValidationPipe(createDecisionCommentInputSchema)) body: CreateDecisionCommentInput,
  ): Promise<DecisionComment> {
    return this.comments.createComment(req.user?.id ?? "", decisionId, body);
  }

  @Get("decisions/:id/comments")
  @ApiOperation({ summary: "List decision comments" })
  listDecisionComments(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionComment[]> {
    return this.comments.listComments(req.user?.id ?? "", decisionId);
  }

  @Patch("decisions/:id/comments/:commentId")
  @ApiOperation({ summary: "Edit own decision comment" })
  updateDecisionComment(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Param("commentId") commentId: string,
    @Body(new ZodValidationPipe(updateDecisionCommentInputSchema)) body: UpdateDecisionCommentInput,
  ): Promise<DecisionComment> {
    return this.comments.updateComment(req.user?.id ?? "", decisionId, commentId, body);
  }

  @Delete("decisions/:id/comments/:commentId")
  @ApiOperation({ summary: "Delete own decision comment" })
  deleteDecisionComment(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
    @Param("commentId") commentId: string,
  ): Promise<{ deleted: true }> {
    return this.comments.deleteComment(req.user?.id ?? "", decisionId, commentId);
  }

  @Post("projects/:id/drift/scan")
  @ApiOperation({ summary: "Run deterministic drift detectors and persist new findings" })
  scanDrift(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<{ created: number; findings: DriftFinding[] }> {
    return this.drift.scan(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/drift-findings")
  @ApiOperation({ summary: "List drift findings for a project" })
  listDriftFindings(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query("status") status?: string,
  ): Promise<DriftFinding[]> {
    return this.drift.list(req.user?.id ?? "", projectId, status);
  }

  @Get("drift-findings/:id")
  @ApiOperation({ summary: "Read one drift finding" })
  getDriftFinding(
    @Req() req: AuthedRequest,
    @Param("id") findingId: string,
  ): Promise<DriftFinding> {
    return this.drift.get(req.user?.id ?? "", findingId);
  }

  @Post("drift-findings/:id/acknowledge")
  @ApiOperation({ summary: "Acknowledge a drift finding (member+)" })
  acknowledgeDriftFinding(
    @Req() req: AuthedRequest,
    @Param("id") findingId: string,
  ): Promise<DriftFinding> {
    return this.drift.acknowledge(req.user?.id ?? "", findingId);
  }

  @Post("drift-findings/:id/resolve")
  @ApiOperation({ summary: "Resolve a drift finding (member+); never rewrites artifacts" })
  resolveDriftFinding(
    @Req() req: AuthedRequest,
    @Param("id") findingId: string,
  ): Promise<DriftFinding> {
    return this.drift.resolve(req.user?.id ?? "", findingId);
  }

  @Post("change-requests/:id/approve")
  @ApiOperation({ summary: "Approve a change request (reviewer-only + separation of duties)" })
  approveChangeRequest(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(approveChangeInputSchema)) body: ApproveChangeInput,
  ): Promise<ChangeRequestDto> {
    return this.applications.approve(req.user?.id ?? "", id, body);
  }

  @Post("change-requests/:id/apply")
  @ApiOperation({ summary: "Apply an approved change request (durable, idempotent, ordered)" })
  applyChangeRequest(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(applyChangeInputSchema)) body: ApplyChangeInput,
  ): Promise<ChangeApplicationDto> {
    return this.applications.apply(req.user?.id ?? "", id, body);
  }

  @Post("change-applications/:id/retry")
  @ApiOperation({ summary: "Resume a partially-applied application from its checkpoints" })
  retryChangeApplication(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(applyChangeInputSchema)) body: ApplyChangeInput,
  ): Promise<ChangeApplicationDto> {
    return this.applications.retry(req.user?.id ?? "", id, body);
  }

  @Get("change-requests/:id/applications")
  @ApiOperation({ summary: "List applications for a change request" })
  listChangeApplications(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ChangeApplicationDto[]> {
    return this.applications.list(req.user?.id ?? "", id);
  }

  @Get("change-applications/:id")
  @ApiOperation({ summary: "Get one application with per-operation results" })
  getChangeApplication(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ChangeApplicationDto> {
    return this.applications.get(req.user?.id ?? "", id);
  }

  @Post("change-requests/:id/generate-operations")
  @ApiOperation({
    summary: "AI-drafted operations for a draft change request (server-validated, never applied)",
  })
  generateChangeOperations(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(generateOperationsInputSchema)) body: GenerateOperationsInput,
  ): Promise<ProposalResult> {
    return this.proposals.generate(req.user?.id ?? "", id, body);
  }

  @Post("change-requests/:id/simulate")
  @ApiOperation({
    summary:
      "Simulate a change scenario on an isolated roadmap clone (never mutates canonical state)",
  })
  simulateChange(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(simulateChangeInputSchema)) body: SimulateChangeInput,
  ): Promise<ChangeSimulationDto> {
    return this.simulations.simulate(req.user?.id ?? "", id, body);
  }

  @Get("change-requests/:id/simulations")
  @ApiOperation({ summary: "List simulations run for a change request" })
  listChangeSimulations(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ChangeSimulationDto[]> {
    return this.simulations.list(req.user?.id ?? "", id);
  }

  @Get("change-simulations/:id")
  @ApiOperation({ summary: "Get one change simulation" })
  getChangeSimulation(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ChangeSimulationDto> {
    return this.simulations.get(req.user?.id ?? "", id);
  }

  @Post("change-detections/:id/ai-classify")
  @ApiOperation({ summary: "AI semantic classification (stored suggestion; verdict unchanged)" })
  classifyDetectionAi(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<ChangeDetectionDto> {
    return this.detections.classifyAi(req.user?.id ?? "", id);
  }
}
