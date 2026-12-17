import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateCommentRequestInput,
  DocumentCommentDto,
  DocumentDto,
  ReplyCommentRequestInput,
  ResolveCommentRequestInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { DocumentsService } from "./documents.service.js";

/**
 * 3.4.16: structured document feedback. Threads are one level deep
 * (replies to replies re-anchor to the thread root). Notifications are
 * intentionally minimal: audit events (document.comment*) plus the
 * existing approvals notification surface — no notification center.
 */
@Injectable()
export class DocumentCommentsService {
  constructor(
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private parseMentions(body: string): string[] {
    const found = body.match(/@([\w.\-]+(?:@[\w.\-]+)?)/g) ?? [];
    return [...new Set(found.map((m) => m.slice(1)).filter(Boolean))];
  }

  private async audit(
    actorId: string,
    doc: DocumentDto,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "document",
        entityId: doc.artifactId,
        workspaceId: doc.workspaceId,
        actorId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  private toDto(row: {
    id: string;
    artifactId: string;
    blockId: string | null;
    parentId: string | null;
    authorId: string;
    body: string;
    mentionsJson: string;
    resolvedAt: Date | null;
    resolvedById: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): DocumentCommentDto {
    let mentions: string[] = [];
    try {
      const parsed: unknown = JSON.parse(row.mentionsJson);
      if (Array.isArray(parsed))
        mentions = parsed.filter((m): m is string => typeof m === "string");
    } catch {
      mentions = [];
    }
    return {
      id: row.id,
      artifactId: row.artifactId,
      blockId: row.blockId,
      parentId: row.parentId,
      authorId: row.authorId,
      body: row.body,
      mentions,
      resolved: row.resolvedAt !== null,
      resolvedById: row.resolvedById,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async loadForWrite(userId: string, artifactId: string): Promise<DocumentDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    const { role } = await this.authz.assertProjectAccess(userId, doc.projectId);
    this.authz.assertRole(role, "member", "comment on documents");
    return doc;
  }

  async createComment(
    userId: string,
    artifactId: string,
    input: CreateCommentRequestInput,
  ): Promise<DocumentCommentDto> {
    const doc = await this.loadForWrite(userId, artifactId);
    const row = await prisma.documentComment.create({
      data: {
        artifactId,
        blockId: input.blockId ?? null,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(this.parseMentions(input.body)),
      },
    });
    await this.audit(userId, doc, "document.comment", {
      commentId: row.id,
      blockId: row.blockId,
      mentions: this.parseMentions(row.body),
    });
    return this.toDto(row);
  }

  async listComments(userId: string, artifactId: string): Promise<DocumentCommentDto[]> {
    await this.documents.getDocument(userId, artifactId);
    const rows = await prisma.documentComment.findMany({
      where: { artifactId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.toDto(r));
  }

  async replyComment(
    userId: string,
    artifactId: string,
    commentId: string,
    input: ReplyCommentRequestInput,
  ): Promise<DocumentCommentDto> {
    const doc = await this.loadForWrite(userId, artifactId);
    const parent = await prisma.documentComment.findUnique({ where: { id: commentId } });
    if (!parent || parent.artifactId !== artifactId) {
      throw new NotFoundException("Comment not found");
    }
    const rootId = parent.parentId ?? parent.id;
    const row = await prisma.documentComment.create({
      data: {
        artifactId,
        blockId: parent.blockId,
        parentId: rootId,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(this.parseMentions(input.body)),
      },
    });
    await this.audit(userId, doc, "document.comment_reply", {
      commentId: row.id,
      parentId: rootId,
    });
    return this.toDto(row);
  }

  async setResolved(
    userId: string,
    artifactId: string,
    commentId: string,
    input: ResolveCommentRequestInput,
  ): Promise<DocumentCommentDto> {
    const doc = await this.documents.getDocument(userId, artifactId);
    const { role } = await this.authz.assertProjectAccess(userId, doc.projectId);
    const row = await prisma.documentComment.findUnique({ where: { id: commentId } });
    if (!row || row.artifactId !== artifactId) {
      throw new NotFoundException("Comment not found");
    }
    const isAuthor = row.authorId === userId;
    const isOwnerAdmin = role === "owner" || role === "admin";
    if (!isAuthor && !isOwnerAdmin) {
      throw new ForbiddenException("Only the comment author or an owner/admin can resolve it");
    }
    const updated = await prisma.documentComment.update({
      where: { id: commentId },
      data: input.resolved
        ? { resolvedAt: new Date(), resolvedById: userId }
        : { resolvedAt: null, resolvedById: null },
    });
    await this.audit(
      userId,
      doc,
      input.resolved ? "document.comment_resolved" : "document.comment_reopened",
      {
        commentId,
      },
    );
    return this.toDto(updated);
  }
}
