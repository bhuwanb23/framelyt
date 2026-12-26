import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  collaborationRoleForWorkspaceRole,
  parseMentions,
  type CollaborationRole,
  type MentionDto,
  type MemberSuggestionDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { notifyUsers } from "./notifications.service.js";

// Stage 3.15.12: @mentions & assignments.
//
// Format reuses the tasks convention: `@userId` tokens in body text
// (shared parseMentions). Only workspace members can be mentioned —
// non-member ids are silently dropped (no existence leak, no
// notification to outsiders). Each valid mention writes a Mention row
// plus a Notification (kind "comment.mentioned") for delivery.

export interface ProcessMentionsArgs {
  authorId: string;
  workspaceId: string;
  projectId: string | null;
  text: string;
  commentId?: string | null;
  taskId?: string | null;
  notifyTitle: string;
}

/** Parse + validate + record mentions. Returns mentioned member ids. */
export async function processMentions(args: ProcessMentionsArgs): Promise<string[]> {
  const ids = parseMentions(args.text).filter((id) => id !== args.authorId);
  if (ids.length === 0) return [];
  const members = await prisma.membership.findMany({
    where: { workspaceId: args.workspaceId, userId: { in: ids } },
    select: { userId: true },
  });
  const memberIds = members.map((m) => m.userId);
  if (memberIds.length === 0) return [];
  await prisma.mention.createMany({
    data: memberIds.map((userId) => ({
      workspaceId: args.workspaceId,
      commentId: args.commentId ?? null,
      taskId: args.taskId ?? null,
      mentionedUserId: userId,
      mentionedById: args.authorId,
    })),
  });
  if (args.projectId) {
    // Stage 3.15.15: route through the notification engine for dedupe,
    // mute prefs, and quiet-hours deferral.
    await notifyUsers({
      userIds: memberIds,
      workspaceId: args.workspaceId,
      projectId: args.projectId,
      kind: "comment.mentioned",
      title: args.notifyTitle,
      body: args.text.slice(0, 200),
      entityKind: args.taskId ? "task" : "collaboration_comment",
      entityId: args.taskId ?? args.commentId ?? "",
      actorId: args.authorId,
    });
  }
  return memberIds;
}

interface MentionRow {
  id: string;
  commentId: string | null;
  taskId: string | null;
  mentionedUserId: string;
  mentionedById: string;
  createdAt: Date;
}

function toMentionDto(row: MentionRow): MentionDto {
  return {
    id: row.id,
    commentId: row.commentId,
    taskId: row.taskId,
    mentionedUserId: row.mentionedUserId,
    mentionedById: row.mentionedById,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class MentionsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  /** Permission-aware member suggestions for the @mention composer. */
  async suggestions(
    userId: string,
    workspaceId: string,
    query: string,
  ): Promise<MemberSuggestionDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const q = query.trim().toLowerCase();
    const rows = await prisma.membership.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true } } },
      take: 100,
    });
    return rows
      .filter(
        (r) =>
          !q || r.user.name.toLowerCase().includes(q) || r.user.email.toLowerCase().includes(q),
      )
      .slice(0, 8)
      .map((r) => ({
        userId: r.user.id,
        name: r.user.name,
        email: r.user.email,
        role: collaborationRoleForWorkspaceRole(r.role) as CollaborationRole,
      }));
  }

  /** The signed-in user's mention history in a workspace. */
  async listMine(userId: string, workspaceId: string, unreadOnly: boolean): Promise<MentionDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const rows = await prisma.mention.findMany({
      where: {
        workspaceId,
        mentionedUserId: userId,
        ...(unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map(toMentionDto);
  }

  /** Mark one of my mentions read (404 when it isn't mine). */
  async markRead(userId: string, workspaceId: string, mentionId: string): Promise<MentionDto> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await prisma.mention.findFirst({
      where: { id: mentionId, workspaceId, mentionedUserId: userId },
    });
    if (!row) throw new NotFoundException("Mention not found");
    const updated = await prisma.mention.update({
      where: { id: mentionId },
      data: { readAt: row.readAt ?? new Date() },
    });
    return toMentionDto(updated);
  }
}
