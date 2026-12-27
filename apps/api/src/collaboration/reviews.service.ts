import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  collaborationRoleRank,
  createReviewRequestSchema,
  reviewActionRequestSchema,
  type CommentTargetType,
  type CreateReviewRequestInput,
  type ReviewActionRequest,
  type ReviewRequestDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RealtimeService } from "./realtime.service.js";
import { versionConflictError } from "./structured-concurrency.js";
import { notifyUsers } from "./notifications.service.js";

// Stage 3.15.13–3.15.14: structured review requests with version-pinned
// targets and governance rules mirroring ApprovalsService (self-approval
// restriction via workspace settings.approval.selfApproval === "restrict",
// approver must be an assigned reviewer, rejection requires a reason,
// stale-version approvals are refused). An agent run may *prepare* a
// request (preparedByAgentRunId); the approving identity is always the
// authenticated human session — agents can never approve.

const ARTIFACT_TARGET_TYPES: ReadonlySet<CommentTargetType> = new Set([
  "DOCUMENT",
  "DOCUMENT_BLOCK",
  "CANVAS_ELEMENT",
  "RESEARCH_FINDING",
  "PRESENTATION",
  "ANALYTICS_REPORT",
  "ARTIFACT",
]);
const ENTITY_TARGET_TYPES: ReadonlySet<CommentTargetType> = new Set([
  "REQUIREMENT",
  "DECISION",
  "ROADMAP_ITEM",
]);

interface ResolvedTarget {
  workspaceId: string;
  projectId: string | null;
  version: number | null;
}

async function writeReviewAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "review_request",
      entityId,
      workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

async function notifyReviewUsers(params: {
  userIds: string[];
  workspaceId: string;
  projectId: string | null;
  kind: string;
  title: string;
  body?: string;
  reviewId: string;
  dedupeSuffix?: string;
}): Promise<void> {
  // Stage 3.15.15: engine fan-out (dedupe, prefs, quiet hours).
  await notifyUsers({
    userIds: params.userIds,
    workspaceId: params.workspaceId,
    projectId: params.projectId,
    kind: params.kind,
    title: params.title,
    body: params.body,
    entityKind: "review_request",
    entityId: params.reviewId,
    dedupeKey: `${params.kind}:${params.reviewId}:${params.dedupeSuffix ?? "v1"}`,
    groupKey: `review:${params.reviewId}`,
  });
}

@Injectable()
export class ReviewsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Optional() @Inject(RealtimeService) private readonly realtime?: RealtimeService,
  ) {}

  private async resolveTarget(
    targetType: CommentTargetType,
    targetId: string,
  ): Promise<ResolvedTarget | null> {
    if (targetType === "TASK") {
      const t = await prisma.task.findUnique({
        where: { id: targetId },
        select: { workspaceId: true, projectId: true, version: true },
      });
      return t ? { workspaceId: t.workspaceId, projectId: t.projectId, version: t.version } : null;
    }
    if (ENTITY_TARGET_TYPES.has(targetType)) {
      const e = await prisma.productEntity.findUnique({
        where: { id: targetId },
        select: { workspaceId: true, projectId: true, version: true },
      });
      return e ? { workspaceId: e.workspaceId, projectId: e.projectId, version: e.version } : null;
    }
    if (targetType === "PROJECT") {
      const p = await prisma.project.findUnique({
        where: { id: targetId },
        select: { id: true, workspaceId: true },
      });
      return p ? { workspaceId: p.workspaceId, projectId: p.id, version: null } : null;
    }
    // Stage 3.14.22: analytics analyses/dashboards resolve via project.
    if (targetType === "ANALYSIS" || targetType === "DASHBOARD") {
      const row =
        targetType === "ANALYSIS"
          ? await prisma.analyticsAnalysis.findUnique({
              where: { id: targetId },
              select: { projectId: true },
            })
          : await prisma.analyticsDashboard.findUnique({
              where: { id: targetId },
              select: { projectId: true },
            });
      if (!row) return null;
      const p = await prisma.project.findUnique({
        where: { id: row.projectId },
        select: { workspaceId: true },
      });
      return p ? { workspaceId: p.workspaceId, projectId: row.projectId, version: null } : null;
    }
    const a = await prisma.artifact.findUnique({
      where: { id: targetId },
      select: { projectId: true, currentVersion: true, project: { select: { workspaceId: true } } },
    });
    return a
      ? {
          workspaceId: a.project.workspaceId,
          projectId: a.projectId,
          version: a.currentVersion ?? null,
        }
      : null;
  }

  private async selfApprovalRestricted(workspaceId: string): Promise<boolean> {
    const ws = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { settingsJson: true },
    });
    try {
      const settings = JSON.parse(ws?.settingsJson ?? "{}") as Record<string, unknown>;
      const approval = settings.approval as Record<string, unknown> | undefined;
      return approval?.selfApproval === "restrict";
    } catch {
      return false;
    }
  }

  private async toDto(row: {
    id: string;
    workspaceId: string;
    projectId: string | null;
    targetType: string;
    targetId: string;
    title: string;
    summary: string | null;
    status: string;
    baseVersion: number | null;
    requesterId: string;
    preparedByAgentRunId: string | null;
    approvalRequestId: string | null;
    decisionNote: string | null;
    dueAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    reviewers: { userId: string; state: string; note: string | null; respondedAt: Date | null }[];
  }): Promise<ReviewRequestDto> {
    const target = await this.resolveTarget(row.targetType as CommentTargetType, row.targetId);
    const currentVersion = target?.version ?? null;
    return {
      ...row,
      targetType: row.targetType as CommentTargetType,
      status: row.status as ReviewRequestDto["status"],
      currentVersion,
      stale:
        row.baseVersion !== null && currentVersion !== null && currentVersion !== row.baseVersion,
      dueAt: row.dueAt ? row.dueAt.toISOString() : null,
      reviewers: row.reviewers.map((r) => ({
        userId: r.userId,
        state: r.state as ReviewRequestDto["reviewers"][number]["state"],
        note: r.note,
        respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async loadReview(workspaceId: string, reviewId: string) {
    const row = await prisma.reviewRequest.findUnique({
      where: { id: reviewId },
      include: { reviewers: true },
    });
    if (!row || row.workspaceId !== workspaceId) {
      throw new NotFoundException("Review request not found");
    }
    return row;
  }

  private broadcast(
    review: { targetType: string; targetId: string; workspaceId?: string },
    payload: Record<string, unknown>,
  ): void {
    try {
      if (ARTIFACT_TARGET_TYPES.has(review.targetType as CommentTargetType)) {
        this.realtime?.broadcastToRoom(`artifact:${review.targetId}`, "event", payload);
      } else if (review.workspaceId) {
        // Stage 3.15.22: entity targets live-update via workspace room.
        this.realtime?.broadcastToRoom(`workspace:${review.workspaceId}`, "event", payload);
      }
    } catch {
      // Realtime fan-out is best-effort.
    }
  }

  async createReview(
    userId: string,
    workspaceId: string,
    rawInput: CreateReviewRequestInput,
  ): Promise<ReviewRequestDto> {
    const input = createReviewRequestSchema.parse(rawInput);
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
    if (effective === "viewer" || effective === "guest") {
      throw new ForbiddenException("Your role cannot request reviews in this workspace");
    }
    const target = await this.resolveTarget(input.targetType, input.targetId);
    if (!target || target.workspaceId !== workspaceId) {
      throw new NotFoundException("Review target not found");
    }
    // Reviewers must be actual workspace members (no outsider exposure).
    const memberRows = await prisma.membership.findMany({
      where: { workspaceId, userId: { in: input.reviewerIds } },
      select: { userId: true },
    });
    if (memberRows.length !== new Set(input.reviewerIds).size) {
      throw new BadRequestException("All reviewers must be members of this workspace");
    }
    const row = await prisma.reviewRequest.create({
      data: {
        workspaceId,
        projectId: target.projectId,
        targetType: input.targetType,
        targetId: input.targetId,
        title: input.title,
        summary: input.summary ?? null,
        baseVersion: input.baseVersion ?? target.version,
        requesterId: userId,
        preparedByAgentRunId: input.preparedByAgentRunId ?? null,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        reviewers: {
          create: [...new Set(input.reviewerIds)].map((reviewerId) => ({ userId: reviewerId })),
        },
      },
      include: { reviewers: true },
    });
    await writeReviewAudit(userId, "review.created", row.id, workspaceId, {
      targetType: row.targetType,
      targetId: row.targetId,
      status: row.status,
    });
    this.broadcast(row, { type: "review.created", reviewId: row.id, targetId: row.targetId });
    return this.toDto(row);
  }

  async listReviews(
    userId: string,
    workspaceId: string,
    targetTypeRaw: string,
    targetId: string,
  ): Promise<ReviewRequestDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const rows = await prisma.reviewRequest.findMany({
      where: { workspaceId, targetType: targetTypeRaw, targetId },
      include: { reviewers: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  async listPendingForUser(userId: string, workspaceId: string): Promise<ReviewRequestDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const rows = await prisma.reviewRequest.findMany({
      where: {
        workspaceId,
        status: { in: ["REQUESTED", "IN_REVIEW"] },
        reviewers: { some: { userId, state: "PENDING" } },
      },
      include: { reviewers: true },
      orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
      take: 100,
    });
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  async act(
    userId: string,
    workspaceId: string,
    reviewId: string,
    rawInput: ReviewActionRequest,
  ): Promise<ReviewRequestDto> {
    const input = reviewActionRequestSchema.parse(rawInput);
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await this.loadReview(workspaceId, reviewId);
    const terminal = ["APPROVED", "REJECTED", "CANCELLED"].includes(row.status);

    switch (input.action) {
      case "submit": {
        if (terminal) throw new BadRequestException(`Review is already decided (${row.status})`);
        if (row.status !== "DRAFT" && row.status !== "CHANGES_REQUESTED") {
          throw new BadRequestException(`Cannot submit a review in status ${row.status}`);
        }
        if (row.requesterId !== userId) {
          const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
          if (collaborationRoleRank(effective) < collaborationRoleRank("editor")) {
            throw new ForbiddenException("Only the requester or an editor can submit this review");
          }
        }
        // Resubmission after changes-requested re-pins the target version.
        const target = await this.resolveTarget(row.targetType as CommentTargetType, row.targetId);
        const updated = await prisma.$transaction(async (tx) => {
          if (row.status === "CHANGES_REQUESTED") {
            await tx.reviewRequestReviewer.updateMany({
              where: { reviewId: row.id },
              data: { state: "PENDING", note: null, respondedAt: null },
            });
          }
          return tx.reviewRequest.update({
            where: { id: row.id },
            data: {
              status: "REQUESTED",
              baseVersion: target?.version ?? row.baseVersion,
              decisionNote: null,
            },
            include: { reviewers: true },
          });
        });
        await writeReviewAudit(userId, "review.requested", row.id, workspaceId, {
          targetId: row.targetId,
        });
        await notifyReviewUsers({
          userIds: updated.reviewers.map((r) => r.userId),
          workspaceId,
          projectId: row.projectId,
          kind: "review.requested",
          title: `Review requested: ${row.title}`,
          reviewId: row.id,
          dedupeSuffix: `v${updated.baseVersion ?? 0}`,
        });
        this.broadcast(row, { type: "review.requested", reviewId: row.id, targetId: row.targetId });
        return this.toDto(updated);
      }
      case "start": {
        this.assertReviewer(row, userId);
        if (row.status !== "REQUESTED") {
          throw new BadRequestException(`Cannot start review in status ${row.status}`);
        }
        const updated = await prisma.reviewRequest.update({
          where: { id: row.id },
          data: { status: "IN_REVIEW" },
          include: { reviewers: true },
        });
        await writeReviewAudit(userId, "review.started", row.id, workspaceId, {
          targetId: row.targetId,
        });
        return this.toDto(updated);
      }
      case "approve":
      case "request_changes":
      case "reject": {
        this.assertReviewer(row, userId);
        if (terminal) throw new BadRequestException(`Review is already decided (${row.status})`);
        if (row.status !== "REQUESTED" && row.status !== "IN_REVIEW") {
          throw new BadRequestException(`Cannot respond to a review in status ${row.status}`);
        }
        if (input.action === "reject" && !input.note?.trim()) {
          throw new BadRequestException("A rejection reason is required");
        }
        if (input.action === "approve") {
          if (userId === row.requesterId && (await this.selfApprovalRestricted(workspaceId))) {
            throw new ForbiddenException(
              "Self-approval is restricted in this workspace. Another reviewer must approve.",
            );
          }
          const target = await this.resolveTarget(
            row.targetType as CommentTargetType,
            row.targetId,
          );
          const currentVersion = target?.version ?? null;
          const expected = input.expectedBaseVersion ?? row.baseVersion;
          if (expected !== null && currentVersion !== null && currentVersion !== expected) {
            throw versionConflictError({
              currentVersion,
              conflicts: [
                {
                  field: "version",
                  baseValue: expected,
                  yourValue: expected,
                  currentValue: currentVersion,
                },
              ],
              mergedFields: [],
            });
          }
          if (
            row.baseVersion !== null &&
            currentVersion !== null &&
            currentVersion !== row.baseVersion
          ) {
            throw new ConflictException(
              "Review target has changed since this review was pinned. Resubmit to revalidate.",
            );
          }
        }
        const reviewerState =
          input.action === "approve"
            ? "APPROVED"
            : input.action === "request_changes"
              ? "CHANGES_REQUESTED"
              : "REJECTED";
        const updated = await prisma.$transaction(async (tx) => {
          await tx.reviewRequestReviewer.update({
            where: { reviewId_userId: { reviewId: row.id, userId } },
            data: { state: reviewerState, note: input.note ?? null, respondedAt: new Date() },
          });
          const reviewers = await tx.reviewRequestReviewer.findMany({
            where: { reviewId: row.id },
          });
          let status = row.status === "REQUESTED" ? "IN_REVIEW" : row.status;
          let decisionNote = row.decisionNote;
          if (reviewerState === "REJECTED") {
            status = "REJECTED";
            decisionNote = input.note ?? null;
          } else if (reviewerState === "CHANGES_REQUESTED") {
            status = "CHANGES_REQUESTED";
            decisionNote = input.note ?? null;
          } else if (reviewers.every((r) => r.state === "APPROVED")) {
            status = "APPROVED";
            decisionNote = input.note ?? null;
          }
          return tx.reviewRequest.update({
            where: { id: row.id },
            data: { status, decisionNote },
            include: { reviewers: true },
          });
        });
        await writeReviewAudit(
          userId,
          `review.${reviewerState.toLowerCase()}`,
          row.id,
          workspaceId,
          {
            targetId: row.targetId,
            note: input.note ?? null,
          },
        );
        if (["APPROVED", "REJECTED", "CHANGES_REQUESTED"].includes(updated.status)) {
          await notifyReviewUsers({
            userIds: [row.requesterId],
            workspaceId,
            projectId: row.projectId,
            kind: "review.decided",
            title: `Review ${updated.status.toLowerCase()}: ${row.title}`,
            body: input.note ?? undefined,
            reviewId: row.id,
            dedupeSuffix: `${updated.status}:${updated.updatedAt.toISOString()}`,
          });
        }
        this.broadcast(row, {
          type: "review.decided",
          reviewId: row.id,
          targetId: row.targetId,
          status: updated.status,
        });
        return this.toDto(updated);
      }
      case "cancel": {
        if (terminal) throw new BadRequestException(`Review is already decided (${row.status})`);
        const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
        if (
          row.requesterId !== userId &&
          collaborationRoleRank(effective) < collaborationRoleRank("admin")
        ) {
          throw new ForbiddenException(
            "Only the requester or a workspace admin can cancel this review",
          );
        }
        const updated = await prisma.reviewRequest.update({
          where: { id: row.id },
          data: { status: "CANCELLED" },
          include: { reviewers: true },
        });
        await writeReviewAudit(userId, "review.cancelled", row.id, workspaceId, {
          targetId: row.targetId,
        });
        return this.toDto(updated);
      }
    }
  }

  private assertReviewer(row: { reviewers: { userId: string }[] }, userId: string): void {
    if (!row.reviewers.some((r) => r.userId === userId)) {
      throw new ForbiddenException("Only assigned reviewers can respond to this review");
    }
  }
}
