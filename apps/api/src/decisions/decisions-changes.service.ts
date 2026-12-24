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
  CHANGE_EVENTS,
  CHANGE_REQUEST_AUDIT_ENTITY,
  CHANGE_REQUEST_TRANSITIONS,
  type ChangeOperation,
  type ChangeRequestDto,
  type ChangeRequestListQuery,
  type ChangeRequestStatus,
  type CreateChangeRequestInput,
  type ChangeRequestTransitionInput,
  type ImpactAssessment,
  type UpdateChangeRequestInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Stage 3.11.12 change request management: structured proposals
 * tracked INDEPENDENTLY from the product entities they target.
 * Lifecycle transitions only record tracking status — applying
 * operations to entities arrives in 3.11.13+ (detection/impact/
 * application waves). Operations + impact shapes are frozen in
 * shared contracts and stored verbatim.
 */

type ChangeRow = {
  id: string;
  projectId: string;
  workspaceId: string;
  changeKey: string | null;
  title: string;
  description: string | null;
  reason: string;
  initiatingDecisionId: string | null;
  status: string;
  requesterId: string;
  reviewerId: string | null;
  targetEntityIdsJson: string;
  operationsJson: string;
  impactAssessmentJson: string | null;
  expectedVersionsJson: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

function parseJsonArray(text: string): string[] {
  try {
    const v = JSON.parse(text) as unknown;
    return Array.isArray(v) ? (v.filter((x) => typeof x === "string") as string[]) : [];
  } catch {
    return [];
  }
}
function parseJsonUnknown(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
function parseJsonRecord(text: string): Record<string, number> {
  const v = parseJsonUnknown(text);
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "number") out[k] = val;
  }
  return out;
}

function toDto(row: ChangeRow): ChangeRequestDto {
  const ops = parseJsonUnknown(row.operationsJson);
  const impact = row.impactAssessmentJson
    ? (parseJsonUnknown(row.impactAssessmentJson) as ImpactAssessment | null)
    : null;
  return {
    id: row.id,
    changeKey: row.changeKey,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description,
    reason: row.reason,
    initiatingDecisionId: row.initiatingDecisionId,
    status: row.status as ChangeRequestStatus,
    requesterId: row.requesterId,
    reviewerId: row.reviewerId,
    targetEntityIds: parseJsonArray(row.targetEntityIdsJson),
    operations: Array.isArray(ops) ? (ops as ChangeOperation[]) : [],
    impactAssessment: impact && typeof impact === "object" ? impact : null,
    expectedVersions: parseJsonRecord(row.expectedVersionsJson),
    version: row.version,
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
      entity: CHANGE_REQUEST_AUDIT_ENTITY,
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function transitionAuditAction(target: ChangeRequestStatus): string {
  switch (target) {
    case "ANALYZING":
    case "READY_FOR_REVIEW":
      return CHANGE_EVENTS[1];
    case "APPROVED":
      return CHANGE_EVENTS[2];
    case "REJECTED":
      return CHANGE_EVENTS[3];
    case "APPLIED":
      return CHANGE_EVENTS[4];
    case "FAILED":
      return CHANGE_EVENTS[5];
    case "CANCELLED":
      return CHANGE_EVENTS[7];
    default:
      return CHANGE_EVENTS[6];
  }
}

const EDITABLE_STATUSES: ReadonlySet<ChangeRequestStatus> = new Set([
  "DRAFT",
  "ANALYZING",
  "REJECTED",
]);

@Injectable()
export class ChangeRequestsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadProject(projectId: string, userId: string, write: boolean) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    if (write) this.authz.assertRole(role, "member", "manage change requests");
    return { project, role };
  }

  private async loadRow(id: string, userId: string, write: boolean) {
    const row = await prisma.changeRequest.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Change request not found");
    const { project } = await this.loadProject(row.projectId, userId, write);
    return { row: row as unknown as ChangeRow, project };
  }

  private async assertEntitiesInProject(ids: string[], projectId: string) {
    if (ids.length === 0) return;
    const rows = await prisma.productEntity.findMany({
      where: { id: { in: ids }, projectId },
      select: { id: true },
    });
    if (rows.length !== new Set(ids).size) {
      throw new BadRequestException("Referenced entities must belong to this project");
    }
  }

  private async nextChangeKey(projectId: string): Promise<string> {
    const rows = await prisma.changeRequest.findMany({
      where: { projectId, changeKey: { not: null } },
      select: { changeKey: true },
      take: 1000,
    });
    let max = 0;
    for (const r of rows) {
      const m = /^CHG-(\d+)$/.exec(r.changeKey ?? "");
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `CHG-${String(max + 1).padStart(3, "0")}`;
  }

  async createChangeRequest(
    userId: string,
    projectId: string,
    input: CreateChangeRequestInput,
  ): Promise<ChangeRequestDto> {
    const { project } = await this.loadProject(projectId, userId, true);
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived.");
    }
    const targetIds = new Set<string>(input.targetEntityIds ?? []);
    for (const op of input.operations ?? []) {
      if (op.targetEntityId) targetIds.add(op.targetEntityId);
    }
    if (input.initiatingDecisionId) targetIds.add(input.initiatingDecisionId);
    await this.assertEntitiesInProject([...targetIds], projectId);

    const created = await prisma.changeRequest.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        changeKey: await this.nextChangeKey(projectId),
        title: input.title,
        description: input.description ?? null,
        reason: input.reason,
        initiatingDecisionId: input.initiatingDecisionId ?? null,
        status: "DRAFT",
        requesterId: userId,
        reviewerId: input.reviewerId ?? null,
        targetEntityIdsJson: JSON.stringify(input.targetEntityIds ?? []),
        operationsJson: JSON.stringify(input.operations ?? []),
        expectedVersionsJson: JSON.stringify(input.expectedVersions ?? {}),
      },
    });
    await writeAudit(userId, CHANGE_EVENTS[0], created.id, project.workspaceId, {
      changeKey: created.changeKey,
    });
    return toDto(created as unknown as ChangeRow);
  }

  async getChangeRequest(userId: string, id: string): Promise<ChangeRequestDto> {
    const { row } = await this.loadRow(id, userId, false);
    return toDto(row);
  }

  async listChangeRequests(
    userId: string,
    projectId: string,
    query: ChangeRequestListQuery,
  ): Promise<ChangeRequestDto[]> {
    await this.loadProject(projectId, userId, false);
    const rows = await prisma.changeRequest.findMany({
      where: { projectId, ...(query.status ? { status: query.status } : {}) },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    return rows.map((r) => toDto(r as unknown as ChangeRow));
  }

  async updateChangeRequest(
    userId: string,
    id: string,
    input: UpdateChangeRequestInput,
  ): Promise<ChangeRequestDto> {
    const { row, project } = await this.loadRow(id, userId, true);
    const current = row.status as ChangeRequestStatus;
    if (!EDITABLE_STATUSES.has(current)) {
      throw new ConflictException(
        `Change requests in ${current} cannot be revised. Return it to a working state first.`,
      );
    }
    const targetIds = new Set<string>(input.targetEntityIds ?? []);
    for (const op of input.operations ?? []) {
      if (op.targetEntityId) targetIds.add(op.targetEntityId);
    }
    if (input.initiatingDecisionId) targetIds.add(input.initiatingDecisionId);
    await this.assertEntitiesInProject([...targetIds], row.projectId);

    const data: Record<string, unknown> = { version: { increment: 1 } };
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.reason !== undefined) data.reason = input.reason;
    if (input.initiatingDecisionId !== undefined)
      data.initiatingDecisionId = input.initiatingDecisionId;
    if (input.reviewerId !== undefined) data.reviewerId = input.reviewerId;
    if (input.targetEntityIds !== undefined)
      data.targetEntityIdsJson = JSON.stringify(input.targetEntityIds);
    if (input.operations !== undefined) data.operationsJson = JSON.stringify(input.operations);
    if (input.impactAssessment !== undefined)
      data.impactAssessmentJson =
        input.impactAssessment === null ? null : JSON.stringify(input.impactAssessment);
    if (input.expectedVersions !== undefined)
      data.expectedVersionsJson = JSON.stringify(input.expectedVersions);

    const result = await prisma.changeRequest.updateMany({
      where: { id, version: input.expectedVersion },
      data,
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Change request was modified by someone else. Reload it and try again.",
      );
    }
    await writeAudit(userId, CHANGE_EVENTS[6], id, project.workspaceId, {
      fromVersion: input.expectedVersion,
    });
    const updated = await prisma.changeRequest.findUnique({ where: { id } });
    return toDto(updated as unknown as ChangeRow);
  }

  async transitionChangeRequest(
    userId: string,
    id: string,
    input: ChangeRequestTransitionInput,
  ): Promise<ChangeRequestDto> {
    const { row, project } = await this.loadRow(id, userId, true);
    const current = row.status as ChangeRequestStatus;
    const allowed = CHANGE_REQUEST_TRANSITIONS[current];
    if (!allowed.includes(input.action)) {
      throw new BadRequestException(
        `Cannot transition from ${current} to ${input.action}. Allowed: ${
          allowed.join(", ") || "(none)"
        }.`,
      );
    }
    if (input.action === "APPROVED") {
      if (row.reviewerId && row.reviewerId !== userId) {
        throw new ForbiddenException("Only the assigned reviewer can approve this change request.");
      }
      if (userId === row.requesterId) {
        throw new BadRequestException(
          "Separation of duties: the requester cannot approve their own change request.",
        );
      }
    }
    const result = await prisma.changeRequest.updateMany({
      where: { id, version: input.expectedVersion },
      data: { status: input.action, version: { increment: 1 } },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Change request was modified by someone else. Reload it and try again.",
      );
    }
    await writeAudit(userId, transitionAuditAction(input.action), id, project.workspaceId, {
      from: current,
      to: input.action,
      ...(input.note ? { note: input.note } : {}),
    });
    const updated = await prisma.changeRequest.findUnique({ where: { id } });
    return toDto(updated as unknown as ChangeRow);
  }
}
