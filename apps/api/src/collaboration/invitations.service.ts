import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type CollaborationRole,
  type CreateInvitationInput,
  type InvitationDto,
  type InvitationStatus,
  type WorkspaceRole,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.4: Invitations & Onboarding.
// Tokens are 256-bit random, stored only as SHA-256 hashes, single-use,
// expiring (7 days). Accept requires the signed-in user's email to match
// the invited email. Email delivery itself rides the jobs/notification
// infrastructure in later stages (3.16); the create/resend responses return
// the plaintext token once so admins can share the link directly.

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CREATE_LIMIT = 20;
const CREATE_WINDOW_MS = 60 * 60 * 1000;

type InvitationRow = {
  id: string;
  email: string;
  role: string;
  status: string;
  projectIdsJson: string;
  workspaceId: string;
  teamId: string | null;
  createdById: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function toInvitationDto(row: InvitationRow): InvitationDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    teamId: row.teamId,
    email: row.email,
    role: row.role as CollaborationRole,
    projectIds: parseJsonSafe<string[]>(row.projectIdsJson, []),
    status: row.status as InvitationStatus,
    invitedBy: row.createdById,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

function workspaceRoleFor(role: CollaborationRole): WorkspaceRole {
  switch (role) {
    case "owner":
      return "owner";
    case "admin":
      return "admin";
    case "reviewer":
      return "member";
    case "editor":
      return "member";
    case "viewer":
      return "viewer";
    case "guest":
      return "viewer";
    default:
      return "viewer";
  }
}

export type CreateInvitationResult = {
  invitation: InvitationDto;
  token: string;
};

export type AcceptInvitationResult = {
  workspaceId: string;
  teamId: string | null;
  role: CollaborationRole;
  workspaceRole: WorkspaceRole;
};

@Injectable()
export class InvitationsService {
  private readonly createLog = new Map<string, number[]>();

  constructor(
    @Inject(AuthorizationService)
    private readonly authz: AuthorizationService,
  ) {}

  private checkCreateRateLimit(actorId: string): void {
    const now = Date.now();
    const stamps = (this.createLog.get(actorId) ?? []).filter((t) => now - t < CREATE_WINDOW_MS);
    if (stamps.length >= CREATE_LIMIT) {
      throw new HttpException(
        "Invitation limit reached. Try again later.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    stamps.push(now);
    this.createLog.set(actorId, stamps);
  }

  private async writeAudit(
    actorId: string,
    action: string,
    invitationId: string,
    workspaceId: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        actorId,
        action,
        entity: "invitation",
        entityId: invitationId,
        workspaceId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  private async loadInvitation(workspaceId: string, invitationId: string) {
    const invitation = await prisma.invitation.findFirst({
      where: { id: invitationId, workspaceId },
    });
    if (!invitation) throw new NotFoundException("Invitation not found");
    return invitation;
  }

  /** Lazily expire a pending invitation whose TTL has passed. */
  private async expireIfNeeded(row: InvitationRow) {
    if (row.status === "PENDING" && row.expiresAt.getTime() < Date.now()) {
      await prisma.invitation.update({
        where: { id: row.id },
        data: { status: "EXPIRED" },
      });
      return { ...row, status: "EXPIRED" };
    }
    return row;
  }

  async createInvitation(
    actorId: string,
    workspaceId: string,
    input: CreateInvitationInput,
  ): Promise<CreateInvitationResult> {
    await this.authz.assertPermission(
      actorId,
      workspaceId,
      "member.invite",
      "invite members",
      input.teamId,
    );
    if (input.teamId) {
      const team = await prisma.team.findFirst({
        where: { id: input.teamId, workspaceId },
      });
      if (!team) throw new NotFoundException("Team not found");
    }
    this.checkCreateRateLimit(actorId);
    const email = input.email.toLowerCase();
    const existing = await prisma.invitation.findFirst({
      where: {
        workspaceId,
        email,
        status: "PENDING",
        ...(input.teamId ? { teamId: input.teamId } : { teamId: null }),
      },
    });
    if (existing) {
      throw new ConflictException(
        "A pending invitation for this email already exists. Resend it instead.",
      );
    }
    const token = newToken();
    const invitation = await prisma.invitation.create({
      data: {
        email,
        tokenHash: hashToken(token),
        role: input.role,
        projectIdsJson: JSON.stringify(input.projectIds),
        workspaceId,
        teamId: input.teamId ?? null,
        createdById: actorId,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });
    await this.writeAudit(actorId, "invitation.created", invitation.id, workspaceId, {
      email,
      role: input.role,
      teamId: input.teamId ?? null,
    });
    return { invitation: toInvitationDto(invitation), token };
  }

  async listInvitations(actorId: string, workspaceId: string): Promise<InvitationDto[]> {
    await this.authz.assertPermission(actorId, workspaceId, "member.invite", "view invitations");
    const rows = await prisma.invitation.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
    });
    const out: InvitationDto[] = [];
    for (const row of rows) out.push(toInvitationDto(await this.expireIfNeeded(row)));
    return out;
  }

  async resendInvitation(
    actorId: string,
    workspaceId: string,
    invitationId: string,
  ): Promise<CreateInvitationResult> {
    await this.authz.assertPermission(actorId, workspaceId, "member.invite", "resend invitations");
    const invitation = await this.loadInvitation(workspaceId, invitationId);
    const live = await this.expireIfNeeded(invitation);
    if (live.status !== "PENDING") {
      throw new ConflictException("Only pending invitations can be resent");
    }
    const token = newToken();
    const updated = await prisma.invitation.update({
      where: { id: invitationId },
      data: {
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });
    await this.writeAudit(actorId, "invitation.resent", invitationId, workspaceId, {
      email: updated.email,
    });
    return { invitation: toInvitationDto(updated), token };
  }

  async revokeInvitation(
    actorId: string,
    workspaceId: string,
    invitationId: string,
  ): Promise<InvitationDto> {
    await this.authz.assertPermission(actorId, workspaceId, "member.invite", "revoke invitations");
    const invitation = await this.loadInvitation(workspaceId, invitationId);
    const live = await this.expireIfNeeded(invitation);
    if (live.status !== "PENDING") {
      throw new ConflictException("Only pending invitations can be revoked");
    }
    const updated = await prisma.invitation.update({
      where: { id: invitationId },
      data: { status: "REVOKED" },
    });
    await this.writeAudit(actorId, "invitation.revoked", invitationId, workspaceId, {
      email: updated.email,
    });
    return toInvitationDto(updated);
  }

  private async loadByToken(token: string) {
    const invitation = await prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!invitation) throw new NotFoundException("Invitation not found");
    return this.expireIfNeeded(invitation);
  }

  private async assertEmailMatches(actorId: string, invitation: InvitationRow) {
    const user = await prisma.user.findUnique({ where: { id: actorId } });
    if (!user) throw new NotFoundException("User not found");
    if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new ForbiddenException(
        "This invitation was sent to a different email address. Sign in with the invited email.",
      );
    }
    return user;
  }

  async previewInvitation(token: string) {
    const invitation = await this.loadByToken(token);
    const workspace = await prisma.workspace.findUnique({
      where: { id: invitation.workspaceId },
      select: { name: true },
    });
    return {
      email: invitation.email,
      role: invitation.role as CollaborationRole,
      workspaceId: invitation.workspaceId,
      workspaceName: workspace?.name ?? null,
      teamId: invitation.teamId,
      status: invitation.status as InvitationStatus,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async acceptInvitation(actorId: string, token: string): Promise<AcceptInvitationResult> {
    const invitation = await this.loadByToken(token);
    if (invitation.status === "EXPIRED") {
      throw new BadRequestException("This invitation has expired");
    }
    if (invitation.status !== "PENDING") {
      throw new ConflictException(
        `This invitation is no longer pending (status: ${invitation.status})`,
      );
    }
    const user = await this.assertEmailMatches(actorId, invitation);
    const role = invitation.role as CollaborationRole;
    const workspaceRole = workspaceRoleFor(role);
    await prisma.$transaction(async (tx) => {
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      });
      await tx.membership.upsert({
        where: {
          userId_workspaceId: { userId: user.id, workspaceId: invitation.workspaceId },
        },
        update: { role: workspaceRole },
        create: { userId: user.id, workspaceId: invitation.workspaceId, role: workspaceRole },
      });
      if (invitation.teamId) {
        await tx.teamMembership.upsert({
          where: { userId_teamId: { userId: user.id, teamId: invitation.teamId } },
          update: { role, status: "ACTIVE" },
          create: { userId: user.id, teamId: invitation.teamId, role },
        });
      }
    });
    await this.writeAudit(actorId, "invitation.accepted", invitation.id, invitation.workspaceId, {
      email: invitation.email,
      role,
      teamId: invitation.teamId,
    });
    return {
      workspaceId: invitation.workspaceId,
      teamId: invitation.teamId,
      role,
      workspaceRole,
    };
  }

  async declineInvitation(actorId: string, token: string): Promise<InvitationDto> {
    const invitation = await this.loadByToken(token);
    if (invitation.status !== "PENDING") {
      throw new ConflictException(
        `This invitation is no longer pending (status: ${invitation.status})`,
      );
    }
    await this.assertEmailMatches(actorId, invitation);
    const updated = await prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: "DECLINED" },
    });
    await this.writeAudit(actorId, "invitation.declined", invitation.id, invitation.workspaceId, {
      email: invitation.email,
    });
    return toInvitationDto(updated);
  }
}
