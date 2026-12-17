import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  approveStagedChangeSchema,
  type ApproveStagedChangeInput,
  type StagedChangeDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { StagedChangesService } from "./staged-changes.service.js";

@ApiTags("staged-changes")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class StagedChangesController {
  constructor(@Inject(StagedChangesService) private readonly changes: StagedChangesService) {}

  @Get("projects/:id/staged-changes")
  @ApiOperation({ summary: "List staged changes for a project (member only)" })
  list(@Req() req: AuthedRequest, @Param("id") id: string): Promise<StagedChangeDto[]> {
    return this.changes.listForProject(req.user?.id ?? "", id);
  }

  @Get("staged-changes/:id")
  @ApiOperation({ summary: "Get one staged change (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<StagedChangeDto> {
    return this.changes.getChange(req.user?.id ?? "", id);
  }

  @Post("staged-changes/:id/approve")
  @ApiOperation({ summary: "Approve and apply a staged change (human member only)" })
  approve(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(approveStagedChangeSchema)) body: ApproveStagedChangeInput,
  ): Promise<StagedChangeDto> {
    return this.changes.approve(req.user?.id ?? "", id, body);
  }

  @Post("staged-changes/:id/reject")
  @ApiOperation({ summary: "Reject a staged change (human member only)" })
  reject(@Req() req: AuthedRequest, @Param("id") id: string): Promise<StagedChangeDto> {
    return this.changes.reject(req.user?.id ?? "", id);
  }

  // 3.4.7: requester withdraws their own pending suggestion (editor
  // Reject / supersede path — distinct from approver rejection).
  @Post("staged-changes/:id/cancel")
  @ApiOperation({ summary: "Withdraw your own pending staged change (requester only)" })
  cancel(@Req() req: AuthedRequest, @Param("id") id: string): Promise<StagedChangeDto> {
    return this.changes.cancel(req.user?.id ?? "", id);
  }
}
