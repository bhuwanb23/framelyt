import { Body, Controller, Get, Post, Req, UseGuards, Inject } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  createWorkspaceSchema,
  type CreateWorkspaceInput,
  type WorkspaceDto,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard";
import { WorkspacesService } from "./workspaces.service";

@ApiTags("workspaces")
@ApiBearerAuth()
@Controller("workspaces")
@UseGuards(AuthGuard)
export class WorkspacesController {
  constructor(@Inject(WorkspacesService) private readonly workspaces: WorkspacesService) {}

  @Get()
  @ApiOperation({ summary: "List workspaces the signed-in user belongs to" })
  list(@Req() req: AuthedRequest): Promise<WorkspaceDto[]> {
    return this.workspaces.listForUser(req.user?.id ?? "");
  }

  @Post()
  @ApiOperation({ summary: "Create a workspace (creator becomes owner)" })
  create(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(createWorkspaceSchema)) body: CreateWorkspaceInput,
  ): Promise<WorkspaceDto> {
    return this.workspaces.createForUser(req.user?.id ?? "", body.name);
  }
}
