import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  collaborationPreferenceSchema,
  type CollaborationPreferenceDto,
  type NotificationInboxItem,
  type UpdateCollaborationPreferenceInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.15: notification engine — preference-aware, deduplicated,
// quiet-hours-deferring fan-out on top of the canonical Notification
// model, plus the inbox read API. `notifyUsers` is a plain exported
// function (like processMentions) so emit sites avoid DI cycles.

export const DEFAULT_COLLAB_PREFS: CollaborationPreferenceDto = {
  quietHours: { enabled: false, start: "22:00", end: "07:00" },
  presenceVisible: true,
  defaultReviewerIds: [],
  defaultDueDays: null,
  mutedKinds: [],
  savedDashboardFilters: [],
};

export async function getCollaborationPrefs(userId: string): Promise<CollaborationPreferenceDto> {
  const row = await prisma.collaborationPreference.findUnique({ where: { userId } });
  if (!row) return DEFAULT_COLLAB_PREFS;
  try {
    return collaborationPreferenceSchema.parse(JSON.parse(row.prefsJson));
  } catch {
    return DEFAULT_COLLAB_PREFS;
  }
}

/** Tasks-owned per-kind mute switches (NotificationPreference records). */
async function kindMutedByTasksPrefs(
  userId: string,
  projectId: string,
  kind: string,
): Promise<boolean> {
  const rows = await prisma.notificationPreference.findMany({
    where: { userId, scope: { in: ["", projectId] } },
    select: { prefsJson: true },
  });
  for (const row of rows) {
    try {
      const prefs = JSON.parse(row.prefsJson) as Record<string, unknown>;
      if (prefs[kind] === false) return true;
    } catch {
      // Ignore malformed legacy prefs.
    }
  }
  return false;
}

/** If `now` (UTC) falls in the quiet window, returns its end instant. */
export function quietHoursDeliverAfter(
  quiet: CollaborationPreferenceDto["quietHours"],
  now = new Date(),
): Date | null {
  if (!quiet.enabled) return null;
  const [sh, sm] = quiet.start.split(":").map(Number);
  const [eh, em] = quiet.end.split(":").map(Number);
  const mins = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();
  const startM = (sh ?? 22) * 60 + (sm ?? 0);
  const endM = (eh ?? 7) * 60 + (em ?? 0);
  const cur = mins(now);
  const inWindow = startM <= endM ? cur >= startM && cur < endM : cur >= startM || cur < endM;
  if (!inWindow) return null;
  const end = new Date(now);
  end.setUTCHours(eh ?? 7, em ?? 0, 0, 0);
  if (end.getTime() <= now.getTime()) end.setUTCDate(end.getUTCDate() + 1);
  return end;
}

export interface NotifyUsersInput {
  userIds: string[];
  workspaceId: string;
  projectId: string | null;
  kind: string;
  title: string;
  body?: string;
  entityKind: string;
  entityId: string;
  actorId?: string;
  dedupeKey?: string;
  groupKey?: string;
  deepLink?: string;
}

/**
 * Fan-out with dedupe (per-user kind+entity default), mute prefs, and
 * quiet-hours deferral. Returns the number of rows actually created.
 */
export async function notifyUsers(input: NotifyUsersInput): Promise<number> {
  if (!input.projectId) return 0;
  const recipients = [...new Set(input.userIds)].filter((id) => id !== input.actorId);
  let created = 0;
  for (const userId of recipients) {
    const prefs = await getCollaborationPrefs(userId);
    if (prefs.mutedKinds.includes(input.kind)) continue;
    if (await kindMutedByTasksPrefs(userId, input.projectId, input.kind)) continue;
    const dedupeKey = input.dedupeKey ?? `${input.kind}:${input.entityKind}:${input.entityId}`;
    const existing = await prisma.notification.findFirst({
      where: { userId, dedupeKey },
      select: { id: true },
    });
    if (existing) continue;
    try {
      await prisma.notification.create({
        data: {
          userId,
          projectId: input.projectId,
          workspaceId: input.workspaceId,
          kind: input.kind,
          title: input.title,
          body: input.body ?? null,
          entityKind: input.entityKind,
          entityId: input.entityId,
          dedupeKey,
          groupKey: input.groupKey ?? null,
          deepLink: input.deepLink ?? null,
          deliverAfter: quietHoursDeliverAfter(prefs.quietHours),
        },
      });
      created += 1;
    } catch {
      // Unique dedupe race: another writer created it first.
    }
  }
  return created;
}

@Injectable()
export class NotificationsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async listInbox(
    userId: string,
    opts: { workspaceId?: string; unreadOnly?: boolean; limit?: number; before?: string },
  ): Promise<NotificationInboxItem[]> {
    if (opts.workspaceId) {
      await this.authz.assertWorkspaceAccess(userId, opts.workspaceId);
    }
    const now = new Date();
    const rows = await prisma.notification.findMany({
      where: {
        userId,
        ...(opts.workspaceId ? { workspaceId: opts.workspaceId } : {}),
        ...(opts.unreadOnly ? { readAt: null } : {}),
        OR: [{ deliverAfter: null }, { deliverAfter: { lte: now } }],
        ...(opts.before ? { createdAt: { lt: new Date(opts.before) } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(opts.limit ?? 50, 1), 100),
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      entityKind: r.entityKind,
      entityId: r.entityId,
      projectId: r.projectId,
      workspaceId: r.workspaceId,
      groupKey: r.groupKey,
      deepLink: r.deepLink,
      readAt: r.readAt ? r.readAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async unreadCount(userId: string, workspaceId?: string): Promise<{ count: number }> {
    if (workspaceId) await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const now = new Date();
    const count = await prisma.notification.count({
      where: {
        userId,
        readAt: null,
        ...(workspaceId ? { workspaceId } : {}),
        OR: [{ deliverAfter: null }, { deliverAfter: { lte: now } }],
      },
    });
    return { count };
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationInboxItem> {
    const row = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!row || row.userId !== userId) throw new NotFoundException("Notification not found");
    const updated = row.readAt
      ? row
      : await prisma.notification.update({
          where: { id: row.id },
          data: { readAt: new Date() },
        });
    return {
      id: updated.id,
      kind: updated.kind,
      title: updated.title,
      body: updated.body,
      entityKind: updated.entityKind,
      entityId: updated.entityId,
      projectId: updated.projectId,
      workspaceId: updated.workspaceId,
      groupKey: updated.groupKey,
      deepLink: updated.deepLink,
      readAt: updated.readAt ? updated.readAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async markAllRead(userId: string, workspaceId?: string): Promise<{ updated: number }> {
    if (workspaceId) await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const res = await prisma.notification.updateMany({
      where: { userId, readAt: null, ...(workspaceId ? { workspaceId } : {}) },
      data: { readAt: new Date() },
    });
    return { updated: res.count };
  }

  async getPrefs(userId: string): Promise<CollaborationPreferenceDto> {
    return getCollaborationPrefs(userId);
  }

  async updatePrefs(
    userId: string,
    input: UpdateCollaborationPreferenceInput,
  ): Promise<CollaborationPreferenceDto> {
    const current = await getCollaborationPrefs(userId);
    const next = collaborationPreferenceSchema.parse({ ...current, ...input });
    await prisma.collaborationPreference.upsert({
      where: { userId },
      create: { userId, prefsJson: JSON.stringify(next) },
      update: { prefsJson: JSON.stringify(next) },
    });
    return next;
  }
}
