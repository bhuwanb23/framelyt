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
  addTeamMemberSchema,
  createTeamSchema,
  transferTeamOwnershipSchema,
  updateTeamMemberSchema,
  updateTeamSchema,
  type AddTeamMemberInput,
  type CreateTeamInput,
  type TeamDto,
  type TeamMemberDto,
  type TransferTeamOwnershipInput,
  type UpdateTeamInput,
  type UpdateTeamMemberInput,
} from "@onesource/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { TeamsService } from "./teams.service.js";

// Stage 3.15.2: Team & Membership routes, nested under the workspace.

@ApiTags("collaboration-teams")
@ApiBearerAuth()
@Controller("workspaces/:workspaceId/teams")
@UseGuards(AuthGuard)
export class TeamsController {
  constructor(@Inject(TeamsService) private readonly teams: TeamsService) {}

  @Get()
  @ApiOperation({ summary: "List teams in a workspace (member only)" })
  list(@Req() req: AuthedRequest, @Param("workspaceId") workspaceId: string): Promise<TeamDto[]> {
    return this.teams.listTeams(req.user?.id ?? "", workspaceId);
  }

  @Post()
  @ApiOperation({ summary: "Create a team (creator becomes team owner)" })
  create(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Body(new ZodValidationPipe(createTeamSchema)) body: CreateTeamInput,
  ): Promise<TeamDto> {
    return this.teams.createTeam(req.user?.id ?? "", workspaceId, body);
  }

  @Get(":teamId")
  @ApiOperation({ summary: "Get one team (member only)" })
  get(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
  ): Promise<TeamDto> {
    return this.teams.getTeam(req.user?.id ?? "", workspaceId, teamId);
  }

  @Patch(":teamId")
  @ApiOperation({ summary: "Rename or archive a team (team/workspace admin+)" })
  update(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
    @Body(new ZodValidationPipe(updateTeamSchema)) body: UpdateTeamInput,
  ): Promise<TeamDto> {
    return this.teams.updateTeam(req.user?.id ?? "", workspaceId, teamId, body);
  }

  @Get(":teamId/members")
  @ApiOperation({ summary: "List team members (member only)" })
  listMembers(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
  ): Promise<TeamMemberDto[]> {
    return this.teams.listMembers(req.user?.id ?? "", workspaceId, teamId);
  }

  @Post(":teamId/members")
  @ApiOperation({ summary: "Add a workspace member to the team" })
  addMember(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
    @Body(new ZodValidationPipe(addTeamMemberSchema))
    body: AddTeamMemberInput,
  ): Promise<TeamMemberDto> {
    return this.teams.addMember(req.user?.id ?? "", workspaceId, teamId, body);
  }

  @Patch(":teamId/members/:userId")
  @ApiOperation({ summary: "Change team member role or status" })
  updateMember(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
    @Param("userId") userId: string,
    @Body(new ZodValidationPipe(updateTeamMemberSchema))
    body: UpdateTeamMemberInput,
  ): Promise<TeamMemberDto> {
    return this.teams.updateMember(req.user?.id ?? "", workspaceId, teamId, userId, body);
  }

  @Delete(":teamId/members/:userId")
  @ApiOperation({ summary: "Remove a member (revokes active access)" })
  removeMember(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
    @Param("userId") userId: string,
  ): Promise<{ removed: true }> {
    return this.teams.removeMember(req.user?.id ?? "", workspaceId, teamId, userId);
  }

  @Post(":teamId/transfer-ownership")
  @ApiOperation({ summary: "Transfer team ownership to an active member" })
  transferOwnership(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
    @Body(new ZodValidationPipe(transferTeamOwnershipSchema))
    body: TransferTeamOwnershipInput,
  ): Promise<TeamMemberDto> {
    return this.teams.transferOwnership(req.user?.id ?? "", workspaceId, teamId, body);
  }

  @Get(":teamId/activity")
  @ApiOperation({ summary: "Recent team activity (audit), optional ?userId=" })
  activity(
    @Req() req: AuthedRequest,
    @Param("workspaceId") workspaceId: string,
    @Param("teamId") teamId: string,
    @Query("userId") userId?: string,
  ): Promise<Record<string, unknown>[]> {
    return this.teams.getActivity(req.user?.id ?? "", workspaceId, teamId, userId);
  }
}
