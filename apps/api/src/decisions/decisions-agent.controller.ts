import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  decisionsAgentInvokeRequestSchema,
  type DecisionsAgentCallDto,
  type DecisionsAgentInvokeRequest,
  type DecisionsAgentInvokeResult,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { DecisionsAgentService } from "./decisions-agent.service.js";

/**
 * Stage 3.11.20 decisions agent endpoints. Tools are mode-gated and
 * limited to analysis + drafts; approve/apply are not exposed.
 */
@ApiTags("decisions-agent")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DecisionsAgentController {
  constructor(@Inject(DecisionsAgentService) private readonly agent: DecisionsAgentService) {}

  @Post("projects/:id/decisions-agent/invoke")
  @ApiOperation({ summary: "Invoke a decisions agent tool (mode-gated; no approve/apply)" })
  invoke(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(decisionsAgentInvokeRequestSchema))
    body: DecisionsAgentInvokeRequest,
  ): Promise<DecisionsAgentInvokeResult> {
    return this.agent.invoke(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/decisions-agent/calls")
  @ApiOperation({ summary: "List recorded decisions-agent invocations" })
  listCalls(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<DecisionsAgentCallDto[]> {
    return this.agent.listCalls(req.user?.id ?? "", projectId);
  }
}
