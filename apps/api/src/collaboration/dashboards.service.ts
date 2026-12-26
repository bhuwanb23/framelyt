import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { TeamDashboard } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ActivityService } from "./activity.service.js";

// Stage 3.15.20: team dashboard aggregation. Coordination visibility
// only — every widget reflects actual authorized records; nothing
// here infers individual productivity from incomplete activity data.

const CLOSED_TASK_STATUSES = ["DONE", "COMPLETED", "CANCELLED", "ARCHIVED"];

@Injectable()
export class DashboardsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ActivityService) private readonly activity: ActivityService,
  ) {}

  async summary(userId: string, workspaceId: string): Promise<TeamDashboard> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const now = new Date();
    const in14d = new Date(now.getTime() + 14 * 24 * 3600 * 1000);
    const since7d = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

    const [
      myOpen,
      pendingMine,
      pendingTeam,
      decisions,
      activeProjects,
      blocked,
      upcoming,
      runs7d,
      recent,
    ] = await Promise.all([
      prisma.task.findMany({
        where: {
          workspaceId,
          assigneeId: userId,
          archivedAt: null,
          status: { notIn: CLOSED_TASK_STATUSES },
        },
        select: { id: true, title: true, status: true, projectId: true, dueDate: true },
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
        take: 10,
      }),
      prisma.reviewRequest.count({
        where: {
          workspaceId,
          status: { in: ["REQUESTED", "IN_REVIEW"] },
          reviewers: { some: { userId, state: "PENDING" } },
        },
      }),
      prisma.reviewRequest.count({
        where: { workspaceId, status: { in: ["REQUESTED", "IN_REVIEW", "CHANGES_REQUESTED"] } },
      }),
      prisma.productEntity.findMany({
        where: {
          workspaceId,
          type: "DECISION",
          archivedAt: null,
          OR: [{ createdBy: userId }, { updatedBy: userId }],
        },
        select: { id: true, title: true, status: true },
        orderBy: { updatedAt: "desc" },
        take: 10,
      }),
      prisma.project.count({ where: { workspaceId, status: "ACTIVE", archivedAt: null } }),
      prisma.task.findMany({
        where: { workspaceId, status: "BLOCKED", archivedAt: null },
        select: { id: true, title: true, status: true, projectId: true, dueDate: true },
        orderBy: { dueDate: "asc" },
        take: 10,
      }),
      prisma.task.findMany({
        where: {
          workspaceId,
          archivedAt: null,
          status: { notIn: CLOSED_TASK_STATUSES },
          dueDate: { gte: now, lte: in14d },
        },
        select: { id: true, title: true, status: true, projectId: true, dueDate: true },
        orderBy: { dueDate: "asc" },
        take: 10,
      }),
      prisma.agentRun.groupBy({
        by: ["state"],
        where: { workspaceId, createdAt: { gte: since7d } },
        _count: { _all: true },
      }),
      this.activity.listActivity(userId, workspaceId, { limit: 10 }),
    ]);

    const myOpenCount = await prisma.task.count({
      where: {
        workspaceId,
        assigneeId: userId,
        archivedAt: null,
        status: { notIn: CLOSED_TASK_STATUSES },
      },
    });
    const blockedCount = await prisma.task.count({
      where: { workspaceId, status: "BLOCKED", archivedAt: null },
    });
    const byState: Record<string, number> = {};
    let runsTotal = 0;
    for (const g of runs7d) {
      byState[g.state] = g._count._all;
      runsTotal += g._count._all;
    }

    const toItem = (t: (typeof myOpen)[number]) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      projectId: t.projectId,
      dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    });

    return {
      workspaceId,
      generatedAt: now.toISOString(),
      myTasks: { openCount: myOpenCount, items: myOpen.map(toItem) },
      pendingReviewsMine: pendingMine,
      pendingReviewsTeam: pendingTeam,
      assignedDecisions: { count: decisions.length, items: decisions },
      activeProjects,
      blockedWork: { count: blockedCount, items: blocked.map(toItem) },
      upcomingDeadlines: upcoming.map(toItem),
      recentChanges: recent.map((e) => ({
        action: e.action,
        label: e.label,
        createdAt: e.createdAt,
      })),
      agentActivity: { runsLast7Days: runsTotal, byState },
    };
  }
}
