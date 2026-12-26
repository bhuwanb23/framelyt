import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  extractMentionHandles,
  type CreatePresentationCommentInput,
  type PresentationActivityEntry,
  type PresentationComment,
  type ResolvePresentationCommentInput,
  type UpdatePresentationCommentInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  presentationPayloadOf,
  slidePayloadOf,
  type PresentationEntityRow,
} from "./presentations.mappers.js";

/**
 * Stage 3.13.19: presentation review comments.
 *
 * Mirrors DecisionsCommentsService: @handles resolve against
 * workspace membership (user id, full email, or email local-part;
 * author excluded) and only resolved member ids persist.
 * Anchors are validated against the live deck (slide must belong
 * to the deck; element must exist on that slide). Threads are
 * one level deep. Every mutation writes an audit event;
 * notifications ride the activity trail (task notifications are
 * a recorded deferral — see plan doc 204).
 */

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
  presentationId: string;
  slideId: string | null;
  elementId: string | null;
  authorId: string;
  body: string;
  mentionsJson: string;
  parentId: string | null;
  resolvedAt: Date | null;
  resolvedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function toDto(row: CommentRow): PresentationComment {
  return {
    id: row.id,
    presentationId: row.presentationId,
    slideId: row.slideId,
    elementId: row.elementId,
    authorId: row.authorId,
    body: row.body,
    mentions: parseIds(row.mentionsJson),
    parentId: row.parentId,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    resolvedById: row.resolvedById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class PresentationsCommentsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadDeck(deckId: string, userId: string, write: boolean) {
    const row = (await prisma.productEntity.findFirst({
      where: { id: deckId, type: "PRESENTATION" },
    })) as unknown as PresentationEntityRow | null;
    if (!row) throw new NotFoundException("Presentation not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "comment on presentations");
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

  private async audit(
    deckRow: PresentationEntityRow,
    actorId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "presentation",
        entityId: deckRow.id,
        workspaceId: deckRow.workspaceId,
        actorId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  async createComment(
    userId: string,
    deckId: string,
    input: CreatePresentationCommentInput,
  ): Promise<PresentationComment> {
    const { row: deckRow, project } = await this.loadDeck(deckId, userId, true);

    let slideId = input.slideId ?? null;
    let elementId = input.elementId ?? null;
    let parent: CommentRow | null = null;

    if (input.parentId) {
      const parentRow = await prisma.presentationComment.findUnique({
        where: { id: input.parentId },
      });
      if (!parentRow || parentRow.presentationId !== deckId) {
        throw new BadRequestException("Parent comment not found on this presentation");
      }
      if (parentRow.parentId !== null) {
        throw new BadRequestException("Replies cannot be nested deeper than one level");
      }
      parent = parentRow;
      slideId = slideId ?? parent.slideId;
      elementId = elementId ?? parent.elementId;
    }

    if (slideId !== null) {
      const deckPayload = presentationPayloadOf(deckRow);
      if (!deckPayload.slideIds.includes(slideId)) {
        throw new BadRequestException("Slide does not belong to this presentation");
      }
      if (elementId !== null) {
        const slideRow = (await prisma.productEntity.findUnique({
          where: { id: slideId },
        })) as unknown as PresentationEntityRow | null;
        if (!slideRow) throw new BadRequestException("Slide not found");
        const elementIds = slidePayloadOf(slideRow).elements.map((e) => e.id);
        if (!elementIds.includes(elementId)) {
          throw new BadRequestException("Element does not exist on this slide");
        }
      }
    } else if (elementId !== null) {
      throw new BadRequestException("elementId requires a slideId");
    }

    const mentions = await this.resolveMentions(project.workspaceId, input.body, userId);
    const created = (await prisma.presentationComment.create({
      data: {
        presentationId: deckId,
        projectId: deckRow.projectId,
        slideId,
        elementId,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(mentions),
        parentId: parent?.id ?? null,
      },
    })) as unknown as CommentRow;

    await this.audit(deckRow, userId, "presentation.commented", {
      commentId: created.id,
      slideId,
      elementId,
      parentId: parent?.id ?? null,
      mentions,
    });
    return toDto(created);
  }

  async listComments(userId: string, deckId: string): Promise<PresentationComment[]> {
    await this.loadDeck(deckId, userId, false);
    const rows = (await prisma.presentationComment.findMany({
      where: { presentationId: deckId },
      orderBy: { createdAt: "asc" },
      take: 500,
    })) as unknown as CommentRow[];
    return rows.map(toDto);
  }

  private async loadOwnComment(userId: string, deckId: string, commentId: string) {
    const { row: deckRow } = await this.loadDeck(deckId, userId, false);
    const row = (await prisma.presentationComment.findUnique({
      where: { id: commentId },
    })) as unknown as CommentRow | null;
    if (!row || row.presentationId !== deckId) {
      throw new NotFoundException("Comment not found");
    }
    if (row.authorId !== userId) {
      throw new ForbiddenException("Only the comment author can modify it");
    }
    return { deckRow, comment: row };
  }

  async updateComment(
    userId: string,
    deckId: string,
    commentId: string,
    input: UpdatePresentationCommentInput,
  ): Promise<PresentationComment> {
    const { deckRow } = await this.loadOwnComment(userId, deckId, commentId);
    const mentions = await this.resolveMentions(deckRow.workspaceId, input.body, userId);
    const updated = (await prisma.presentationComment.update({
      where: { id: commentId },
      data: { body: input.body, mentionsJson: JSON.stringify(mentions) },
    })) as unknown as CommentRow;
    await this.audit(deckRow, userId, "presentation.comment.updated", {
      commentId,
      mentions,
    });
    return toDto(updated);
  }

  async resolveComment(
    userId: string,
    deckId: string,
    commentId: string,
    input: ResolvePresentationCommentInput,
  ): Promise<PresentationComment> {
    const { row: deckRow } = await this.loadDeck(deckId, userId, true);
    const existing = (await prisma.presentationComment.findUnique({
      where: { id: commentId },
    })) as unknown as CommentRow | null;
    if (!existing || existing.presentationId !== deckId) {
      throw new NotFoundException("Comment not found");
    }
    const updated = (await prisma.presentationComment.update({
      where: { id: commentId },
      data: input.resolved
        ? { resolvedAt: new Date(), resolvedById: userId }
        : { resolvedAt: null, resolvedById: null },
    })) as unknown as CommentRow;
    await this.audit(deckRow, userId, "presentation.comment.resolved", {
      commentId,
      resolved: input.resolved,
    });
    return toDto(updated);
  }

  async deleteComment(
    userId: string,
    deckId: string,
    commentId: string,
  ): Promise<{ deleted: true }> {
    const { deckRow } = await this.loadOwnComment(userId, deckId, commentId);
    await prisma.presentationComment.delete({ where: { id: commentId } });
    await this.audit(deckRow, userId, "presentation.comment.deleted", { commentId });
    return { deleted: true };
  }

  async getActivity(userId: string, deckId: string): Promise<PresentationActivityEntry[]> {
    await this.loadDeck(deckId, userId, false);
    const rows = await prisma.auditEvent.findMany({
      where: { entity: "presentation", entityId: deckId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      actorId: r.actorId,
      createdAt: r.createdAt.toISOString(),
      metadata: r.metadata ? r.metadata.slice(0, 4000) : null,
    }));
  }
}
