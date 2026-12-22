import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateRequirementCommentInput,
  RequirementActivityEntry,
  RequirementCommentDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsService } from "./requirements.service.js";

function mentionsOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
    } catch {
      return [];
    }
  }
  return [];
}

function toCommentDto(row: {
  id: string;
  entityId: string;
  projectId: string;
  parentId: string | null;
  authorId: string;
  body: string;
  mentions: unknown;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): RequirementCommentDto {
  return {
    id: row.id,
    requirementId: row.entityId,
    projectId: row.projectId,
    parentId: row.parentId,
    authorId: row.authorId,
    body: row.body,
    mentions: mentionsOf(row.mentions).slice(0, 20),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Stage 3.8.20 comments (async threads with stored mentions — no
 * notification delivery exists yet, same deferral as 3.4/3.7) and the
 * unified activity timeline composed from revisions, reviews, comments,
 * and audit events.
 */
@Injectable()
export class CommentsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  private async loadRequirement(userId: string, entityId: string) {
    return this.requirements.getRequirement(userId, entityId);
  }

  async createComment(
    userId: string,
    entityId: string,
    input: CreateRequirementCommentInput,
  ): Promise<RequirementCommentDto> {
    const req = await this.loadRequirement(userId, entityId);
    const { role } = await this.authz.assertProjectAccess(userId, req.projectId);
    this.authz.assertRole(role, "member", "comment on requirements");
    if (input.parentId) {
      const parent = await prisma.requirementComment.findUnique({
        where: { id: input.parentId },
      });
      if (!parent || parent.entityId !== entityId) {
        throw new NotFoundException("Parent comment not found on this requirement");
      }
    }
    const fromBody = [...input.body.matchAll(/@([A-Za-z0-9_-]{1,64})/g)].map((m) => m[1]!);
    const mentions = [...new Set([...(input.mentionUserIds ?? []), ...fromBody])].slice(0, 20);
    const row = await prisma.requirementComment.create({
      data: {
        entityId,
        projectId: req.projectId,
        parentId: input.parentId ?? null,
        authorId: userId,
        body: input.body,
        mentions: JSON.stringify(mentions),
      },
    });
    return toCommentDto(row);
  }

  async listComments(userId: string, entityId: string): Promise<RequirementCommentDto[]> {
    await this.loadRequirement(userId, entityId);
    const rows = await prisma.requirementComment.findMany({
      where: { entityId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map(toCommentDto);
  }

  async resolveComment(
    userId: string,
    entityId: string,
    commentId: string,
  ): Promise<RequirementCommentDto> {
    const req = await this.loadRequirement(userId, entityId);
    const { role } = await this.authz.assertProjectAccess(userId, req.projectId);
    this.authz.assertRole(role, "member", "resolve requirement comments");
    const row = await prisma.requirementComment.findUnique({ where: { id: commentId } });
    if (!row || row.entityId !== entityId) {
      throw new NotFoundException("Comment not found on this requirement");
    }
    if (row.resolvedAt) return toCommentDto(row); // idempotent
    const updated = await prisma.requirementComment.update({
      where: { id: commentId },
      data: { resolvedAt: new Date() },
    });
    return toCommentDto(updated);
  }

  async getActivity(userId: string, entityId: string): Promise<RequirementActivityEntry[]> {
    await this.loadRequirement(userId, entityId);
    const [revisions, reviews, comments, audits] = await Promise.all([
      prisma.requirementRevision.findMany({
        where: { entityId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.requirementReview.findMany({
        where: { entityId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.requirementComment.findMany({
        where: { entityId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.auditEvent.findMany({
        where: { entityId, entity: "requirement" },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
    const entries: RequirementActivityEntry[] = [
      ...revisions.map((r) => ({
        kind: "REVISION" as const,
        at: r.createdAt.toISOString(),
        actorId: r.createdById,
        summary: `v${r.version} — ${r.changeReason ?? "updated"}`,
        refId: r.id,
      })),
      ...reviews.map((r) => ({
        kind: "REVIEW" as const,
        at: r.createdAt.toISOString(),
        actorId: r.createdById,
        summary: `${r.action}${r.rationale ? ` — ${r.rationale}` : ""}`,
        refId: r.id,
      })),
      ...comments.map((c) => ({
        kind: "COMMENT" as const,
        at: c.createdAt.toISOString(),
        actorId: c.authorId,
        summary: `Comment: ${c.body.slice(0, 120)}`,
        refId: c.id,
      })),
      ...audits.map((a) => ({
        kind: "AUDIT" as const,
        at: a.createdAt.toISOString(),
        actorId: a.actorId,
        summary: a.action,
        refId: a.id,
      })),
    ];
    return entries.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 100);
  }
}
