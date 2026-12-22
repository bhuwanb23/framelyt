import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { CreateCommentInput, IdeationComment } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { toCommentDto } from "./ideation.mappers.js";

/**
 * Stage 3.7.18: comments + mentions on ideas/concepts (document-comments
 * pattern). Threads resolve explicitly; mentions are stored, not delivered
 * (no notification system in this stage — blueprint deferral).
 */
@Injectable()
export class CommentService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadIdea(userId: string, ideaId: string, write: boolean) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    if (write) this.authz.assertRole(role, "member", "comment on ideas");
    return idea;
  }

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const concept = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!concept) throw new NotFoundException("Concept not found");
    const { role } = await this.authz.assertProjectAccess(userId, concept.projectId);
    if (write) this.authz.assertRole(role, "member", "comment on ideas");
    return concept;
  }

  async createComment(userId: string, input: CreateCommentInput): Promise<IdeationComment> {
    if (!input.ideaId && !input.conceptId) {
      throw new BadRequestException("Comment needs an ideaId or conceptId");
    }
    if (input.ideaId) await this.loadIdea(userId, input.ideaId, true);
    if (input.conceptId) await this.loadConcept(userId, input.conceptId, true);
    if (input.parentId) {
      const parent = await prisma.ideationComment.findUnique({ where: { id: input.parentId } });
      if (!parent) throw new BadRequestException("Parent comment not found");
    }
    const row = await prisma.ideationComment.create({
      data: {
        ideaId: input.ideaId ?? null,
        conceptId: input.conceptId ?? null,
        parentId: input.parentId ?? null,
        authorId: userId,
        body: input.body,
        mentions: JSON.stringify(input.mentions),
      },
    });
    return toCommentDto(row as never);
  }

  async listForIdea(userId: string, ideaId: string): Promise<IdeationComment[]> {
    await this.loadIdea(userId, ideaId, false);
    const rows = await prisma.ideationComment.findMany({
      where: { ideaId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map((r) => toCommentDto(r as never));
  }

  async listForConcept(userId: string, conceptId: string): Promise<IdeationComment[]> {
    await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.ideationComment.findMany({
      where: { conceptId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map((r) => toCommentDto(r as never));
  }

  /** Resolve (or reopen with `resolve: false`) a thread root; replies inherit the anchor. */
  async setResolved(userId: string, commentId: string, resolve: boolean): Promise<IdeationComment> {
    const row = await prisma.ideationComment.findUnique({ where: { id: commentId } });
    if (!row) throw new NotFoundException("Comment not found");
    if (row.ideaId) await this.loadIdea(userId, row.ideaId, true);
    if (row.conceptId) await this.loadConcept(userId, row.conceptId, true);
    const updated = await prisma.ideationComment.update({
      where: { id: row.id },
      data: { resolvedAt: resolve ? new Date() : null },
    });
    return toCommentDto(updated as never);
  }
}
