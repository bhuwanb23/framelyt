import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  extractMentionHandles,
  type CreateDecisionCommentInput,
  type DecisionComment,
  type UpdateDecisionCommentInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { TasksService } from "../tasks/tasks.service.js";
import { notifyDecisionUsers } from "./decisions-notify.js";

/**
 * Stage 3.11.21 (part 1): decision comments with @mentions.
 * Handles resolve against workspace membership (user id, full
 * email, or email local-part); resolved ids persist on the comment
 * and drive "decision.mentioned" notifications. Decision owner and
 * assigned reviewer also receive "decision.commented".
 */

function parsePayload(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function parseIds(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface CommentRow {
  id: string;
  decisionId: string;
  authorId: string;
  body: string;
  mentionsJson: string;
  createdAt: Date;
  updatedAt: Date;
}

function toDto(row: CommentRow): DecisionComment {
  return {
    id: row.id,
    decisionId: row.decisionId,
    authorId: row.authorId,
    body: row.body,
    mentions: parseIds(row.mentionsJson),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class DecisionsCommentsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  private async loadDecision(decisionId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: decisionId } });
    if (!row || row.type !== "DECISION") throw new NotFoundException("Decision not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "comment on decisions");
    return { row, project };
  }

  private async resolveMentions(
    workspaceId: string,
    body: string,
    authorId: string,
  ): Promise<string[]> {
    const handles = extractMentionHandles(body);
    if (handles.length === 0) return [];
    const members = await prisma.membership.findMany({
      where: { workspaceId },
      select: { userId: true, user: { select: { email: true } } },
    });
    const wanted = new Set(handles.map((h) => h.toLowerCase()));
    const resolved = new Set<string>();
    for (const m of members) {
      const email = m.user.email.toLowerCase();
      const local = email.split("@")[0] ?? "";
      if (m.userId === authorId) continue;
      if (wanted.has(m.userId.toLowerCase()) || wanted.has(email) || wanted.has(local)) {
        resolved.add(m.userId);
      }
    }
    return [...resolved];
  }

  async createComment(
    userId: string,
    decisionId: string,
    input: CreateDecisionCommentInput,
  ): Promise<DecisionComment> {
    const { row, project } = await this.loadDecision(decisionId, userId, true);
    const mentions = await this.resolveMentions(project.workspaceId, input.body, userId);
    const created = await prisma.decisionComment.create({
      data: {
        decisionId,
        projectId: row.projectId,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(mentions),
      },
    });
    const payload = parsePayload(row.payloadJson);
    const ownerId = typeof payload.ownerId === "string" ? payload.ownerId : row.createdBy;
    const reviewerId = typeof payload.reviewerId === "string" ? payload.reviewerId : null;
    const key = typeof payload.decisionKey === "string" ? payload.decisionKey : "decision";
    await notifyDecisionUsers(this.tasks, {
      workspaceId: project.workspaceId,
      projectId: row.projectId,
      recipients: mentions,
      kind: "decision.mentioned",
      title: `You were mentioned on ${key}`,
      body: input.body.slice(0, 300),
      entityKind: "decision",
      entityId: decisionId,
      actorId: userId,
    });
    await notifyDecisionUsers(this.tasks, {
      workspaceId: project.workspaceId,
      projectId: row.projectId,
      recipients: [ownerId, reviewerId],
      kind: "decision.commented",
      title: `New comment on ${key}`,
      body: input.body.slice(0, 300),
      entityKind: "decision",
      entityId: decisionId,
      actorId: userId,
    });
    return toDto(created);
  }

  async listComments(userId: string, decisionId: string): Promise<DecisionComment[]> {
    await this.loadDecision(decisionId, userId, false);
    const rows = await prisma.decisionComment.findMany({
      where: { decisionId },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    return rows.map(toDto);
  }

  private async loadOwnComment(userId: string, decisionId: string, commentId: string) {
    await this.loadDecision(decisionId, userId, false);
    const row = await prisma.decisionComment.findUnique({ where: { id: commentId } });
    if (!row || row.decisionId !== decisionId) {
      throw new NotFoundException("Comment not found");
    }
    if (row.authorId !== userId) {
      throw new ForbiddenException("Only the comment author can modify it");
    }
    return row;
  }

  async updateComment(
    userId: string,
    decisionId: string,
    commentId: string,
    input: UpdateDecisionCommentInput,
  ): Promise<DecisionComment> {
    const existing = await this.loadOwnComment(userId, decisionId, commentId);
    const { project } = await this.loadDecision(decisionId, userId, false);
    const mentions = await this.resolveMentions(project.workspaceId, input.body, userId);
    const updated = await prisma.decisionComment.update({
      where: { id: commentId },
      data: { body: input.body, mentionsJson: JSON.stringify(mentions) },
    });
    void existing;
    return toDto(updated);
  }

  async deleteComment(
    userId: string,
    decisionId: string,
    commentId: string,
  ): Promise<{ deleted: true }> {
    await this.loadOwnComment(userId, decisionId, commentId);
    await prisma.decisionComment.delete({ where: { id: commentId } });
    return { deleted: true };
  }
}
