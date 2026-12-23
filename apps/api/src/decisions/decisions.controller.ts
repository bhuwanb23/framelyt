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
  confirmDecisionCaptureInputSchema,
  createDecisionRecordInputSchema,
  decisionListQuerySchema,
  extractDecisionsInputSchema,
  updateDecisionRecordInputSchema,
  type ConfirmDecisionCaptureInput,
  type ConfirmDecisionCaptureResult,
  type CreateDecisionRecordInput,
  type DecisionDto,
  type DecisionListQuery,
  type DecisionRevisionDto,
  type ExtractDecisionsInput,
  type ExtractDecisionsOutput,
  type UpdateDecisionRecordInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DecisionsCaptureService } from "./decisions-capture.service.js";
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

  @Get("decisions/:id/history")
  @ApiOperation({ summary: "Decision revision history (historical reconstruction)" })
  getHistory(
    @Req() req: AuthedRequest,
    @Param("id") decisionId: string,
  ): Promise<DecisionRevisionDto[]> {
    return this.decisions.getDecisionHistory(req.user?.id ?? "", decisionId);
  }
}
