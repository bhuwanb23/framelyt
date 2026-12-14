import { Body, Controller, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  buildContextRequestSchema,
  type BuildContextRequestInput,
  type BuildContextResultDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ContextService } from "./context.service.js";

@ApiTags("context")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class ContextController {
  constructor(@Inject(ContextService) private readonly context: ContextService) {}

  @Post("projects/:id/context")
  @ApiOperation({ summary: "Assemble authorized AI context for one project (member only)" })
  build(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(buildContextRequestSchema)) body: BuildContextRequestInput,
  ): Promise<BuildContextResultDto> {
    return this.context.buildContext(req.user?.id ?? "", id, body);
  }
}
