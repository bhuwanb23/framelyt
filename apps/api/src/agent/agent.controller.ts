import {
  Body,
  Controller,
  Get,
  Inject,
  MessageEvent,
  Param,
  Post,
  Req,
  Sse,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createAgentRunSchema,
  type AgentEventDto,
  type AgentRunDto,
  type AgentRunSummaryDto,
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

  @Post("projects/:id/agent-runs/async")
  @ApiOperation({ summary: "Start a validated agent run and return before execution completes" })
  createAsync(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createAgentRunSchema)) body: CreateAgentRunInput,
  ): Promise<AgentRunDto> {
    return this.agent.createAsyncRun(req.user?.id ?? "", id, body);
  }

  @Post("projects/:id/agent-runs")
  @ApiOperation({ summary: "Run validated steps in ASK, PLAN, or AGENT mode (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createAgentRunSchema)) body: CreateAgentRunInput,
  ): Promise<AgentRunDto> {
    return this.agent.createRun(req.user?.id ?? "", id, body);
  }

  @Get("projects/:id/agent-runs")
  @ApiOperation({ summary: "List recent runs for one project, newest first (member only)" })
  listForProject(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<AgentRunSummaryDto[]> {
    return this.agent.listRunsForProject(req.user?.id ?? "", id);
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

  @Sse("agent-runs/:id/stream")
  @ApiOperation({ summary: "Stream persisted agent events until the run reaches a terminal state" })
  stream(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<import("rxjs").Observable<MessageEvent>> {
    return this.agent.streamEvents(req.user?.id ?? "", id);
  }
}
