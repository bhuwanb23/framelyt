import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  elementLabel,
  parseJsonSafe,
  type CanvasActivityEntry,
  type CanvasCommentDto,
  type CreateCanvasCommentRequestInput,
  type ReplyCanvasCommentRequestInput,
  type ResolveCanvasCommentRequestInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { currentCanvasDocument, loadCanvasRow } from "./canvas-ai-mapper.js";
import { writeAudit } from "./canvas-mapper.js";

/**
 * 3.6.16 canvas comments: threaded, element-anchored, mention-aware —
 * the DocumentComment (3.4.16) model applied to canvases. Comments
 * are MEMBER-WRITE (posting is collaboration, not a passive add-on
 * for viewers); resolves are likewise member-gated. The activity
 * feed reads the same AuditEvent stream canvas writes already emit.
 */

type CommentRow = {
  id: string;
  canvasId: string;
  elementId: string | null;
  parentId: string | null;
  authorId: string;
  author: { name: string };
  body: string;
  mentionsJson: string;
  resolvedAt: Date | null;
  createdAt: Date;
};

@Injectable()
export class CanvasCommentsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private toDto(row: CommentRow, labels: Map<string, string>): CanvasCommentDto {
    return {
      id: row.id,
      canvasId: row.canvasId,
      elementId: row.elementId,
      elementLabel: row.elementId ? (labels.get(row.elementId) ?? null) : null,
      parentId: row.parentId,
      authorId: row.authorId,
      authorName: row.author.name,
      body: row.body,
      mentions: parseJsonSafe<string[]>(row.mentionsJson, []),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listComments(userId: string, canvasId: string): Promise<CanvasCommentDto[]> {
    const { artifact } = await loadCanvasRow(this.authz, userId, canvasId, false);
    const document = await currentCanvasDocument(artifact);
    const labels = new Map(document.elements.map((el) => [el.id, elementLabel(el)] as const));
    const rows = (await prisma.canvasComment.findMany({
      where: { canvasId },
      include: { author: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    })) as unknown as CommentRow[];
    const byId = new Map<string, CanvasCommentDto>();
    for (const row of rows) byId.set(row.id, this.toDto(row, labels));
    const roots: CanvasCommentDto[] = [];
    for (const row of rows) {
      const dto = byId.get(row.id)!;
      if (row.parentId && byId.has(row.parentId)) {
        const parent = byId.get(row.parentId)!;
        parent.replies = [...(parent.replies ?? []), dto];
      } else {
        roots.push(dto);
      }
    }
    return roots;
  }

  async createComment(
    userId: string,
    canvasId: string,
    input: CreateCanvasCommentRequestInput,
  ): Promise<CanvasCommentDto> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    let labels = new Map<string, string>();
    if (input.elementId) {
      const document = await currentCanvasDocument(artifact);
      labels = new Map(document.elements.map((el) => [el.id, elementLabel(el)] as const));
      if (!labels.has(input.elementId)) {
        throw new BadRequestException("That element is not on this canvas.");
      }
    }
    const created = (await prisma.canvasComment.create({
      data: {
        canvasId,
        elementId: input.elementId ?? null,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(input.mentions ?? []),
      },
      include: { author: { select: { name: true } } },
    })) as unknown as CommentRow;
    try {
      await writeAudit(userId, "canvas.commented", canvasId, workspaceId, {
        commentId: created.id,
        elementId: created.elementId,
        mentions: input.mentions ?? [],
      });
    } catch {
      // Audit is best-effort; the comment itself is the record.
    }
    return this.toDto(created, labels);
  }

  async replyToComment(
    userId: string,
    canvasId: string,
    parentId: string,
    input: ReplyCanvasCommentRequestInput,
  ): Promise<CanvasCommentDto> {
    const { workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const parent = await prisma.canvasComment.findUnique({ where: { id: parentId } });
    if (!parent || parent.canvasId !== canvasId) {
      throw new NotFoundException("Comment not found");
    }
    const created = (await prisma.canvasComment.create({
      data: {
        canvasId,
        elementId: parent.elementId,
        parentId: parent.id,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(input.mentions ?? []),
      },
      include: { author: { select: { name: true } } },
    })) as unknown as CommentRow;
    try {
      await writeAudit(userId, "canvas.commented", canvasId, workspaceId, {
        commentId: created.id,
        parentId: parent.id,
        mentions: input.mentions ?? [],
      });
    } catch {
      // Audit is best-effort; the reply itself is the record.
    }
    return this.toDto(created, new Map());
  }

  async resolveComment(
    userId: string,
    canvasId: string,
    commentId: string,
    input: ResolveCanvasCommentRequestInput,
  ): Promise<CanvasCommentDto> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, true);
    const existing = await prisma.canvasComment.findUnique({
      where: { id: commentId },
      include: { author: { select: { name: true } } },
    });
    if (!existing || existing.canvasId !== canvasId) {
      throw new NotFoundException("Comment not found");
    }
    const updated = (await prisma.canvasComment.update({
      where: { id: commentId },
      data: input.resolved
        ? { resolvedAt: new Date(), resolvedById: userId }
        : { resolvedAt: null, resolvedById: null },
      include: { author: { select: { name: true } } },
    })) as unknown as CommentRow;
    try {
      await writeAudit(
        userId,
        input.resolved ? "canvas.comment-resolved" : "canvas.comment-reopened",
        canvasId,
        workspaceId,
        { commentId },
      );
    } catch {
      // Audit is best-effort; the comment state is the record.
    }
    const document = await currentCanvasDocument(artifact);
    const labels = new Map(document.elements.map((el) => [el.id, elementLabel(el)] as const));
    return this.toDto(updated, labels);
  }

  async listActivity(userId: string, canvasId: string): Promise<CanvasActivityEntry[]> {
    await loadCanvasRow(this.authz, userId, canvasId, false);
    const rows = await prisma.auditEvent.findMany({
      where: { entity: "canvas", entityId: canvasId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorId: row.actorId ?? null,
      metadata: parseJsonSafe<Record<string, unknown>>(row.metadata, {}),
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
