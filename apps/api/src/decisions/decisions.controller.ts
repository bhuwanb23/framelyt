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
  confirmDecisionCaptureInputSchema,
  createDecisionEvidenceInputSchema,
  createDecisionRecordInputSchema,
  decisionListQuerySchema,
  explainDecisionInputSchema,
  extractDecisionsInputSchema,
  updateDecisionEvidenceInputSchema,
  updateDecisionRecordInputSchema,
  type CompareAlternativesInput,
  type CompareAlternativesOutput,
  type CreateDecisionEvidenceInput,
  type DecisionEvidenceDto,
  type DecisionProvenance,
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

  @Get("decisions/:id/history")
  @ApiOperation({ summary: "Decision revision history (historical reconstruction)" })
  getHistory(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionRevisionDto[]> {
    return this.decisions.getDecisionHistory(req.user?.id ?? "", decisionId);
  }
}
