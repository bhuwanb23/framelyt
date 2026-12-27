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
  commentTargetTypeSchema,
  createCommentSchema,
  updateCommentSchema,
  type CommentDto,
  type CommentTargetType,
  type CreateCollaborationCommentInput,
  type UpdateCommentInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RealtimeService } from "./realtime.service.js";
import { processMentions } from "./mentions.service.js";

// Stage 3.15.11: unified collaboration comments — polymorphic targets
// (artifact family / product entities / tasks / projects), threading,
// anchors, resolve/reopen, soft edit/delete. Per-domain comment APIs
// (DocumentComment, CanvasComment, ...) are untouched; this model is
// the cross-artifact discussion layer used by the collaboration panel.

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

interface CommentRow {
  id: string;
  workspaceId: string;
  projectId: string | null;
  targetType: string;
  targetId: string;
  anchorId: string | null;
  parentId: string | null;
  authorId: string;
  body: string;
  sourceRefsJson: string;
  resolvedAt: Date | null;
  resolvedById: string | null;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function parseSourceRefs(json: string): CommentDto["sourceRefs"] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? (v as CommentDto["sourceRefs"]) : [];
  } catch {
    return [];
  }
}

function toCommentDto(row: CommentRow, targetMissing = false): CommentDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    targetType: row.targetType as CommentTargetType,
    targetId: row.targetId,
    anchorId: row.anchorId,
    parentId: row.parentId,
    authorId: row.authorId,
    body: row.deletedAt ? "" : row.body,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    sourceRefs: parseSourceRefs(row.sourceRefsJson),
    targetMissing,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function writeCommentAudit(
  actorId: string,
  action: string,
  commentId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "collaboration_comment",
      entityId: commentId,
      workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class CommentsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Optional() @Inject(RealtimeService) private readonly realtime?: RealtimeService,
  ) {}

  /** Resolve a polymorphic target to its workspace/project scope. */
  /** Stage 3.15.19: active resource-scoped guest grant check. */
  private async hasGuestAccess(
    userId: string,
    workspaceId: string,
    targetType: CommentTargetType,
    targetId: string,
    need: "READ" | "COMMENT",
  ): Promise<boolean> {
    const rows = await prisma.guestAccess.findMany({
      where: { userId, workspaceId, revokedAt: null, targetId },
    });
    const now = Date.now();
    return rows.some(
      (g) =>
        (g.targetType === targetType ||
          g.targetType === "ARTIFACT" ||
          g.targetType === "PROJECT") &&
        (!g.expiresAt || g.expiresAt.getTime() > now) &&
        (need === "READ" || g.access === "COMMENT"),
    );
  }

  /** Stage 3.15.22: map any tab record id to a comment/review targetType. */
  async resolveTargetType(
    userId: string,
    workspaceId: string,
    targetId: string,
  ): Promise<{ targetType: CommentTargetType; targetId: string }> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const artifact = await prisma.artifact.findUnique({
      where: { id: targetId },
      select: { project: { select: { workspaceId: true } } },
    });
    if (artifact && artifact.project.workspaceId === workspaceId) {
      return { targetType: "ARTIFACT", targetId };
    }
    const entity = await prisma.productEntity.findUnique({
      where: { id: targetId },
      select: { workspaceId: true, type: true },
    });
    if (entity && entity.workspaceId === workspaceId) {
      const mapped: Record<string, CommentTargetType> = {
        REQUIREMENT: "REQUIREMENT",
        DECISION: "DECISION",
      };
      const targetType = mapped[entity.type];
      if (targetType) return { targetType, targetId };
    }
    const task = await prisma.task.findUnique({
      where: { id: targetId },
      select: { workspaceId: true },
    });
    if (task && task.workspaceId === workspaceId) return { targetType: "TASK", targetId };
    const project = await prisma.project.findUnique({
      where: { id: targetId },
      select: { workspaceId: true },
    });
    if (project && project.workspaceId === workspaceId) return { targetType: "PROJECT", targetId };
    throw new NotFoundException("Target not found in this workspace");
  }

  private async resolveTarget(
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
    // Stage 3.14.22: analytics analyses/dashboards resolve via project.
    if (targetType === "ANALYSIS" || targetType === "DASHBOARD") {
      const row =
        targetType === "ANALYSIS"
          ? await prisma.analyticsAnalysis.findUnique({
              where: { id: targetId },
              select: { projectId: true },
            })
          : await prisma.analyticsDashboard.findUnique({
              where: { id: targetId },
              select: { projectId: true },
            });
      if (!row) return null;
      const p = await prisma.project.findUnique({
        where: { id: row.projectId },
        select: { workspaceId: true },
      });
      return p ? { workspaceId: p.workspaceId, projectId: row.projectId } : null;
    }
    // Artifact family: DOCUMENT / DOCUMENT_BLOCK / CANVAS_ELEMENT /
    // RESEARCH_FINDING / PRESENTATION / ANALYTICS_REPORT / ARTIFACT —
    // targetId is the artifact id (anchors carry block/element ids).
    const a = await prisma.artifact.findUnique({
      where: { id: targetId },
      select: { projectId: true, project: { select: { workspaceId: true } } },
    });
    return a ? { workspaceId: a.project.workspaceId, projectId: a.projectId } : null;
  }

  private broadcastCommentEvent(
    targetType: CommentTargetType,
    targetId: string,
    payload: Record<string, unknown>,
    workspaceId?: string,
  ): void {
    try {
      if (ARTIFACT_TARGET_TYPES.has(targetType)) {
        this.realtime?.broadcastToRoom(`artifact:${targetId}`, "event", payload);
      } else if (workspaceId) {
        // Stage 3.15.22: entity/task/project targets have no artifact
        // room; live-update subscribers listen on the workspace room
        // and filter by payload.targetId.
        this.realtime?.broadcastToRoom(`workspace:${workspaceId}`, "event", payload);
      }
    } catch {
      // Realtime fan-out is best-effort; the comment is already stored.
    }
  }

  async createComment(
    userId: string,
    workspaceId: string,
    rawInput: CreateCollaborationCommentInput,
  ): Promise<CommentDto> {
    const input = createCommentSchema.parse(rawInput);
    // Stage 3.15.19: guest memberships have roleRank 0 (no general
    // workspace access); they enter only via a resource-scoped grant.
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
      select: { role: true },
    });
    if (membership?.role === "guest") {
      const granted = await this.hasGuestAccess(
        userId,
        workspaceId,
        input.targetType,
        input.targetId,
        "COMMENT",
      );
      if (!granted) {
        throw new ForbiddenException("Guests can comment only on resources shared with them");
      }
    } else {
      await this.authz.assertWorkspaceAccess(userId, workspaceId);
      const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
      if (effective === "viewer" || effective === "guest") {
        throw new ForbiddenException("Your role cannot comment in this workspace");
      }
    }
    const target = await this.resolveTarget(input.targetType, input.targetId);
    if (!target || target.workspaceId !== workspaceId) {
      throw new NotFoundException("Comment target not found");
    }
    if (input.parentId) {
      const parent = await prisma.collaborationComment.findUnique({
        where: { id: input.parentId },
      });
      if (
        !parent ||
        parent.workspaceId !== workspaceId ||
        parent.targetType !== input.targetType ||
        parent.targetId !== input.targetId
      ) {
        throw new BadRequestException("Parent comment does not belong to this target");
      }
    }
    const row = await prisma.collaborationComment.create({
      data: {
        workspaceId,
        projectId: target.projectId,
        targetType: input.targetType,
        targetId: input.targetId,
        anchorId: input.anchorId ?? null,
        parentId: input.parentId ?? null,
        authorId: userId,
        body: input.body,
        sourceRefsJson: JSON.stringify(input.sourceRefs),
      },
    });
    await writeCommentAudit(userId, "comment.created", row.id, workspaceId, {
      targetType: input.targetType,
      targetId: input.targetId,
    });
    // Stage 3.15.12: @userId tokens → Mention rows + notifications
    // (members only). Best-effort: never fail a stored comment.
    try {
      await processMentions({
        authorId: userId,
        workspaceId,
        projectId: row.projectId,
        text: row.body,
        commentId: row.id,
        notifyTitle: "You were mentioned in a comment",
      });
    } catch {
      // Mention fan-out is best-effort; the comment itself is stored.
    }
    this.broadcastCommentEvent(
      input.targetType,
      input.targetId,
      {
        type: "comment.created",
        commentId: row.id,
        targetType: input.targetType,
        targetId: input.targetId,
      },
      workspaceId,
    );
    return toCommentDto(row);
  }

  async listComments(
    userId: string,
    workspaceId: string,
    targetTypeRaw: string,
    targetId: string,
  ): Promise<CommentDto[]> {
    const parsed = commentTargetTypeSchema.safeParse(targetTypeRaw);
    if (!parsed.success) throw new BadRequestException("Invalid targetType");
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
      select: { role: true },
    });
    if (membership?.role === "guest") {
      // Stage 3.15.19: guests see comments only on granted resources.
      const granted = await this.hasGuestAccess(userId, workspaceId, parsed.data, targetId, "READ");
      if (!granted) throw new NotFoundException("Comment target not found");
    } else {
      await this.authz.assertWorkspaceAccess(userId, workspaceId);
    }
    const rows = await prisma.collaborationComment.findMany({
      where: { workspaceId, targetType: parsed.data, targetId },
      orderBy: { createdAt: "asc" },
    });
    const target = await this.resolveTarget(parsed.data, targetId);
    const targetMissing = target === null || target.workspaceId !== workspaceId;
    return rows.map((r) => toCommentDto(r, targetMissing));
  }

  private async loadScoped(commentId: string, workspaceId: string): Promise<CommentRow> {
    const row = await prisma.collaborationComment.findUnique({ where: { id: commentId } });
    if (!row || row.workspaceId !== workspaceId) {
      throw new NotFoundException("Comment not found");
    }
    return row;
  }

  async updateComment(
    userId: string,
    workspaceId: string,
    commentId: string,
    rawInput: UpdateCommentInput,
  ): Promise<CommentDto> {
    const input = updateCommentSchema.parse(rawInput);
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await this.loadScoped(commentId, workspaceId);
    if (row.deletedAt) throw new BadRequestException("Cannot modify a deleted comment");

    const isAuthor = row.authorId === userId;
    if (input.body !== undefined && !isAuthor) {
      throw new ForbiddenException("Only the author can edit a comment");
    }
    if (input.resolved !== undefined && !isAuthor) {
      const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
      if (collaborationRoleRank(effective) < collaborationRoleRank("editor")) {
        throw new ForbiddenException("Only the author or editors can resolve comments");
      }
    }

    const updated = await prisma.collaborationComment.update({
      where: { id: commentId },
      data: {
        ...(input.body !== undefined ? { body: input.body, editedAt: new Date() } : {}),
        ...(input.resolved !== undefined
          ? {
              resolvedAt: input.resolved ? new Date() : null,
              resolvedById: input.resolved ? userId : null,
            }
          : {}),
      },
    });
    await writeCommentAudit(userId, "comment.updated", commentId, workspaceId, {
      edited: input.body !== undefined,
      resolved: input.resolved,
    });
    if (input.resolved !== undefined) {
      this.broadcastCommentEvent(
        updated.targetType as CommentTargetType,
        updated.targetId,
        {
          type: input.resolved ? "comment.resolved" : "comment.reopened",
          commentId: updated.id,
          targetType: updated.targetType,
          targetId: updated.targetId,
        },
        workspaceId,
      );
    }
    const target = await this.resolveTarget(
      updated.targetType as CommentTargetType,
      updated.targetId,
    );
    return toCommentDto(updated, target === null);
  }

  async deleteComment(userId: string, workspaceId: string, commentId: string): Promise<CommentDto> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await this.loadScoped(commentId, workspaceId);
    if (row.authorId !== userId) {
      const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
      if (effective !== "owner" && effective !== "admin") {
        throw new ForbiddenException("Only the author or workspace admins can delete comments");
      }
    }
    if (row.deletedAt) return toCommentDto(row);
    const updated = await prisma.collaborationComment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() },
    });
    await writeCommentAudit(userId, "comment.deleted", commentId, workspaceId, {});
    return toCommentDto(updated);
  }
}
