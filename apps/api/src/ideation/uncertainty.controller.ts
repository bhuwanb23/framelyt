import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { prisma } from "@onesource/database";
import {
  bulkCreateAssumptionsInputSchema,
  bulkCreateExperimentsInputSchema,
  createAssumptionInputSchema,
  createExperimentInputSchema,
  createHypothesisInputSchema,
  updateAssumptionInputSchema,
  updateExperimentInputSchema,
  updateHypothesisInputSchema,
  validationPreviewInputSchema,
  type AssumptionsOutput,
  type Assumption,
  type BulkCreateAssumptionsInput,
  type BulkCreateExperimentsInput,
  type CreateAssumptionInput,
  type CreateExperimentInput,
  type CreateHypothesisInput,
  type Experiment,
  type Hypothesis,
  type UpdateAssumptionInput,
  type UpdateExperimentInput,
  type UpdateHypothesisInput,
  type ValidationPlanOutput,
  type ValidationPreviewInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { toConceptDto } from "./ideation.mappers.js";
import { IdeationAiService } from "./ideation-ai.service.js";
import { UncertaintyService } from "./uncertainty.service.js";

/**
 * Stage 3.7.12–3.7.13 routes: assumptions, hypotheses, experiments, and the
 * two propose-only AI previews. Auth (401) + project access (outsider 404,
 * viewer 403 on writes) everywhere.
 */
@ApiTags("ideation-uncertainty")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class UncertaintyController {
  constructor(
    @Inject(UncertaintyService) private readonly uncertainty: UncertaintyService,
    @Inject(IdeationAiService) private readonly ai: IdeationAiService,
  ) {}

  // ── Assumptions ──

  @Post("concepts/:id/assumptions")
  @ApiOperation({ summary: "Create an assumption on a concept (member+)" })
  createForConcept(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(createAssumptionInputSchema)) body: CreateAssumptionInput,
  ): Promise<Assumption> {
    return this.uncertainty.createAssumption(req.user?.id ?? "", { ...body, conceptId });
  }

  @Post("ideas/:id/assumptions")
  @ApiOperation({ summary: "Create an assumption on an idea (member+)" })
  createForIdea(
    @Req() req: AuthedRequest,
    @Param("id") ideaId: string,
    @Body(new ZodValidationPipe(createAssumptionInputSchema)) body: CreateAssumptionInput,
  ): Promise<Assumption> {
    return this.uncertainty.createAssumption(req.user?.id ?? "", { ...body, ideaId });
  }

  @Post("concepts/:id/assumptions/bulk")
  @ApiOperation({ summary: "Apply extracted assumptions (member+)" })
  bulkAssumptions(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(bulkCreateAssumptionsInputSchema)) body: BulkCreateAssumptionsInput,
  ): Promise<Assumption[]> {
    return this.uncertainty.bulkCreateAssumptions(req.user?.id ?? "", conceptId, body);
  }

  @Get("concepts/:id/assumptions")
  @ApiOperation({ summary: "List assumptions for a concept" })
  listForConcept(@Req() req: AuthedRequest, @Param("id") conceptId: string): Promise<Assumption[]> {
    return this.uncertainty.listAssumptionsForConcept(req.user?.id ?? "", conceptId);
  }

  @Get("ideas/:id/assumptions")
  @ApiOperation({ summary: "List assumptions for an idea" })
  listForIdea(@Req() req: AuthedRequest, @Param("id") ideaId: string): Promise<Assumption[]> {
    return this.uncertainty.listAssumptionsForIdea(req.user?.id ?? "", ideaId);
  }

  @Patch("assumptions/:id")
  @ApiOperation({ summary: "Update an assumption (member+, version-checked)" })
  updateAssumption(
    @Req() req: AuthedRequest,
    @Param("id") assumptionId: string,
    @Body(new ZodValidationPipe(updateAssumptionInputSchema)) body: UpdateAssumptionInput,
  ): Promise<Assumption> {
    return this.uncertainty.updateAssumption(req.user?.id ?? "", assumptionId, body);
  }

  @Post("concepts/:id/assumptions-preview")
  @ApiOperation({ summary: "AI assumption extraction preview (not persisted)" })
  async assumptionsPreview(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
  ): Promise<AssumptionsOutput> {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    // Access check rides on the uncertainty loader semantics via list call.
    await this.uncertainty.listAssumptionsForConcept(req.user?.id ?? "", conceptId);
    return this.ai.assumptionsPreview(toConceptDto(row as never));
  }

  // ── Hypotheses ──

  @Post("concepts/:id/hypotheses")
  @ApiOperation({ summary: "Create a hypothesis (member+)" })
  createHypothesis(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(createHypothesisInputSchema)) body: CreateHypothesisInput,
  ): Promise<Hypothesis> {
    return this.uncertainty.createHypothesis(req.user?.id ?? "", conceptId, body);
  }

  @Get("concepts/:id/hypotheses")
  @ApiOperation({ summary: "List hypotheses for a concept" })
  listHypotheses(@Req() req: AuthedRequest, @Param("id") conceptId: string): Promise<Hypothesis[]> {
    return this.uncertainty.listHypotheses(req.user?.id ?? "", conceptId);
  }

  @Patch("hypotheses/:id")
  @ApiOperation({ summary: "Update a hypothesis (member+, version-checked)" })
  updateHypothesis(
    @Req() req: AuthedRequest,
    @Param("id") hypothesisId: string,
    @Body(new ZodValidationPipe(updateHypothesisInputSchema)) body: UpdateHypothesisInput,
  ): Promise<Hypothesis> {
    return this.uncertainty.updateHypothesis(req.user?.id ?? "", hypothesisId, body);
  }

  // ── Experiments ──

  @Post("concepts/:id/experiments")
  @ApiOperation({ summary: "Create an experiment (member+)" })
  createExperiment(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(createExperimentInputSchema)) body: CreateExperimentInput,
  ): Promise<Experiment> {
    return this.uncertainty.createExperiment(req.user?.id ?? "", conceptId, body);
  }

  @Post("concepts/:id/experiments/bulk")
  @ApiOperation({ summary: "Apply planned experiments (member+)" })
  bulkExperiments(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(bulkCreateExperimentsInputSchema)) body: BulkCreateExperimentsInput,
  ): Promise<Experiment[]> {
    return this.uncertainty.bulkCreateExperiments(req.user?.id ?? "", conceptId, body);
  }

  @Get("concepts/:id/experiments")
  @ApiOperation({ summary: "List experiments for a concept" })
  listExperiments(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
  ): Promise<Experiment[]> {
    return this.uncertainty.listExperiments(req.user?.id ?? "", conceptId);
  }

  @Patch("experiments/:id")
  @ApiOperation({ summary: "Update an experiment / capture learning (member+, version-checked)" })
  updateExperiment(
    @Req() req: AuthedRequest,
    @Param("id") experimentId: string,
    @Body(new ZodValidationPipe(updateExperimentInputSchema)) body: UpdateExperimentInput,
  ): Promise<Experiment> {
    return this.uncertainty.updateExperiment(req.user?.id ?? "", experimentId, body);
  }

  @Post("concepts/:id/validation-preview")
  @ApiOperation({ summary: "AI validation experiments preview (not persisted)" })
  async validationPreview(
    @Req() req: AuthedRequest,
    @Param("id") conceptId: string,
    @Body(new ZodValidationPipe(validationPreviewInputSchema)) body: ValidationPreviewInput,
  ): Promise<ValidationPlanOutput> {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    await this.uncertainty.listHypotheses(req.user?.id ?? "", conceptId);
    let statement: string | undefined;
    if (body.hypothesisId) {
      const hypothesis = await prisma.hypothesis.findUnique({ where: { id: body.hypothesisId } });
      if (!hypothesis || hypothesis.conceptId !== conceptId) {
        throw new NotFoundException("Hypothesis not found");
      }
      statement = hypothesis.statement;
    }
    return this.ai.validationPreview(toConceptDto(row as never), statement);
  }
}
