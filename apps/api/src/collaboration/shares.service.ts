import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  createGuestAccessSchema,
  createShareLinkSchema,
  type CommentTargetType,
  type CreateGuestAccessInput,
  type CreateShareLinkInput,
  type GuestAccessDto,
  type ShareLinkDto,
  type SharedResourceDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.19: guest access & external sharing. Two models:
//  - Share LINKS: hashed 256-bit tokens, read-only, expiring +
//    revocable; the plaintext token is returned exactly once.
//  - Guest ACCOUNTS: existing users granted resource-scoped READ or
//    COMMENT access (GuestAccess rows) plus a base "guest" workspace
//    membership; CommentsService/RealtimeService enforce the scope.
// Every public-link acceptance writes an AccessLog row.

const ARTIFACT_TARGET_TYPES: ReadonlySet<CommentTargetType> = new Set([
  "DOCUMENT",
  "DOCUMENT_BLOCK",
  "CANVAS_ELEMENT",
  "RESEARCH_FINDING",
  "PRESENTATION",
  "ANALYTICS_REPORT",
  "ARTIFACT",
]);
const ENTITY_TARGET_TYPES: ReadonlySet<CommentTargetType> = new Set([
  "REQUIREMENT",
  "DECISION",
  "ROADMAP_ITEM",
]);

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function writeShareAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "share",
      entityId,
      workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

async function resolveTargetWorkspace(
  targetType: CommentTargetType,
  targetId: string,
): Promise<{ workspaceId: string; projectId: string | null } | null> {
  if (targetType === "TASK") {
    const t = await prisma.task.findUnique({
      where: { id: targetId },
      select: { workspaceId: true, projectId: true },
    });
    return t;
  }
  if (ENTITY_TARGET_TYPES.has(targetType)) {
    const e = await prisma.productEntity.findUnique({
      where: { id: targetId },
      select: { workspaceId: true, projectId: true },
    });
    return e;
  }
  if (targetType === "PROJECT") {
    const p = await prisma.project.findUnique({
      where: { id: targetId },
      select: { id: true, workspaceId: true },
    });
    return p ? { workspaceId: p.workspaceId, projectId: p.id } : null;
  }
  const a = await prisma.artifact.findUnique({
    where: { id: targetId },
    select: { projectId: true, project: { select: { workspaceId: true } } },
  });
  return a ? { workspaceId: a.project.workspaceId, projectId: a.projectId } : null;
}

@Injectable()
export class SharesService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async assertShareManager(userId: string, workspaceId: string): Promise<void> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
    if (effective === "viewer" || effective === "guest" || effective === "reviewer") {
      throw new ForbiddenException("Your role cannot manage sharing in this workspace");
    }
  }

  async createShareLink(
    userId: string,
    workspaceId: string,
    rawInput: CreateShareLinkInput,
  ): Promise<{ share: ShareLinkDto; token: string }> {
    const input = createShareLinkSchema.parse(rawInput);
    await this.assertShareManager(userId, workspaceId);
    const target = await resolveTargetWorkspace(input.targetType, input.targetId);
    if (!target || target.workspaceId !== workspaceId) {
      throw new NotFoundException("Share target not found");
    }
    const token = randomBytes(32).toString("base64url");
    const row = await prisma.shareLink.create({
      data: {
        workspaceId,
        projectId: target.projectId,
        targetType: input.targetType,
        targetId: input.targetId,
        tokenHash: hashToken(token),
        access: "READ",
        expiresAt: input.expiresInDays
          ? new Date(Date.now() + input.expiresInDays * 86400000)
          : null,
        createdById: userId,
      },
    });
    await writeShareAudit(userId, "share.created", row.id, workspaceId, {
      targetType: row.targetType,
      targetId: row.targetId,
    });
    return { share: toShareDto(row), token };
  }

  async listShareLinks(userId: string, workspaceId: string): Promise<ShareLinkDto[]> {
    await this.assertShareManager(userId, workspaceId);
    const rows = await prisma.shareLink.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toShareDto);
  }

  async revokeShareLink(
    userId: string,
    workspaceId: string,
    shareId: string,
  ): Promise<ShareLinkDto> {
    await this.assertShareManager(userId, workspaceId);
    const row = await prisma.shareLink.findUnique({ where: { id: shareId } });
    if (!row || row.workspaceId !== workspaceId)
      throw new NotFoundException("Share link not found");
    const updated = row.revokedAt
      ? row
      : await prisma.shareLink.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    await writeShareAudit(userId, "share.revoked", row.id, workspaceId, {});
    return toShareDto(updated);
  }

  async createGuestAccess(
    userId: string,
    workspaceId: string,
    rawInput: CreateGuestAccessInput,
  ): Promise<GuestAccessDto> {
    const input = createGuestAccessSchema.parse(rawInput);
    await this.assertShareManager(userId, workspaceId);
    const target = await resolveTargetWorkspace(input.targetType, input.targetId);
    if (!target || target.workspaceId !== workspaceId) {
      throw new NotFoundException("Guest target not found");
    }
    const guest = await prisma.user.findUnique({ where: { id: input.userId } });
    if (!guest) throw new BadRequestException("Guest user not found");
    // Base layer: ensure a guest-role membership exists so workspace
    // access checks pass; resource scope lives on the GuestAccess row.
    const existing = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: input.userId, workspaceId } },
    });
    if (!existing) {
      await prisma.membership.create({
        data: { userId: input.userId, workspaceId, role: "guest" },
      });
    }
    const row = await prisma.guestAccess.upsert({
      where: {
        userId_targetType_targetId: {
          userId: input.userId,
          targetType: input.targetType,
          targetId: input.targetId,
        },
      },
      create: {
        workspaceId,
        userId: input.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        access: input.access,
        invitedById: userId,
        expiresAt: input.expiresInDays
          ? new Date(Date.now() + input.expiresInDays * 86400000)
          : null,
      },
      update: {
        access: input.access,
        revokedAt: null,
        expiresAt: input.expiresInDays
          ? new Date(Date.now() + input.expiresInDays * 86400000)
          : null,
      },
    });
    await writeShareAudit(userId, "guest.invited", row.id, workspaceId, {
      guestUserId: input.userId,
      targetId: input.targetId,
      access: input.access,
    });
    return toGuestDto(row);
  }

  async listGuestAccesses(userId: string, workspaceId: string): Promise<GuestAccessDto[]> {
    await this.assertShareManager(userId, workspaceId);
    const rows = await prisma.guestAccess.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toGuestDto);
  }

  async revokeGuestAccess(
    userId: string,
    workspaceId: string,
    accessId: string,
  ): Promise<GuestAccessDto> {
    await this.assertShareManager(userId, workspaceId);
    const row = await prisma.guestAccess.findUnique({ where: { id: accessId } });
    if (!row || row.workspaceId !== workspaceId)
      throw new NotFoundException("Guest access not found");
    const updated = row.revokedAt
      ? row
      : await prisma.guestAccess.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    await writeShareAudit(userId, "guest.revoked", row.id, workspaceId, {
      guestUserId: row.userId,
    });
    return toGuestDto(updated);
  }

  /** Public, unauthenticated read of a shared resource by token. */
  async previewByToken(
    token: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<SharedResourceDto> {
    const row = await prisma.shareLink.findUnique({ where: { tokenHash: hashToken(token) } });
    const invalid =
      !row || row.revokedAt || (row.expiresAt && row.expiresAt.getTime() < Date.now());
    if (invalid || !row) throw new NotFoundException("Shared resource not found");
    await prisma.accessLog.create({
      data: {
        workspaceId: row.workspaceId,
        shareLinkId: row.id,
        actorKind: "LINK",
        targetType: row.targetType,
        targetId: row.targetId,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });
    const targetType = row.targetType as CommentTargetType;
    if (ARTIFACT_TARGET_TYPES.has(targetType)) {
      const artifact = await prisma.artifact.findUnique({ where: { id: row.targetId } });
      if (!artifact) throw new NotFoundException("Shared resource not found");
      const revision = await prisma.artifactRevision.findFirst({
        where: { artifactId: artifact.id },
        orderBy: { version: "desc" },
        select: { content: true },
      });
      return {
        targetType,
        targetId: row.targetId,
        title: artifact.title,
        kind: artifact.type,
        content: revision?.content ?? null,
        access: "READ",
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      };
    }
    if (ENTITY_TARGET_TYPES.has(targetType) || targetType === "TASK") {
      const entity =
        targetType === "TASK"
          ? await prisma.task.findUnique({ where: { id: row.targetId } })
          : await prisma.productEntity.findUnique({ where: { id: row.targetId } });
      if (!entity) throw new NotFoundException("Shared resource not found");
      return {
        targetType,
        targetId: row.targetId,
        title: "title" in entity && typeof entity.title === "string" ? entity.title : row.targetId,
        kind: targetType,
        content:
          "description" in entity && typeof entity.description === "string"
            ? entity.description
            : null,
        access: "READ",
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      };
    }
    const project = await prisma.project.findUnique({ where: { id: row.targetId } });
    if (!project) throw new NotFoundException("Shared resource not found");
    return {
      targetType,
      targetId: row.targetId,
      title: project.name,
      kind: "PROJECT",
      content: project.description,
      access: "READ",
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    };
  }
}

function toShareDto(row: {
  id: string;
  workspaceId: string;
  projectId: string | null;
  targetType: string;
  targetId: string;
  access: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdById: string;
  createdAt: Date;
}): ShareLinkDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    targetType: row.targetType as CommentTargetType,
    targetId: row.targetId,
    access: row.access as ShareLinkDto["access"],
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

function toGuestDto(row: {
  id: string;
  workspaceId: string;
  userId: string;
  targetType: string;
  targetId: string;
  access: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}): GuestAccessDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    targetType: row.targetType as CommentTargetType,
    targetId: row.targetId,
    access: row.access as GuestAccessDto["access"],
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}
