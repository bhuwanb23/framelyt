import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type MemberDto,
  type UpdateMemberInput,
  type UpdateWorkspaceInput,
  type WorkspaceDto,
  type WorkspaceRole,
  type WorkspaceSettings,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service";
import { RealtimeService } from "../collaboration/realtime.service.js";

function toDto(
  row: {
    id: string;
    name: string;
    settingsJson: string;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  },
  role: string,
): WorkspaceDto {
  return {
    id: row.id,
    name: row.name,
    role: role as WorkspaceRole,
    settings: parseJsonSafe<Record<string, unknown>>(row.settingsJson, {}),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const workspaceId =
    entity === "workspace"
      ? entityId
      : ((
          await prisma.project.findUnique({
            where: { id: entityId },
            select: { workspaceId: true },
          })
        )?.workspaceId ?? undefined);
  await prisma.auditEvent.create({
    data: { actorId, action, entity, entityId, workspaceId, metadata: JSON.stringify(metadata) },
  });
}

/**
 * Phase 2.1 workspace domain.
 * Archive is soft. Archived workspaces leave the default list and reject new work.
 * Updates use optimistic concurrency: expectedUpdatedAt must match, else 409.
 */
@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    // Stage 3.15.23: revoking membership must also drop live realtime
    // sessions (spec step 12 / revocation-during-session guarantee).
    @Optional() @Inject(RealtimeService) private readonly realtime?: RealtimeService,
  ) {}

  async listForUser(userId: string, includeArchived = false): Promise<WorkspaceDto[]> {
    const memberships = await prisma.membership.findMany({
      where: {
        userId,
        ...(includeArchived ? {} : { workspace: { archivedAt: null } }),
      },
      include: { workspace: true },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => toDto(m.workspace, m.role));
  }

  async createForUser(userId: string, name: string): Promise<WorkspaceDto> {
    const workspace = await prisma.workspace.create({
      data: { name, memberships: { create: { userId, role: "owner" } } },
    });
    await writeAudit(userId, "workspace.created", "workspace", workspace.id);
    return toDto(workspace, "owner");
  }

  async getForUser(userId: string, workspaceId: string): Promise<WorkspaceDto> {
    const role = await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    return toDto(workspace, role);
  }

  async updateForUser(
    userId: string,
    workspaceId: string,
    input: UpdateWorkspaceInput,
  ): Promise<WorkspaceDto> {
    const role = await this.authz.assertWorkspaceAccess(userId, workspaceId);
    this.authz.assertRole(role, "admin", "update workspace settings");
    const current = await prisma.workspace.updateMany({
      where: { id: workspaceId, updatedAt: new Date(input.expectedUpdatedAt) },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.settings !== undefined
          ? { settingsJson: JSON.stringify(input.settings as WorkspaceSettings) }
          : {}),
      },
    });
    if (current.count === 0) {
      throw new ConflictException("Workspace changed since you loaded it. Reload and try again.");
    }
    await writeAudit(userId, "workspace.updated", "workspace", workspaceId);
    return this.getForUser(userId, workspaceId);
  }

  async archiveForUser(userId: string, workspaceId: string): Promise<WorkspaceDto> {
    const role = await this.authz.assertWorkspaceAccess(userId, workspaceId);
    this.authz.assertRole(role, "admin", "archive this workspace");
    const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    if (workspace.archivedAt) {
      return toDto(workspace, role);
    }
    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: { archivedAt: new Date() },
    });
    await writeAudit(userId, "workspace.archived", "workspace", workspaceId);
    return toDto(updated, role);
  }

  async assertMember(userId: string, workspaceId: string): Promise<string> {
    return this.authz.assertWorkspaceAccess(userId, workspaceId);
  }

  async assertWorkspaceWritable(workspaceId: string): Promise<void> {
    const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException("Workspace not found");
    }
    if (workspace.archivedAt) {
      throw new ConflictException("This workspace is archived");
    }
  }

  // ---- Membership (2.1.1 + 2.1.3) ----

  async listMembers(userId: string, workspaceId: string): Promise<MemberDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const rows = await prisma.membership.findMany({
      where: { workspaceId },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      role: m.role as WorkspaceRole,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async addMember(
    actorId: string,
    workspaceId: string,
    email: string,
    role: WorkspaceRole,
  ): Promise<MemberDto> {
    const actorRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    this.authz.assertRole(actorRole, "admin", "manage members");
    const target = await prisma.user.findUnique({ where: { email } });
    if (!target) {
      throw new NotFoundException("No user with that email. Ask them to register first.");
    }
    if (this.authz.roleRank(role) === 0) {
      throw new BadRequestException("Unknown role");
    }
    const membership = await prisma.membership.upsert({
      where: { userId_workspaceId: { userId: target.id, workspaceId } },
      update: { role },
      create: { userId: target.id, workspaceId, role },
      include: { user: true },
    });
    await writeAudit(actorId, "workspace.member_added", "workspace", workspaceId, {
      userId: target.id,
      role,
    });
    return {
      userId: membership.userId,
      email: membership.user.email,
      name: membership.user.name,
      role: membership.role as WorkspaceRole,
      createdAt: membership.createdAt.toISOString(),
    };
  }

  async updateMember(
    actorId: string,
    workspaceId: string,
    targetUserId: string,
    input: UpdateMemberInput,
  ): Promise<MemberDto> {
    const actorRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    this.authz.assertRole(actorRole, "admin", "manage members");
    const target = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId } },
      include: { user: true },
    });
    if (!target) {
      throw new NotFoundException("Member not found");
    }
    if (target.role === "owner" && input.role !== "owner") {
      throw new BadRequestException("The workspace owner role cannot be changed here");
    }
    if (input.role === "owner" && actorRole !== "owner") {
      throw new BadRequestException("Only the owner can grant the owner role");
    }
    const updated = await prisma.membership.update({
      where: { id: target.id },
      data: { role: input.role },
      include: { user: true },
    });
    await writeAudit(actorId, "workspace.member_updated", "workspace", workspaceId, {
      userId: targetUserId,
      role: input.role,
    });
    return {
      userId: updated.userId,
      email: updated.user.email,
      name: updated.user.name,
      role: updated.role as WorkspaceRole,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async removeMember(
    actorId: string,
    workspaceId: string,
    targetUserId: string,
  ): Promise<{ removed: true }> {
    const actorRole = await this.authz.assertWorkspaceAccess(actorId, workspaceId);
    this.authz.assertRole(actorRole, "admin", "manage members");
    const target = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId } },
    });
    if (!target) {
      throw new NotFoundException("Member not found");
    }
    if (target.role === "owner") {
      throw new BadRequestException("The workspace owner cannot be removed");
    }
    await prisma.membership.delete({ where: { id: target.id } });
    this.realtime?.disconnectUser(targetUserId);
    await writeAudit(actorId, "workspace.member_removed", "workspace", workspaceId, {
      userId: targetUserId,
    });
    return { removed: true };
  }
}
