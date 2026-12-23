import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  adoptRoadmapScenarioInputSchema,
  createRoadmapScenarioInputSchema,
  simulateRoadmapScenarioInputSchema,
  updateRoadmapScenarioInputSchema,
  type AdoptRoadmapScenarioInput,
  type CreateRoadmapScenarioInput,
  type RoadmapDto,
  type RoadmapScenarioDto,
  type RoadmapScenarioExplanation,
  type SimulateRoadmapScenarioInput,
  type SimulateRoadmapScenarioOutput,
  type UpdateRoadmapScenarioInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsScenariosAdoptService } from "./roadmaps-scenarios-adopt.service.js";
import { RoadmapsScenariosAiService } from "./roadmaps-scenarios-ai.service.js";
import { RoadmapsScenariosService } from "./roadmaps-scenarios.service.js";

/** Stage 3.9.13: scenario clones, simulation, adoption, AI explanation. */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsScenariosController {
  constructor(
    @Inject(RoadmapsScenariosService) private readonly scenarios: RoadmapsScenariosService,
    @Inject(RoadmapsScenariosAdoptService) private readonly adopt: RoadmapsScenariosAdoptService,
    @Inject(RoadmapsScenariosAiService) private readonly ai: RoadmapsScenariosAiService,
  ) {}

  @Post("roadmaps/:id/scenarios/simulate")
  @ApiOperation({ summary: "Simulate assumptions against the baseline (no writes)" })
  simulate(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(simulateRoadmapScenarioInputSchema))
    body: SimulateRoadmapScenarioInput,
  ): Promise<SimulateRoadmapScenarioOutput> {
    return this.scenarios.simulate(req.user?.id ?? "", roadmapId, body);
  }

  @Post("roadmaps/:id/scenarios")
  @ApiOperation({ summary: "Create a scenario clone of the baseline (member+)" })
  createScenario(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(createRoadmapScenarioInputSchema)) body: CreateRoadmapScenarioInput,
  ): Promise<RoadmapScenarioDto> {
    return this.scenarios.createScenario(req.user?.id ?? "", roadmapId, body);
  }

  @Get("roadmaps/:id/scenarios")
  @ApiOperation({ summary: "List scenarios of a roadmap" })
  listScenarios(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
  ): Promise<RoadmapScenarioDto[]> {
    return this.scenarios.listScenarios(req.user?.id ?? "", roadmapId);
  }

  @Get("roadmaps/:id/scenarios/:scenarioId")
  @ApiOperation({ summary: "Get one scenario" })
  getScenario(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("scenarioId") scenarioId: string,
  ): Promise<RoadmapScenarioDto> {
    return this.scenarios.getScenario(req.user?.id ?? "", roadmapId, scenarioId);
  }

  @Patch("roadmaps/:id/scenarios/:scenarioId")
  @ApiOperation({ summary: "Update scenario name/status/assumptions (member+)" })
  updateScenario(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("scenarioId") scenarioId: string,
    @Body(new ZodValidationPipe(updateRoadmapScenarioInputSchema)) body: UpdateRoadmapScenarioInput,
  ): Promise<RoadmapScenarioDto> {
    return this.scenarios.updateScenario(req.user?.id ?? "", roadmapId, scenarioId, body);
  }

  @Delete("roadmaps/:id/scenarios/:scenarioId")
  @ApiOperation({ summary: "Delete a scenario (member+)" })
  deleteScenario(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("scenarioId") scenarioId: string,
  ): Promise<{ deleted: true }> {
    return this.scenarios.deleteScenario(req.user?.id ?? "", roadmapId, scenarioId);
  }

  @Post("roadmaps/:id/scenarios/:scenarioId/adopt")
  @ApiOperation({ summary: "Adopt scenario as a new roadmap copy (member+)" })
  adoptScenario(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("scenarioId") scenarioId: string,
    @Body(new ZodValidationPipe(adoptRoadmapScenarioInputSchema)) body: AdoptRoadmapScenarioInput,
  ): Promise<RoadmapDto> {
    return this.adopt.adopt(req.user?.id ?? "", roadmapId, scenarioId, body);
  }

  @Post("roadmaps/:id/scenarios/:scenarioId/explain")
  @ApiOperation({ summary: "AI explanation of computed scenario deltas (member+)" })
  explainScenario(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Param("scenarioId") scenarioId: string,
  ): Promise<RoadmapScenarioExplanation> {
    return this.ai.explain(req.user?.id ?? "", roadmapId, scenarioId);
  }
}
