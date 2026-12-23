import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  type CreateRoadmapCommentInput,
  type RoadmapActivityEntry,
  type RoadmapBulkUpdateInput,
  type RoadmapBulkUpdateResult,
  type RoadmapCommentDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload, snapshotOf, type RoadmapEntityRow } from "./roadmaps.mappers.js";

/**
 * Stage 3.9.20 collaboration: threaded comments (one reply level,
 * stored-only mentions), bulk item updates with per-item outcomes,
 * and the unified activity timeline. All writes are member-level and
 * version-checked where they touch items; comments never mutate
 * planning data.
 */

type CommentRow = {
  id: string;
  roadmapId: string;
  itemId: string | null;
  parentId: string | null;
  authorId: string;
  body: string;
  mentionsJson: string;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function parseMentions(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function toDto(row: CommentRow, replies: RoadmapCommentDto[] = []): RoadmapCommentDto {
  return {
    id: row.id,
    roadmapId: row.roadmapId,
    itemId: row.itemId,
    parentId: row.parentId,
    authorId: row.authorId,
    body: row.body,
    mentions: parseMentions(row.mentionsJson),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    replies,
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "roadmap",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function setOrDelete(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value === undefined) return;
  if (value === null) delete target[key];
  else target[key] = value;
}

@Injectable()
export class RoadmapsCollaborationService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(roadmapId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) {
      this.authz.assertRole(role, "member", "collaborate on roadmaps");
    }
    return row;
  }

  private async loadItems(roadmap: { projectId: string }, roadmapId: string) {
    const rows = await prisma.productEntity.findMany({
      where: { projectId: roadmap.projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    return rows.filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId);
  }

  private assembleThreads(rows: CommentRow[]): RoadmapCommentDto[] {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const repliesByParent = new Map<string, CommentRow[]>();
    for (const row of rows) {
      if (!row.parentId) continue;
      const list = repliesByParent.get(row.parentId) ?? [];
      list.push(row);
      repliesByParent.set(row.parentId, list);
    }
    return rows
      .filter((r) => !r.parentId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((root) =>
        toDto(
          root,
          (repliesByParent.get(root.id) ?? [])
            .filter((reply) => byId.has(reply.id))
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .map((reply) => toDto(reply)),
        ),
      );
  }

  async createComment(
    userId: string,
    roadmapId: string,
    input: CreateRoadmapCommentInput,
  ): Promise<RoadmapCommentDto> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    if (input.itemId) {
      const items = await this.loadItems(roadmap, roadmapId);
      if (!items.some((i) => i.id === input.itemId)) {
        throw new NotFoundException("Item not found in this roadmap");
      }
    }
    if (input.parentId) {
      const parent = await prisma.roadmapComment.findFirst({
        where: { id: input.parentId, roadmapId },
      });
      if (!parent) throw new NotFoundException("Parent comment not found in this roadmap");
      if (parent.parentId) {
        throw new BadRequestException("Replies are one level deep; reply to the thread root.");
      }
    }
    const fromBody = [...input.body.matchAll(/@([A-Za-z0-9_-]{3,})/g)].map((m) => m[1] as string);
    const mentions = [...new Set([...(input.mentionUserIds ?? []), ...fromBody])].slice(0, 50);
    const created = await prisma.roadmapComment.create({
      data: {
        roadmapId,
        projectId: roadmap.projectId,
        itemId: input.itemId ?? null,
        parentId: input.parentId ?? null,
        authorId: userId,
        body: input.body,
        mentionsJson: JSON.stringify(mentions),
      },
    });
    await writeAudit(userId, "roadmap.comment.created", roadmapId, roadmap.workspaceId, {
      commentId: created.id,
      itemId: created.itemId,
      parentId: created.parentId,
      mentionCount: mentions.length,
    });
    return toDto(created);
  }

  async listComments(
    userId: string,
    roadmapId: string,
    itemId?: string,
  ): Promise<RoadmapCommentDto[]> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    const roots = await prisma.roadmapComment.findMany({
      where: { roadmapId, ...(itemId ? { itemId } : { parentId: null }) },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    const rootIds = roots.map((r) => r.id);
    const replies =
      rootIds.length > 0
        ? await prisma.roadmapComment.findMany({
            where: { roadmapId, parentId: { in: rootIds } },
            orderBy: { createdAt: "asc" },
            take: 1000,
          })
        : [];
    return this.assembleThreads([...roots, ...replies]);
  }

  /** Idempotent: resolving an already-resolved thread returns it unchanged. */
  async resolveComment(
    userId: string,
    roadmapId: string,
    commentId: string,
  ): Promise<RoadmapCommentDto> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const existing = await prisma.roadmapComment.findFirst({
      where: { id: commentId, roadmapId },
    });
    if (!existing) throw new NotFoundException("Comment not found in this roadmap");
    const rootId = existing.parentId ?? existing.id;
    const root = await prisma.roadmapComment.findFirstOrThrow({
      where: { id: rootId, roadmapId },
    });
    if (!root.resolvedAt) {
      await prisma.roadmapComment.update({
        where: { id: rootId },
        data: { resolvedAt: new Date() },
      });
      await writeAudit(userId, "roadmap.comment.resolved", roadmapId, roadmap.workspaceId, {
        commentId: rootId,
      });
    }
    const fresh = await prisma.roadmapComment.findMany({
      where: { roadmapId, OR: [{ id: rootId }, { parentId: rootId }] },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    const threads = this.assembleThreads(fresh);
    const dto = threads.find((t) => t.id === rootId);
    if (!dto) throw new NotFoundException("Comment thread not found");
    return dto;
  }

  async bulkUpdateItems(
    userId: string,
    roadmapId: string,
    input: RoadmapBulkUpdateInput,
  ): Promise<RoadmapBulkUpdateResult> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const items = await this.loadItems(roadmap, roadmapId);
    const byId = new Map(items.map((i) => [i.id, i]));
    const updated: RoadmapBulkUpdateResult["updated"] = [];
    const skipped: RoadmapBulkUpdateResult["skipped"] = [];

    for (const update of input.updates) {
      const row = byId.get(update.itemId);
      if (!row) {
        skipped.push({ itemId: update.itemId, reason: "Item not found in this roadmap" });
        continue;
      }
      const merged = { ...parsePayload(row.payloadJson) };
      setOrDelete(merged, "planningStatus", update.fields.planningStatus);
      setOrDelete(merged, "priority", update.fields.priority);
      setOrDelete(merged, "ownerId", update.fields.ownerId);
      setOrDelete(merged, "nowNextLater", update.fields.nowNextLater);
      setOrDelete(merged, "estimateValue", update.fields.estimateValue);
      setOrDelete(merged, "estimateUnit", update.fields.estimateUnit);
      let validated: unknown;
      try {
        validated = parseEntityPayload("ROADMAP_ITEM", merged);
      } catch (e) {
        skipped.push({
          itemId: update.itemId,
          reason: e instanceof Error ? e.message.slice(0, 200) : "Invalid update",
        });
        continue;
      }
      const res = await prisma.productEntity.updateMany({
        where: { id: update.itemId, version: update.expectedVersion },
        data: {
          payloadJson: JSON.stringify(validated),
          updatedBy: userId,
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        skipped.push({ itemId: update.itemId, reason: "Version conflict" });
        continue;
      }
      const fresh = await prisma.productEntity.findUniqueOrThrow({
        where: { id: update.itemId },
      });
      await prisma.roadmapRevision.create({
        data: {
          entityId: update.itemId,
          projectId: roadmap.projectId,
          version: fresh.version,
          snapshotJson: JSON.stringify(snapshotOf(fresh as unknown as RoadmapEntityRow)),
          changeReason: "bulk-update",
          createdById: userId,
        },
      });
      updated.push({ itemId: update.itemId, version: fresh.version });
    }

    await writeAudit(userId, "roadmap.items.bulk_updated", roadmapId, roadmap.workspaceId, {
      updatedCount: updated.length,
      skippedCount: skipped.length,
    });
    return { updated, skipped };
  }

  async getActivity(userId: string, roadmapId: string): Promise<RoadmapActivityEntry[]> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    const [revisions, audits, comments, approvals] = await Promise.all([
      prisma.roadmapRevision.findMany({
        where: { entityId: roadmapId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.auditEvent.findMany({
        where: { entity: "roadmap", entityId: roadmapId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.roadmapComment.findMany({
        where: { roadmapId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.roadmapApprovalRequest.findMany({
        where: { roadmapId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);
    const entries: RoadmapActivityEntry[] = [
      ...revisions.map((r) => ({
        kind: "revision" as const,
        at: r.createdAt.toISOString(),
        actorId: r.createdById,
        summary: `v${r.version}${r.changeReason ? ` — ${r.changeReason}` : ""}`,
        refId: r.id,
      })),
      ...audits.map((a) => ({
        kind: "audit" as const,
        at: a.createdAt.toISOString(),
        actorId: a.actorId,
        summary: a.action,
        refId: a.id,
      })),
      ...comments.map((c) => ({
        kind: "comment" as const,
        at: c.createdAt.toISOString(),
        actorId: c.authorId,
        summary: c.body.slice(0, 120),
        refId: c.id,
      })),
      ...approvals.map((a) => ({
        kind: "approval" as const,
        at: (a.decidedAt ?? a.createdAt).toISOString(),
        actorId: a.decidedById ?? a.requestedById,
        summary: `Approval request ${a.status}`,
        refId: a.id,
      })),
    ];
    entries.sort((a, b) => b.at.localeCompare(a.at));
    return entries.slice(0, 100);
  }
}
