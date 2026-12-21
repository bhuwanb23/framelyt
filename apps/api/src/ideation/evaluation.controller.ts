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
  compareInputSchema,
  overrideScoreInputSchema,
  type CompareInput,
  type Evaluation,
  type OverrideScoreInput,
  type PriorityRanking,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { EvaluationService } from "./evaluation.service.js";

/**
 * Stage 3.7.9–3.7.11 routes: Challenge Mode, comparison (+human override),
 * and evidence-aware prioritization. Findings/scores are candidates with
 * provenance, never verdicts. Auth (401) + project access (outsider 404,
 * viewer 403 on writes) everywhere.
 */
@ApiTags("ideation-evaluations")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class EvaluationController {
  constructor(@Inject(EvaluationService) private readonly evaluations: EvaluationService) {}

  @Post("concepts/:id/challenge")
  @ApiOperation({ summary: "Run Challenge Mode on a concept (member+, persisted)" })
  challenge(@Req() req: AuthedRequest, @Param("id") conceptId: string): Promise<Evaluation> {
    return this.evaluations.runChallenge(req.user?.id ?? "", conceptId);
  }

  @Post("ideas/:id/compare")
  @ApiOperation({ summary: "Score concepts against shared criteria (member+, persisted)" })
  compare(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(compareInputSchema)) body: CompareInput,
  ): Promise<Evaluation[]> {
    return this.evaluations.runComparison(req.user?.id ?? "", ideaId, body);
  }

  @Get("ideas/:id/priorities")
  @ApiOperation({ summary: "Evidence-aware priority ranking (deterministic)" })
  priorities(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<PriorityRanking[]> {
    return this.evaluations.priorities(req.user?.id ?? "", ideaId);
  }

  @Get("concepts/:id/evaluations")
  @ApiOperation({ summary: "List evaluations for a concept (optional ?kind=)" })
  list(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Query("kind") kind?: string,
  ): Promise<Evaluation[]> {
    return this.evaluations.listEvaluations(req.user?.id ?? "", conceptId, kind);
  }

  @Patch("evaluations/:id/scores")
  @ApiOperation({ summary: "Override one AI score with a human score (member+)" })
  override(
    @Req() req: AuthedRequest,
    @Param("id") evaluationId: string,
    @Body(new ZodValidationPipe(overrideScoreInputSchema)) body: OverrideScoreInput,
  ): Promise<Evaluation> {
    return this.evaluations.overrideScore(req.user?.id ?? "", evaluationId, body);
  }
}
