import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  DECISION_EVENTS,
  DECISION_LIFECYCLE_TRANSITIONS,
  parseEntityPayload,
  type CreateDecisionReviewInput,
  type DecideDecisionReviewInput,
  type DecisionDto,
  type DecisionLifecycleStatus,
  type DecisionLifecycleTransitionInput,
  type DecisionReviewDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { TasksService } from "../tasks/tasks.service.js";
import { notifyDecisionUsers } from "./decisions-notify.js";
import {
  parsePayload,
  snapshotOf,
  toDecisionDto,
  type DecisionEntityRow,
} from "./decisions.mappers.js";

/**
 * Stage 3.11.11 lifecycle & governance: guarded transitions
 * (DECISION_LIFECYCLE_TRANSITIONS), reviewer assignment + decide
 * loop (request-changes returns to PROPOSED), separation of duties
 * (requester ≠ approver; only the assigned reviewer may decide when
 * one is set). APPROVED immutability lives in updateDecision.
 * Every transition writes a revision + audit event.
 */

type ReviewRow = {
  id: string;
  decisionId: string;
  reviewerId: string;
  status: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toReviewDto(row: ReviewRow): DecisionReviewDto {
  return {
    id: row.id,
    decisionId: row.decisionId,
    reviewerId: row.reviewerId,
    status: row.status as DecisionReviewDto["status"],
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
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
      entity: "decision",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function transitionAuditAction(target: DecisionLifecycleStatus): string {
  switch (target) {
    case "PROPOSED":
      return DECISION_EVENTS[1];
    case "APPROVED":
      return DECISION_EVENTS[2];
    case "REJECTED":
      return DECISION_EVENTS[3];
    case "SUPERSEDED":
      return DECISION_EVENTS[4];
    default:
      return DECISION_EVENTS[6];
  }
}

@Injectable()
export class DecisionsLifecycleService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  private async loadRow(decisionId: string, userId: string) {
    const row = await prisma.productEntity.findUnique({ where: { id: decisionId } });
    if (!row || row.type !== "DECISION") {
      throw new NotFoundException("Decision not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.authz.assertRole(role, "member", "drive decision lifecycle");
    return { row: row as unknown as DecisionEntityRow & { createdBy: string }, project };
  }

  private requesterOf(row: DecisionEntityRow & { createdBy: string }): string {
    const payload = parsePayload(row.payloadJson);
    return typeof payload.ownerId === "string" && payload.ownerId ? payload.ownerId : row.createdBy;
  }

  private assignedReviewer(row: DecisionEntityRow): string | null {
    const payload = parsePayload(row.payloadJson);
    return typeof payload.reviewerId === "string" && payload.reviewerId ? payload.reviewerId : null;
  }

  /**
   * Applies a lifecycle change with optimistic version check,
   * revision snapshot, and audit event. Assumes guards already ran.
   */
  private async applyTransition(
    userId: string,
    row: DecisionEntityRow,
    workspaceId: string,
    target: DecisionLifecycleStatus,
    expectedVersion: number,
    note: string | undefined,
    current: DecisionLifecycleStatus,
  ): Promise<DecisionDto> {
    const payload: Record<string, unknown> = { ...parsePayload(row.payloadJson) };
    payload.lifecycleStatus = target;
    if (target === "APPROVED") payload.approvedBy = userId;
    const validated = parseEntityPayload("DECISION", payload);
    const result = await prisma.productEntity.updateMany({
      where: { id: row.id, version: expectedVersion },
      data: {
        payloadJson: JSON.stringify(validated),
        updatedBy: userId,
        version: { increment: 1 },
      },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Decision was modified by someone else. Reload it and try again.",
      );
    }
    const updated = (await prisma.productEntity.findUnique({
      where: { id: row.id },
    })) as unknown as DecisionEntityRow;
    await prisma.decisionRevision.create({
      data: {
        decisionId: row.id,
        projectId: row.projectId,
        version: expectedVersion + 1,
        snapshotJson: JSON.stringify(snapshotOf(updated)),
        changeReason: `lifecycle:${current}->${target}`,
        actorId: userId,
      },
    });
    await writeAudit(userId, transitionAuditAction(target), row.id, workspaceId, {
      from: current,
      to: target,
      ...(note ? { note } : {}),
    });
    const count = await prisma.decisionEvidence.count({ where: { decisionId: row.id } });
    return toDecisionDto(updated, count);
  }

  async transition(
    userId: string,
    decisionId: string,
    input: DecisionLifecycleTransitionInput,
  ): Promise<DecisionDto> {
    const { row, project } = await this.loadRow(decisionId, userId);
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing decisions.");
    }
    const current = toDecisionDto(row).status;
    const allowed = DECISION_LIFECYCLE_TRANSITIONS[current];
    if (!allowed.includes(input.action)) {
      throw new BadRequestException(
        `Cannot transition from ${current} to ${input.action}. Allowed: ${
          allowed.join(", ") || "(none)"
        }.`,
      );
    }
    if (input.action === "APPROVED") {
      const reviewerId = this.assignedReviewer(row);
      if (reviewerId && reviewerId !== userId) {
        throw new ForbiddenException("Only the assigned reviewer can approve this decision.");
      }
      if (userId === this.requesterOf(row)) {
        throw new BadRequestException(
          "Separation of duties: the decision requester cannot approve their own decision.",
        );
      }
    }
    if (input.action === "REJECTED") {
      const reviewerId = this.assignedReviewer(row);
      if (reviewerId && reviewerId !== userId) {
        throw new ForbiddenException("Only the assigned reviewer can reject this decision.");
      }
    }
    const dto = await this.applyTransition(
      userId,
      row,
      project.workspaceId,
      input.action,
      input.expectedVersion,
      input.note,
      current,
    );
    await notifyDecisionUsers(this.tasks, {
      workspaceId: project.workspaceId,
      projectId: row.projectId,
      recipients: [this.requesterOf(row), this.assignedReviewer(row)],
      kind: "decision.status_changed",
      title: `Decision ${dto.decisionKey ?? dto.id} is now ${input.action}`,
      body: `Transitioned ${current} -> ${input.action}`,
      entityKind: "decision",
      entityId: row.id,
      actorId: userId,
    });
    return dto;
  }

  async createReview(
    userId: string,
    decisionId: string,
    input: CreateDecisionReviewInput,
  ): Promise<DecisionReviewDto> {
    const { row, project } = await this.loadRow(decisionId, userId);
    const current = toDecisionDto(row).status;
    if (current === "ARCHIVED") {
      throw new ConflictException("Archived decisions cannot take new reviews.");
    }
    const review = await prisma.decisionReview.create({
      data: {
        decisionId: row.id,
        projectId: row.projectId,
        reviewerId: input.reviewerId,
        status: "PENDING",
        note: input.note ?? null,
      },
    });
    // Assignment is part of the decision record: payload reviewerId.
    const payload: Record<string, unknown> = { ...parsePayload(row.payloadJson) };
    payload.reviewerId = input.reviewerId;
    const validated = parseEntityPayload("DECISION", payload);
    const result = await prisma.productEntity.updateMany({
      where: { id: row.id, version: row.version },
      data: {
        payloadJson: JSON.stringify(validated),
        updatedBy: userId,
        version: { increment: 1 },
      },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Decision was modified by someone else. Reload it and try again.",
      );
    }
    const updated = (await prisma.productEntity.findUnique({
      where: { id: row.id },
    })) as unknown as DecisionEntityRow;
    await prisma.decisionRevision.create({
      data: {
        decisionId: row.id,
        projectId: row.projectId,
        version: row.version + 1,
        snapshotJson: JSON.stringify(snapshotOf(updated)),
        changeReason: "reviewer-assigned",
        actorId: userId,
      },
    });
    await writeAudit(userId, DECISION_EVENTS[5], row.id, project.workspaceId, {
      reviewId: review.id,
      reviewerId: input.reviewerId,
    });
    await notifyDecisionUsers(this.tasks, {
      workspaceId: project.workspaceId,
      projectId: row.projectId,
      recipients: [input.reviewerId],
      kind: "decision.review_requested",
      title: "Review requested on a decision",
      body: input.note ?? null,
      entityKind: "decision",
      entityId: row.id,
      actorId: userId,
    });
    return toReviewDto(review);
  }

  async listReviews(userId: string, decisionId: string): Promise<DecisionReviewDto[]> {
    const { row } = await this.loadRow(decisionId, userId);
    const rows = await prisma.decisionReview.findMany({
      where: { decisionId: row.id },
      orderBy: { createdAt: "asc" },
      take: 100,
    });
    return rows.map(toReviewDto);
  }

  async decideReview(
    userId: string,
    decisionId: string,
    reviewId: string,
    input: DecideDecisionReviewInput,
  ): Promise<DecisionReviewDto> {
    const { row, project } = await this.loadRow(decisionId, userId);
    const review = await prisma.decisionReview.findUnique({ where: { id: reviewId } });
    if (!review || review.decisionId !== row.id) {
      throw new NotFoundException("Review not found");
    }
    if (userId !== review.reviewerId) {
      throw new ForbiddenException("Only the assigned reviewer can decide this review.");
    }
    if (review.status !== "PENDING") {
      throw new ConflictException("This review has already been decided.");
    }
    const current = toDecisionDto(row).status;
    if (current !== "IN_REVIEW") {
      throw new ConflictException(
        `Decision must be IN_REVIEW for a review decision (currently ${current}).`,
      );
    }
    if (input.status === "APPROVED" && userId === this.requesterOf(row)) {
      throw new BadRequestException(
        "Separation of duties: the decision requester cannot approve their own decision.",
      );
    }
    const target: DecisionLifecycleStatus =
      input.status === "APPROVED"
        ? "APPROVED"
        : input.status === "REJECTED"
          ? "REJECTED"
          : "PROPOSED";
    const updatedReview = await prisma.decisionReview.update({
      where: { id: reviewId },
      data: { status: input.status, note: input.note ?? review.note },
    });
    await this.applyTransition(
      userId,
      row,
      project.workspaceId,
      target,
      row.version,
      input.note,
      current,
    );
    return toReviewDto(updatedReview);
  }
}
