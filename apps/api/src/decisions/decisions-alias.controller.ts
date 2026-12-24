import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  analyzeImpactInputSchema,
  applyChangeInputSchema,
  approveChangeInputSchema,
  createChangeRequestInputSchema,
  simulateChangeInputSchema,
  type AnalyzeImpactInput,
  type ApplyChangeInput,
  type ApproveChangeInput,
  type ChangeApplicationDto,
  type ChangeRequestDto,
  type ChangeSimulationDto,
  type CreateChangeRequestInput,
  type ImpactAnalysisReport,
  type SimulateChangeInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DecisionsApplicationService } from "./decisions-application.service.js";
import { ChangeRequestsService } from "./decisions-changes.service.js";
import { DecisionsImpactService } from "./decisions-impact.service.js";
import { DecisionsSimulationService } from "./decisions-simulation.service.js";

/**
 * Stage 3.11.22 blueprint aliases (§26): /projects/:id/changes and
 * /changes/:id/* delegate 1:1 to the canonical change services.
 * Identical authorization, payloads, and status codes — aliases
 * are pure route synonyms, not a parallel implementation.
 */
@ApiTags("changes-alias")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DecisionsAliasController {
  constructor(
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(DecisionsImpactService) private readonly impact: DecisionsImpactService,
    @Inject(DecisionsSimulationService) private readonly simulation: DecisionsSimulationService,
    @Inject(DecisionsApplicationService) private readonly applications: DecisionsApplicationService,
  ) {}

  @Post("projects/:id/changes")
  @ApiOperation({ summary: "Blueprint alias: create change request" })
  createChange(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createChangeRequestInputSchema)) body: CreateChangeRequestInput,
  ): Promise<ChangeRequestDto> {
    return this.changes.createChangeRequest(req.user?.id ?? "", projectId, body);
  }

  @Get("changes/:id")
  @ApiOperation({ summary: "Blueprint alias: get change request" })
  getChange(@Req() req: AuthedRequest, @Param("id") id: string): Promise<ChangeRequestDto> {
    return this.changes.getChangeRequest(req.user?.id ?? "", id);
  }

  @Post("changes/:id/analyze")
  @ApiOperation({ summary: "Blueprint alias: analyze impact" })
  analyzeChange(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(analyzeImpactInputSchema)) body: AnalyzeImpactInput,
  ): Promise<ImpactAnalysisReport> {
    return this.impact.analyze(req.user?.id ?? "", id, body);
  }

  @Post("changes/:id/simulate")
  @ApiOperation({ summary: "Blueprint alias: simulate scenario" })
  simulateChange(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(simulateChangeInputSchema)) body: SimulateChangeInput,
  ): Promise<ChangeSimulationDto> {
    return this.simulation.simulate(req.user?.id ?? "", id, body);
  }

  @Post("changes/:id/submit")
  @ApiOperation({ summary: "Blueprint alias: submit for review (never approves)" })
  submitChange(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(approveChangeInputSchema)) body: ApproveChangeInput,
  ): Promise<ChangeRequestDto> {
    return this.changes.transitionChangeRequest(req.user?.id ?? "", id, {
      action: "SUBMITTED",
      expectedVersion: body.expectedVersion,
    });
  }

  @Post("changes/:id/approve")
  @ApiOperation({ summary: "Blueprint alias: approve change (canonical SoD guards apply)" })
  approveChange(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(approveChangeInputSchema)) body: ApproveChangeInput,
  ): Promise<ChangeRequestDto> {
    return this.applications.approve(req.user?.id ?? "", id, body);
  }

  @Post("changes/:id/apply")
  @ApiOperation({ summary: "Blueprint alias: apply approved change (idempotent)" })
  applyChange(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(applyChangeInputSchema)) body: ApplyChangeInput,
  ): Promise<ChangeApplicationDto> {
    return this.applications.apply(req.user?.id ?? "", id, body);
  }
}
