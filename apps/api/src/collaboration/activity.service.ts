import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { ActivityEntry } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.16: user-facing activity projection over the durable
// AuditEvent log. The audit log stays the protected source of truth;
// this service only shapes committed events for display (actor names,
// friendly labels, target extraction) — it never writes audit data.

const ACTION_LABELS: Record<string, string> = {
  "comment.created": "commented",
  "comment.resolved": "resolved a comment",
  "comment.reopened": "reopened a comment",
  "comment.deleted": "deleted a comment",
  "review.created": "created a review request",
  "review.requested": "requested a review",
  "review.started": "started a review",
  "review.approved": "approved a review",
  "review.changes_requested": "requested changes",
  "review.rejected": "rejected a review",
  "review.cancelled": "cancelled a review",
  "approval.created": "created an approval request",
  "approval.approved": "approved a change",
  "approval.rejected": "rejected a change",
  "task.created": "created a task",
  "task.assigned": "assigned a task",
  "change.staged": "staged a change",
  "member.invited": "invited a member",
  "member.joined": "joined the workspace",
  "member.removed": "removed a member",
  "team.created": "created a team",
  "team.member_added": "added a team member",
  "team.member_removed": "removed a team member",
};

function labelFor(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/^.*\./, "").replace(/[._]/g, " ");
}

function parseMetadata(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as unknown;
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

@Injectable()
export class ActivityService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async listActivity(
    userId: string,
    workspaceId: string,
    opts: {
      actorId?: string;
      since?: string;
      until?: string;
      entityId?: string;
      projectId?: string;
      limit?: number;
      before?: string;
    },
  ): Promise<ActivityEntry[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const take = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const rows = await prisma.auditEvent.findMany({
      where: {
        workspaceId,
        ...(opts.actorId ? { actorId: opts.actorId } : {}),
        ...(opts.since || opts.until || opts.before
          ? {
              createdAt: {
                ...(opts.since ? { gte: new Date(opts.since) } : {}),
                ...(opts.until ? { lte: new Date(opts.until) } : {}),
                ...(opts.before ? { lt: new Date(opts.before) } : {}),
              },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      // Over-fetch when post-filtering by entity/project in JS.
      take: opts.entityId || opts.projectId ? take * 4 : take,
    });
    const actorIds = [
      ...new Set(rows.map((r) => r.actorId).filter((id): id is string => Boolean(id))),
    ];
    const users = actorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    const entries: ActivityEntry[] = [];
    for (const row of rows) {
      const metadata = parseMetadata(row.metadata);
      const targetId =
        (typeof metadata?.targetId === "string" ? metadata.targetId : null) ?? row.entityId;
      const projectId = typeof metadata?.projectId === "string" ? metadata.projectId : null;
      if (opts.entityId && targetId !== opts.entityId && row.entityId !== opts.entityId) continue;
      if (opts.projectId && projectId !== opts.projectId) continue;
      entries.push({
        id: row.id,
        action: row.action,
        label: labelFor(row.action),
        actorId: row.actorId,
        actorName: row.actorId ? (names.get(row.actorId) ?? null) : null,
        entity: row.entity,
        entityId: row.entityId,
        projectId,
        workspaceId: row.workspaceId,
        targetType: typeof metadata?.targetType === "string" ? metadata.targetType : null,
        targetId,
        metadata,
        createdAt: row.createdAt.toISOString(),
      });
      if (entries.length >= take) break;
    }
    return entries;
  }

  async getEntry(userId: string, workspaceId: string, entryId: string): Promise<ActivityEntry> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await prisma.auditEvent.findUnique({ where: { id: entryId } });
    if (!row || row.workspaceId !== workspaceId)
      throw new NotFoundException("Activity entry not found");
    const actor = row.actorId
      ? await prisma.user.findUnique({ where: { id: row.actorId }, select: { name: true } })
      : null;
    const metadata = parseMetadata(row.metadata);
    return {
      id: row.id,
      action: row.action,
      label: labelFor(row.action),
      actorId: row.actorId,
      actorName: actor?.name ?? null,
      entity: row.entity,
      entityId: row.entityId,
      projectId: typeof metadata?.projectId === "string" ? metadata.projectId : null,
      workspaceId: row.workspaceId,
      targetType: typeof metadata?.targetType === "string" ? metadata.targetType : null,
      targetId: (typeof metadata?.targetId === "string" ? metadata.targetId : null) ?? row.entityId,
      metadata,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
