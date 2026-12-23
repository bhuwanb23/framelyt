import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  roadmapAgentPlanInputSchema,
  roadmapAgentRunInputSchema,
  type RoadmapAgentPlanInput,
  type RoadmapAgentPlanOutput,
  type RoadmapAgentRunInput,
  type RoadmapAgentRunOutput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RoadmapsAgentAiService } from "./roadmaps-agent-ai.service.js";
import { RoadmapsAgentService } from "./roadmaps-agent.service.js";

/** Stage 3.9.15: agent tool execution + AI plan drafting (no auto-apply). */
@ApiTags("roadmaps")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RoadmapsAgentController {
  constructor(
    @Inject(RoadmapsAgentService) private readonly agent: RoadmapsAgentService,
    @Inject(RoadmapsAgentAiService) private readonly agentAi: RoadmapsAgentAiService,
  ) {}

  @Post("roadmaps/:id/agent/run")
  @ApiOperation({ summary: "Run one roadmap agent tool as the caller" })
  run(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(roadmapAgentRunInputSchema)) body: RoadmapAgentRunInput,
  ): Promise<RoadmapAgentRunOutput> {
    return this.agent.run(req.user?.id ?? "", roadmapId, body);
  }

  @Post("roadmaps/:id/agent/plan")
  @ApiOperation({ summary: "Draft (never execute) an agent tool-call plan from a prompt" })
  plan(
    @Req() req: AuthedRequest,
    @Param("id") roadmapId: string,
    @Body(new ZodValidationPipe(roadmapAgentPlanInputSchema)) body: RoadmapAgentPlanInput,
  ): Promise<RoadmapAgentPlanOutput> {
    return this.agentAi.plan(req.user?.id ?? "", roadmapId, body);
  }
}
