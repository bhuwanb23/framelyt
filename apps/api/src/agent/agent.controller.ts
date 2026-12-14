import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createAgentRunSchema,
  type AgentEventDto,
  type AgentRunDto,
  type CreateAgentRunInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { AgentService } from "./agent.service.js";

@ApiTags("agent")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class AgentController {
  constructor(@Inject(AgentService) private readonly agent: AgentService) {}

  @Post("projects/:id/agent-runs")
  @ApiOperation({ summary: "Run validated steps in ASK, PLAN, or AGENT mode (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createAgentRunSchema)) body: CreateAgentRunInput,
  ): Promise<AgentRunDto> {
    return this.agent.createRun(req.user?.id ?? "", id, body);
  }

  @Get("agent-runs/:id")
  @ApiOperation({ summary: "Get one run with its event history (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<AgentRunDto> {
    return this.agent.getRun(req.user?.id ?? "", id);
  }

  @Get("agent-runs/:id/events")
  @ApiOperation({ summary: "List run events in order (member only)" })
  events(@Req() req: AuthedRequest, @Param("id") id: string): Promise<AgentEventDto[]> {
    return this.agent.listEvents(req.user?.id ?? "", id);
  }

  @Post("agent-runs/:id/cancel")
  @ApiOperation({ summary: "Request cancellation of a running or queued run (member+)" })
  cancel(@Req() req: AuthedRequest, @Param("id") id: string): Promise<AgentRunDto> {
    return this.agent.cancelRun(req.user?.id ?? "", id);
  }
}
