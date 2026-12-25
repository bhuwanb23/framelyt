import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  assistantSummaryRequestSchema,
  type AssistantSummary,
  type AssistantSummaryRequest,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { AssistantService } from "./assistant.service.js";
import { AgentWorkflowsService } from "./agent-workflows.service.js";
import type { SharedAgentRunDetail, SharedAgentRunDto } from "@onesource/shared";

// Stage 3.15.17–3.15.18: deterministic assistant + shared agent workflows.

@ApiTags("collaboration-assistant")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId")
@UseGuards(AuthGuard)
export class AssistantController {
  constructor(
    @Inject(AssistantService) private readonly assistant: AssistantService,
    @Inject(AgentWorkflowsService) private readonly workflows: AgentWorkflowsService,
  ) {}

  @Post("assistant/summarize")
  @ApiOperation({ summary: "Deterministic, authorized-context summary (no generation)" })
  summarize(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(assistantSummaryRequestSchema)) body: AssistantSummaryRequest,
  ): Promise<AssistantSummary> {
    return this.assistant.summarize(req.user?.id ?? "", workspaceId, body);
  }

  @Post("agent-runs/:runId/prepare-approval")
  @ApiOperation({ summary: "Agent prepares a review request for human decision" })
  prepareApproval(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
    @Body() body: unknown,
  ): Promise<{ reviewId: string }> {
    return this.workflows.prepareApproval(req.user?.id ?? "", workspaceId, runId, body);
  }

  @Post("agent-runs/:runId/takeover")
  @ApiOperation({ summary: "Human takes over a shared agent run" })
  takeover(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
  ): Promise<SharedAgentRunDto> {
    return this.workflows.takeover(req.user?.id ?? "", workspaceId, runId);
  }

  @Post("agent-runs/:runId/cancel")
  @ApiOperation({ summary: "Request cancellation of a shared agent run" })
  cancel(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
  ): Promise<SharedAgentRunDto> {
    return this.workflows.cancel(req.user?.id ?? "", workspaceId, runId);
  }
}

@ApiTags("collaboration-agent-runs")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/agent-runs")
@UseGuards(AuthGuard)
export class AgentWorkflowsController {
  constructor(@Inject(AgentWorkflowsService) private readonly workflows: AgentWorkflowsService) {}

  @Get()
  @ApiOperation({ summary: "List shared agent runs in the workspace" })
  list(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
  ): Promise<SharedAgentRunDto[]> {
    return this.workflows.listRuns(req.user?.id ?? "", workspaceId);
  }

  @Get(":runId")
  @ApiOperation({ summary: "Shared agent run detail with execution timeline" })
  detail(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
  ): Promise<SharedAgentRunDetail> {
    return this.workflows.getRun(req.user?.id ?? "", workspaceId, runId);
  }
}
