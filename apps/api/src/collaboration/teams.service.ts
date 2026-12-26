import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  collaborationRoleRank,
  parseJsonSafe,
  type AddTeamMemberInput,
  type CollaborationRole,
  type CreateTeamInput,
  type TeamDto,
  type TeamMemberDto,
  type TransferTeamOwnershipInput,
  type UpdateTeamInput,
  type UpdateTeamMemberInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RealtimeService } from "./realtime.service.js";

// Stage 3.15.2: Team & Membership Management.
// Teams live inside a workspace; workspace Membership stays the base layer,
// TeamMembership refines roles per team. Removal is a soft status change
// (REMOVED) that excludes the member from active access immediately;
// realtime session revocation hooks in with the 3.15.6 gateway.

type TeamRow = {
  id: string;
  name: string;
  status: string;
  workspaceId: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

type TeamMemberRow = {
  id: string;
  teamId: string;
  userId: string;
  role: string;
  status: string;
  joinedAt: Date;
};

function toTeamDto(row: TeamRow): TeamDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    status: row.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE",
    createdBy: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMemberDto(row: TeamMemberRow): TeamMemberDto {
  return {
    id: row.id,
    teamId: row.teamId,
    userId: row.userId,
    role: row.role as CollaborationRole,
    status: row.status === "SUSPENDED" || row.status === "REMOVED" ? row.status : "ACTIVE",
    joinedAt: row.joinedAt.toISOString(),
  };
}

async function writeTeamAudit(
  actorId: string,
  action: string,
  teamId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "team",
      entityId: teamId,
      workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class TeamsService {
  constructor(
    @Inject(AuthorizationService)
    private readonly authz: AuthorizationService,
    @Optional()
    @Inject(RealtimeService)
    private readonly realtime?: RealtimeService,
  ) {}

  private async loadTeam(workspaceId: string, teamId: string) {
    const team = await prisma.team.findFirst({
      where: { id: teamId, workspaceId },
    });
    if (!team) throw new NotFoundException("Team not found");
    return team;
  }

  private async activeTeamMembership(teamId: string, userId: string) {
    return prisma.teamMembership.findUnique({
      where: { userId_teamId: { userId, teamId } },
    });
  }

  /** Team owner/admin (collaboration roles) or workspace admin+ may manage. */
  private async assertCanManageTeam(
    actorId: string,
    workspaceRole: string,
    teamId: string,
  ): Promise<void> {
    if (this.authz.roleRank(workspaceRole) >= this.authz.roleRank("admin")) {
      return;
    }
    const membership = await this.activeTeamMembership(teamId, actorId);
    if (
      !membership ||
      membership.status !== "ACTIVE" ||
      collaborationRoleRank(membership.role as CollaborationRole) < collaborationRoleRank("admin")
    ) {
      throw new ForbiddenException(
        "You need team admin rights or workspace admin rights to manage this team",
      );
    }
  }

  private async assertNotLastOwner(
    teamId: string,
    userId: string,
    nextRole: string | null,
    nextStatus: string | null,
  ): Promise<void> {
    const target = await this.activeTeamMembership(teamId, userId);
    if (!target || target.status !== "ACTIVE" || target.role !== "owner") return;
    const demoting = nextRole !== null && nextRole !== "owner";
    const deactivating = nextStatus !== null && nextStatus !== "ACTIVE";
    if (!demoting && !deactivating) return;
    const owners = await prisma.teamMembership.count({
      where: { teamId, role: "owner", status: "ACTIVE" },
    });
    if (owners <= 1) {
      throw new BadRequestException(
        "Cannot demote or remove the last team owner. Transfer ownership first.",
      );
    }
  }

  async listTeams(actorId: string, workspaceId: string): Promise<TeamDto[]> {
    await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    const teams = await prisma.team.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
    });
    return teams.map(toTeamDto);
  }

  async createTeam(actorId: string, workspaceId: string, input: CreateTeamInput): Promise<TeamDto> {
    const workspaceRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    this.authz.assertRole(workspaceRole, "member", "create teams");
    const team = await prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: { name: input.name, workspaceId, createdById: actorId },
      });
      await tx.teamMembership.create({
        data: { teamId: created.id, userId: actorId, role: "owner" },
      });
      return created;
    });
    await writeTeamAudit(actorId, "team.created", team.id, workspaceId, {
      name: input.name,
    });
    return toTeamDto(team);
  }

  async getTeam(actorId: string, workspaceId: string, teamId: string): Promise<TeamDto> {
    await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    return toTeamDto(await this.loadTeam(workspaceId, teamId));
  }

  async updateTeam(
    actorId: string,
    workspaceId: string,
    teamId: string,
    input: UpdateTeamInput,
  ): Promise<TeamDto> {
    const workspaceRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    await this.assertCanManageTeam(actorId, workspaceRole, teamId);
    const updated = await prisma.team.update({
      where: { id: teamId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    await writeTeamAudit(actorId, "team.updated", teamId, workspaceId, input);
    return toTeamDto(updated);
  }

  async listMembers(
    actorId: string,
    workspaceId: string,
    teamId: string,
  ): Promise<TeamMemberDto[]> {
    await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    const members = await prisma.teamMembership.findMany({
      where: { teamId },
      orderBy: { joinedAt: "asc" },
    });
    return members.map(toMemberDto);
  }

  async addMember(
    actorId: string,
    workspaceId: string,
    teamId: string,
    input: AddTeamMemberInput,
  ): Promise<TeamMemberDto> {
    const workspaceRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    await this.assertCanManageTeam(actorId, workspaceRole, teamId);
    // Stage 3.15.3: catalog gate — inviting requires member.invite.
    await this.authz.assertPermission(
      actorId,
      workspaceId,
      "member.invite",
      "invite team members",
      teamId,
    );
    const targetMembership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: input.userId, workspaceId } },
    });
    if (!targetMembership) {
      throw new BadRequestException(
        "User is not a workspace member. Add them to the workspace first.",
      );
    }
    const membership = await prisma.teamMembership.upsert({
      where: { userId_teamId: { userId: input.userId, teamId } },
      update: { role: input.role, status: "ACTIVE" },
      create: { userId: input.userId, teamId, role: input.role },
    });
    await writeTeamAudit(actorId, "team.member_added", teamId, workspaceId, {
      userId: input.userId,
      role: input.role,
    });
    return toMemberDto(membership);
  }

  async updateMember(
    actorId: string,
    workspaceId: string,
    teamId: string,
    userId: string,
    input: UpdateTeamMemberInput,
  ): Promise<TeamMemberDto> {
    const workspaceRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    await this.assertCanManageTeam(actorId, workspaceRole, teamId);
    const existing = await this.activeTeamMembership(teamId, userId);
    if (!existing) throw new NotFoundException("Team member not found");
    await this.assertNotLastOwner(teamId, userId, input.role ?? null, input.status ?? null);
    const updated = await prisma.teamMembership.update({
      where: { userId_teamId: { userId, teamId } },
      data: {
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    await writeTeamAudit(actorId, "team.member_updated", teamId, workspaceId, {
      userId,
      ...input,
    });
    return toMemberDto(updated);
  }

  async removeMember(
    actorId: string,
    workspaceId: string,
    teamId: string,
    userId: string,
  ): Promise<{ removed: true }> {
    const workspaceRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    await this.assertCanManageTeam(actorId, workspaceRole, teamId);
    const existing = await this.activeTeamMembership(teamId, userId);
    if (!existing) throw new NotFoundException("Team member not found");
    // Stage 3.15.3: catalog gate — removal requires member.remove.
    await this.authz.assertPermission(
      actorId,
      workspaceId,
      "member.remove",
      "remove team members",
      teamId,
    );
    await this.assertNotLastOwner(teamId, userId, null, "REMOVED");
    await prisma.teamMembership.update({
      where: { userId_teamId: { userId, teamId } },
      data: { status: "REMOVED" },
    });
    await writeTeamAudit(actorId, "team.member_removed", teamId, workspaceId, {
      userId,
    });
    // Stage 3.15.2 rule: removal revokes active collaboration sessions.
    this.realtime?.disconnectUser(userId);
    return { removed: true };
  }

  async transferOwnership(
    actorId: string,
    workspaceId: string,
    teamId: string,
    input: TransferTeamOwnershipInput,
  ): Promise<TeamMemberDto> {
    const workspaceRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    await this.assertCanManageTeam(actorId, workspaceRole, teamId);
    const actorMembership = await this.activeTeamMembership(teamId, actorId);
    const targetMembership = await this.activeTeamMembership(teamId, input.userId);
    if (!targetMembership || targetMembership.status !== "ACTIVE") {
      throw new BadRequestException("New owner must be an active team member first.");
    }
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.teamMembership.update({
        where: { userId_teamId: { userId: input.userId, teamId } },
        data: { role: "owner" },
      });
      if (actorMembership && actorId !== input.userId) {
        await tx.teamMembership.update({
          where: { userId_teamId: { userId: actorId, teamId } },
          data: { role: "admin" },
        });
      }
      return result;
    });
    await writeTeamAudit(actorId, "team.ownership_transferred", teamId, workspaceId, {
      userId: input.userId,
      previousOwner: actorId,
    });
    void workspaceRole;
    return toMemberDto(updated);
  }

  async getActivity(
    actorId: string,
    workspaceId: string,
    teamId: string,
    userId?: string,
  ): Promise<Record<string, unknown>[]> {
    await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    await this.loadTeam(workspaceId, teamId);
    const events = await prisma.auditEvent.findMany({
      where: {
        entity: "team",
        entityId: teamId,
        ...(userId ? { actorId: userId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return events.map((e) => ({
      id: e.id,
      actorId: e.actorId,
      action: e.action,
      metadata: parseJsonSafe<Record<string, unknown>>(e.metadata, {}),
      createdAt: e.createdAt.toISOString(),
    }));
  }
}
