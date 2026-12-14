import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";
import {
  addMemberSchema,
  createWorkspaceSchema,
  updateMemberSchema,
  updateWorkspaceSchema,
  type AddMemberInput,
  type CreateWorkspaceInput,
  type MemberDto,
  type UpdateMemberInput,
  type UpdateWorkspaceInput,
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
  @ApiOperation({
    summary: "List accessible workspaces (archived hidden unless includeArchived=true)",
  })
  list(
    @Req() req: AuthedRequest,
    @Query("includeArchived") includeArchived?: string,
  ): Promise<WorkspaceDto[]> {
    return this.workspaces.listForUser(req.user?.id ?? "", includeArchived === "true");
  }

  @Post()
  @ApiOperation({ summary: "Create a workspace (creator becomes owner)" })
  create(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(createWorkspaceSchema)) body: CreateWorkspaceInput,
  ): Promise<WorkspaceDto> {
    return this.workspaces.createForUser(req.user?.id ?? "", body.name);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get one workspace (member only)" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<WorkspaceDto> {
    return this.workspaces.getForUser(req.user?.id ?? "", id);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Rename workspace or update settings (admin+; needs expectedUpdatedAt)",
  })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateWorkspaceSchema)) body: UpdateWorkspaceInput,
  ): Promise<WorkspaceDto> {
    return this.workspaces.updateForUser(req.user?.id ?? "", id, body);
  }

  @Post(":id/archive")
  @ApiOperation({ summary: "Archive workspace (admin+)" })
  archive(@Req() req: AuthedRequest, @Param("id") id: string): Promise<WorkspaceDto> {
    return this.workspaces.archiveForUser(req.user?.id ?? "", id);
  }

  @Get(":id/members")
  @ApiOperation({ summary: "List workspace members (member only)" })
  listMembers(@Req() req: AuthedRequest, @Param("id") id: string): Promise<MemberDto[]> {
    return this.workspaces.listMembers(req.user?.id ?? "", id);
  }

  @Post(":id/members")
  @ApiOperation({ summary: "Add a member by email (admin+)" })
  addMember(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(addMemberSchema)) body: AddMemberInput,
  ): Promise<MemberDto> {
    return this.workspaces.addMember(req.user?.id ?? "", id, body.email, body.role);
  }

  @Patch(":id/members/:userId")
  @ApiOperation({ summary: "Change a member role (admin+)" })
  updateMember(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Body(new ZodValidationPipe(updateMemberSchema)) body: UpdateMemberInput,
  ): Promise<MemberDto> {
    return this.workspaces.updateMember(req.user?.id ?? "", id, userId, body);
  }

  @Delete(":id/members/:userId")
  @ApiOperation({ summary: "Remove a member (admin+)" })
  removeMember(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("userId") userId: string,
  ): Promise<{ removed: true }> {
    return this.workspaces.removeMember(req.user?.id ?? "", id, userId);
  }
}
