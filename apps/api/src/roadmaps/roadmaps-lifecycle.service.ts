import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  ROADMAP_LIFECYCLE_TRANSITIONS,
  type CreateRoadmapApprovalRequestInput,
  type DecideRoadmapApprovalRequestInput,
  type RoadmapApprovalRequestDto,
  type RoadmapDto,
  type RoadmapLifecycleStatus,
  type RoadmapLifecycleTransitionInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  parsePayload,
  snapshotOf,
  toRoadmapDto,
  type RoadmapEntityRow,
} from "./roadmaps.mappers.js";

/**
 * Stage 3.9.18 lifecycle + approval flow. Lifecycle transitions are
 * payload writes validated against ROADMAP_LIFECYCLE_TRANSITIONS
 * (invalid → 400, version conflict → 409) and recorded as revisions.
 * Approval requests move DRAFT→IN_REVIEW on creation; an APPROVED
 * decision moves IN_REVIEW→APPROVED, REJECTED returns to DRAFT. The
 * requester cannot decide their own request.
 */

type ApprovalRow = {
  id: string;
  roadmapId: string;
  status: string;
  note: string | null;
  requestedById: string;
  decidedById: string | null;
  decisionNote: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function toApprovalDto(row: ApprovalRow): RoadmapApprovalRequestDto {
  return {
    id: row.id,
    roadmapId: row.roadmapId,
    status: row.status as RoadmapApprovalRequestDto["status"],
    note: row.note,
    requestedById: row.requestedById,
    decidedById: row.decidedById,
    decisionNote: row.decisionNote,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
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
      entity: "roadmap",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

export function currentLifecycle(row: {
  payloadJson: string;
  status: string;
}): RoadmapLifecycleStatus {
  const v = parsePayload(row.payloadJson).lifecycleStatus;
  const allowed: RoadmapLifecycleStatus[] = [
    "DRAFT",
    "IN_REVIEW",
    "APPROVED",
    "ACTIVE",
    "SUPERSEDED",
    "ARCHIVED",
  ];
  if (typeof v === "string" && (allowed as string[]).includes(v)) {
    return v as RoadmapLifecycleStatus;
  }
  return row.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
}

@Injectable()
export class RoadmapsLifecycleService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(roadmapId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) {
      this.authz.assertRole(role, "member", "manage roadmap lifecycle and approvals");
    }
    return row;
  }

  private async recordRevision(
    row: { id: string; projectId: string },
    userId: string,
    changeReason: string,
  ): Promise<void> {
    const fresh = await prisma.productEntity.findUniqueOrThrow({ where: { id: row.id } });
    await prisma.roadmapRevision.create({
      data: {
        entityId: row.id,
        projectId: row.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(snapshotOf(fresh as unknown as RoadmapEntityRow)),
        changeReason,
        createdById: userId,
      },
    });
  }

  /** Validated lifecycle write; shared by endpoint + approval side-effects. */
  async applyTransition(
    row: {
      id: string;
      projectId: string;
      workspaceId: string;
      payloadJson: string;
      status: string;
    },
    to: RoadmapLifecycleStatus,
    userId: string,
    expectedVersion?: number,
  ): Promise<void> {
    const from = currentLifecycle(row);
    if (!ROADMAP_LIFECYCLE_TRANSITIONS[from].includes(to)) {
      throw new BadRequestException(
        `Cannot transition roadmap from ${from} to ${to}. Allowed: ${
          ROADMAP_LIFECYCLE_TRANSITIONS[from].join(", ") || "none"
        }.`,
      );
    }
    const validated = parseEntityPayload("ROADMAP", {
      ...parsePayload(row.payloadJson),
      lifecycleStatus: to,
    });
    const updated = await prisma.productEntity.updateMany({
      where: expectedVersion ? { id: row.id, version: expectedVersion } : { id: row.id },
      data: {
        payloadJson: JSON.stringify(validated),
        updatedBy: userId,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ConflictException("Roadmap version conflict — reload before transitioning.");
    }
    await this.recordRevision(row, userId, `lifecycle:${from}->${to}`);
    await writeAudit(userId, "roadmap.lifecycle.changed", row.id, row.workspaceId, { from, to });
  }

  async transition(
    userId: string,
    roadmapId: string,
    input: RoadmapLifecycleTransitionInput,
  ): Promise<RoadmapDto> {
    const row = await this.loadRoadmapRow(roadmapId, userId, true);
    await this.applyTransition(row, input.action, userId, input.expectedVersion);
    const fresh = await prisma.productEntity.findUniqueOrThrow({ where: { id: roadmapId } });
    return toRoadmapDto(fresh as unknown as RoadmapEntityRow);
  }

  /** Creates a PENDING request; DRAFT roadmaps move to IN_REVIEW. */
  async requestReview(
    userId: string,
    roadmapId: string,
    note?: string,
  ): Promise<RoadmapApprovalRequestDto> {
    const row = await this.loadRoadmapRow(roadmapId, userId, true);
    const created = await prisma.roadmapApprovalRequest.create({
      data: {
        roadmapId,
        projectId: row.projectId,
        status: "PENDING",
        note: note ?? null,
        requestedById: userId,
      },
    });
    const lifecycle = currentLifecycle(row);
    if (lifecycle === "DRAFT") {
      const fresh = await prisma.productEntity.findUniqueOrThrow({ where: { id: roadmapId } });
      await this.applyTransition(fresh, "IN_REVIEW", userId);
    }
    await writeAudit(userId, "roadmap.review.requested", roadmapId, row.workspaceId, {
      approvalRequestId: created.id,
      note: note ?? null,
    });
    return toApprovalDto(created);
  }

  async createApprovalRequest(
    userId: string,
    roadmapId: string,
    input: CreateRoadmapApprovalRequestInput,
  ): Promise<RoadmapApprovalRequestDto> {
    return this.requestReview(userId, roadmapId, input.note);
  }

  async listApprovalRequests(
    userId: string,
    roadmapId: string,
  ): Promise<RoadmapApprovalRequestDto[]> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    const rows = await prisma.roadmapApprovalRequest.findMany({
      where: { roadmapId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toApprovalDto);
  }

  async decide(
    userId: string,
    roadmapId: string,
    requestId: string,
    input: DecideRoadmapApprovalRequestInput,
  ): Promise<RoadmapApprovalRequestDto> {
    const row = await this.loadRoadmapRow(roadmapId, userId, true);
    const existing = await prisma.roadmapApprovalRequest.findFirst({
      where: { id: requestId, roadmapId },
    });
    if (!existing) throw new NotFoundException("Approval request not found");
    if (existing.status !== "PENDING") {
      throw new ConflictException(`Approval request already decided (${existing.status}).`);
    }
    if (existing.requestedById === userId) {
      throw new BadRequestException("You cannot decide your own approval request.");
    }
    const updated = await prisma.roadmapApprovalRequest.update({
      where: { id: requestId },
      data: {
        status: input.decision,
        decidedById: userId,
        decisionNote: input.note ?? null,
        decidedAt: new Date(),
      },
    });
    const fresh = await prisma.productEntity.findUniqueOrThrow({ where: { id: roadmapId } });
    const lifecycle = currentLifecycle(fresh);
    if (lifecycle === "IN_REVIEW") {
      await this.applyTransition(
        fresh,
        input.decision === "APPROVED" ? "APPROVED" : "DRAFT",
        userId,
      );
    }
    await writeAudit(userId, "roadmap.approval.decided", roadmapId, row.workspaceId, {
      approvalRequestId: requestId,
      decision: input.decision,
    });
    return toApprovalDto(updated);
  }
}
