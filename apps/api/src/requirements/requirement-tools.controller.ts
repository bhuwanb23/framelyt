import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  requirementToolCallSchema,
  type RequirementToolCall,
  type RequirementToolResult,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { RequirementToolsService } from "./requirement-tools.service.js";

/**
 * Stage 3.8.14 agent tool surface: one dispatch endpoint. The `tool` and
 * `mode` fields drive per-tool input validation and the Ask/Plan/Agent
 * safety policy in RequirementToolsService; every call is audited.
 */
@ApiTags("requirements")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class RequirementToolsController {
  constructor(@Inject(RequirementToolsService) private readonly tools: RequirementToolsService) {}

  @Post("projects/:projectId/requirements/agent-tools")
  @ApiOperation({ summary: "Run a requirement agent tool (mode-pol enforced)" })
  runTool(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(requirementToolCallSchema)) body: RequirementToolCall,
  ): Promise<RequirementToolResult> {
    return this.tools.runTool(req.user?.id ?? "", projectId, body);
  }
}
