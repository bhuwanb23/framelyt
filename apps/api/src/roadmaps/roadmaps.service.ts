import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  ROADMAP_EVENT,
  type CreateRoadmapInput,
  type CreateRoadmapItemInput,
  type RoadmapDto,
  type RoadmapHierarchyNode,
  type RoadmapItemDto,
  type RoadmapListQuery,
  type UpdateRoadmapInput,
  type UpdateRoadmapItemInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  itemStatusToEntityStatus,
  parsePayload,
  snapshotOf,
  toRoadmapDto,
  toRoadmapItemDto,
  type RoadmapEntityRow,
} from "./roadmaps.mappers.js";

function setOrDelete(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value === undefined) return;
  if (value === null) {
    delete target[key];
    return;
  }
  target[key] = value;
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

export interface RoadmapHistoryEntry {
  version: number;
  title: string;
  status: string;
  changeReason: string | null;
  createdById: string;
  createdAt: string;
  snapshot: Record<string, unknown>;
}

/**
 * Stage 3.9 roadmap service. Roadmaps and items are ProductEntity rows
 * (types ROADMAP / ROADMAP_ITEM) created via direct prisma (mirrors
 * RequirementsService): strict payload validation, revision-per-update,
 * optimistic concurrency, parent cycle checks. Dependencies live in the
 * Relationship engine (read here as derived dependencyIds; CRUD in Wave D).
 */
@Injectable()
export class RoadmapsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(entityId: string): Promise<RoadmapEntityRow> {
    const row = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!row || row.type !== "ROADMAP") throw new NotFoundException("Roadmap not found");
    return row as unknown as RoadmapEntityRow;
  }

  private async loadItemRow(entityId: string): Promise<RoadmapEntityRow> {
    const row = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!row || row.type !== "ROADMAP_ITEM") {
      throw new NotFoundException("Roadmap item not found");
    }
    return row as unknown as RoadmapEntityRow;
  }

  /** Parent must be a ROADMAP_ITEM in the same roadmap; walks ancestors to reject cycles. */
  private async assertValidParent(
    roadmapId: string,
    parentId: string | null,
    selfId?: string,
  ): Promise<void> {
    if (!parentId) return;
    if (selfId && parentId === selfId) {
      throw new BadRequestException("An item cannot be its own parent.");
    }
    let cursor: string | null = parentId;
    for (let depth = 0; cursor && depth < 50; depth++) {
      if (selfId && cursor === selfId) {
        throw new BadRequestException("Hierarchy cycle detected.");
      }
      const row = await prisma.productEntity.findUnique({
        where: { id: cursor },
        select: { type: true, payloadJson: true },
      });
      if (!row || row.type !== "ROADMAP_ITEM") {
        throw new NotFoundException("Parent item not found in this roadmap");
      }
      const payload = parsePayload(row.payloadJson);
      if (payload.roadmapId !== roadmapId) {
        throw new NotFoundException("Parent item not found in this roadmap");
      }
      cursor = typeof payload.parentId === "string" ? payload.parentId : null;
    }
  }

  async createRoadmap(
    userId: string,
    projectId: string,
    input: CreateRoadmapInput,
  ): Promise<RoadmapDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create roadmaps");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before creating roadmaps.");
    }
    const base: Record<string, unknown> = {};
    setOrDelete(base, "description", input.description);
    setOrDelete(base, "planningHorizon", input.planningHorizon);
    if (input.ownerId) base.ownerId = input.ownerId;
    setOrDelete(base, "assumptions", input.assumptions);
    setOrDelete(base, "risks", input.risks);
    setOrDelete(base, "missingInputs", input.missingInputs);
    setOrDelete(base, "hypothetical", input.hypothetical);
    setOrDelete(base, "lineage", input.lineage);
    // Stage 3.9.18: new roadmaps start their lifecycle as DRAFT.
    base.lifecycleStatus = "DRAFT";
    const payload = parseEntityPayload("ROADMAP", base);
    const row = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId,
        type: "ROADMAP",
        title: input.title,
        status: "ACTIVE",
        payloadJson: JSON.stringify(payload),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    await prisma.roadmapRevision.create({
      data: {
        entityId: row.id,
        projectId,
        version: row.version,
        snapshotJson: JSON.stringify(snapshotOf(row as unknown as RoadmapEntityRow)),
        changeReason: null,
        createdById: userId,
      },
    });
    await writeAudit(userId, ROADMAP_EVENT.created, row.id, project.workspaceId, {});
    return toRoadmapDto(row as unknown as RoadmapEntityRow);
  }

  async listRoadmaps(
    userId: string,
    projectId: string,
    query: RoadmapListQuery = {},
  ): Promise<RoadmapDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = (await prisma.productEntity.findMany({
      where: { projectId, type: "ROADMAP" },
      orderBy: { createdAt: "asc" },
      take: 500,
    })) as unknown as RoadmapEntityRow[];
    const dtos = rows.map(toRoadmapDto);
    if (!query.search) return dtos;
    const needle = query.search.toLowerCase();
    return dtos.filter((d) => d.title.toLowerCase().includes(needle));
  }

  async getRoadmap(userId: string, entityId: string): Promise<RoadmapDto> {
    const row = await this.loadRoadmapRow(entityId);
    await this.authz.assertProjectAccess(userId, row.projectId);
    return toRoadmapDto(row);
  }

  async updateRoadmap(
    userId: string,
    entityId: string,
    input: UpdateRoadmapInput,
  ): Promise<RoadmapDto> {
    const row = await this.loadRoadmapRow(entityId);
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.authz.assertRole(role, "member", "modify roadmaps");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing roadmaps.");
    }
    const merged: Record<string, unknown> = { ...parsePayload(row.payloadJson) };
    setOrDelete(merged, "description", input.description);
    setOrDelete(merged, "planningHorizon", input.planningHorizon);
    setOrDelete(merged, "ownerId", input.ownerId);
    const payload = parseEntityPayload("ROADMAP", merged);
    const result = await prisma.productEntity.updateMany({
      where: { id: entityId, version: input.expectedVersion },
      data: {
        version: { increment: 1 },
        title: input.title ?? row.title,
        payloadJson: JSON.stringify(payload),
        updatedBy: userId,
      },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Roadmap changed since you loaded it (version conflict). Reload and try again.",
      );
    }
    const fresh = (await prisma.productEntity.findUnique({
      where: { id: entityId },
    })) as unknown as RoadmapEntityRow;
    await prisma.roadmapRevision.create({
      data: {
        entityId,
        projectId: row.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(snapshotOf(fresh)),
        changeReason: null,
        createdById: userId,
      },
    });
    await writeAudit(userId, ROADMAP_EVENT.updated, entityId, project.workspaceId, {});
    return toRoadmapDto(fresh);
  }

  async getRoadmapHistory(userId: string, entityId: string): Promise<RoadmapHistoryEntry[]> {
    const row = await this.loadRoadmapRow(entityId);
    await this.authz.assertProjectAccess(userId, row.projectId);
    const revisions = await prisma.roadmapRevision.findMany({
      where: { entityId },
      orderBy: { version: "desc" },
      take: 100,
    });
    return revisions.map((rev) => {
      let snapshot: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(rev.snapshotJson);
        if (parsed && typeof parsed === "object") {
          snapshot = parsed as Record<string, unknown>;
        }
      } catch {
        snapshot = {};
      }
      return {
        version: rev.version,
        title: typeof snapshot.title === "string" ? snapshot.title : "",
        status: typeof snapshot.status === "string" ? snapshot.status : "",
        changeReason: rev.changeReason,
        createdById: rev.createdById,
        createdAt: rev.createdAt.toISOString(),
        snapshot,
      };
    });
  }

  async createRoadmapItem(userId: string, input: CreateRoadmapItemInput): Promise<RoadmapItemDto> {
    const roadmap = await this.loadRoadmapRow(input.roadmapId);
    const { project, role } = await this.authz.assertProjectAccess(userId, roadmap.projectId);
    this.authz.assertRole(role, "member", "create roadmap items");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating roadmap items.",
      );
    }
    if (input.parentId) {
      await this.assertValidParent(input.roadmapId, input.parentId);
    }
    const base: Record<string, unknown> = {
      roadmapId: input.roadmapId,
      itemType: input.itemType,
      planningStatus: "PROPOSED",
    };
    setOrDelete(base, "description", input.description);
    setOrDelete(base, "parentId", input.parentId);
    setOrDelete(base, "priority", input.priority);
    setOrDelete(base, "startDate", input.startDate);
    setOrDelete(base, "endDate", input.endDate);
    setOrDelete(base, "estimateValue", input.estimateValue);
    setOrDelete(base, "estimateUnit", input.estimateUnit);
    if (input.ownerId) base.ownerId = input.ownerId;
    setOrDelete(base, "nowNextLater", input.nowNextLater);
    setOrDelete(base, "targetDate", input.targetDate);
    setOrDelete(base, "committedDate", input.committedDate);
    setOrDelete(base, "dateConfidence", input.dateConfidence);
    setOrDelete(base, "prioritization", input.prioritization);
    setOrDelete(base, "taskRefs", input.taskRefs);
    const payload = parseEntityPayload("ROADMAP_ITEM", base);
    const row = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId: roadmap.projectId,
        type: "ROADMAP_ITEM",
        title: input.title,
        status: "DRAFT",
        payloadJson: JSON.stringify(payload),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    await prisma.roadmapRevision.create({
      data: {
        entityId: row.id,
        projectId: roadmap.projectId,
        version: row.version,
        snapshotJson: JSON.stringify(snapshotOf(row as unknown as RoadmapEntityRow)),
        changeReason: null,
        createdById: userId,
      },
    });
    await writeAudit(userId, ROADMAP_EVENT.itemCreated, row.id, project.workspaceId, {
      roadmapId: input.roadmapId,
      itemType: input.itemType,
    });
    return toRoadmapItemDto(row as unknown as RoadmapEntityRow);
  }

  private async withLinks(rows: RoadmapEntityRow[]): Promise<RoadmapItemDto[]> {
    const ids = rows.map((r) => r.id);
    const rels =
      ids.length === 0
        ? []
        : await prisma.relationship.findMany({
            where: {
              sourceId: { in: ids },
              type: { in: ["DEPENDS_ON", "IMPLEMENTS", "CONTRIBUTES_TO"] },
            },
            select: { sourceId: true, targetId: true, type: true },
          });
    const byType = new Map<string, Map<string, string[]>>();
    for (const rel of rels) {
      const bySource = byType.get(rel.type) ?? new Map<string, string[]>();
      bySource.set(rel.sourceId, [...(bySource.get(rel.sourceId) ?? []), rel.targetId]);
      byType.set(rel.type, bySource);
    }
    const pick = (type: string, id: string) => byType.get(type)?.get(id) ?? [];
    return rows.map((row) =>
      toRoadmapItemDto(row, {
        dependencyIds: pick("DEPENDS_ON", row.id),
        requirementIds: pick("IMPLEMENTS", row.id),
        goalIds: pick("CONTRIBUTES_TO", row.id),
      }),
    );
  }

  async listRoadmapItems(userId: string, roadmapId: string): Promise<RoadmapItemDto[]> {
    const roadmap = await this.loadRoadmapRow(roadmapId);
    await this.authz.assertProjectAccess(userId, roadmap.projectId);
    const rows = (await prisma.productEntity.findMany({
      where: { projectId: roadmap.projectId, type: "ROADMAP_ITEM" },
      orderBy: { createdAt: "asc" },
      take: 500,
    })) as unknown as RoadmapEntityRow[];
    const scoped = rows.filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId);
    return this.withLinks(scoped);
  }

  async getRoadmapItem(userId: string, entityId: string): Promise<RoadmapItemDto> {
    const row = await this.loadItemRow(entityId);
    await this.authz.assertProjectAccess(userId, row.projectId);
    const [dto] = await this.withLinks([row]);
    return dto!;
  }

  async updateRoadmapItem(
    userId: string,
    entityId: string,
    input: UpdateRoadmapItemInput,
  ): Promise<RoadmapItemDto> {
    const row = await this.loadItemRow(entityId);
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.authz.assertRole(role, "member", "modify roadmap items");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before editing roadmap items.",
      );
    }
    const current = toRoadmapItemDto(row);
    const roadmapId = current.roadmapId;
    if (input.parentId !== undefined && input.parentId !== current.parentId) {
      await this.assertValidParent(roadmapId, input.parentId, entityId);
    }
    const merged: Record<string, unknown> = { ...parsePayload(row.payloadJson) };
    setOrDelete(merged, "description", input.description);
    setOrDelete(merged, "parentId", input.parentId);
    setOrDelete(merged, "planningStatus", input.planningStatus);
    setOrDelete(merged, "priority", input.priority);
    setOrDelete(merged, "startDate", input.startDate);
    setOrDelete(merged, "endDate", input.endDate);
    setOrDelete(merged, "estimateValue", input.estimateValue);
    setOrDelete(merged, "estimateUnit", input.estimateUnit);
    setOrDelete(merged, "ownerId", input.ownerId);
    setOrDelete(merged, "nowNextLater", input.nowNextLater);
    setOrDelete(merged, "targetDate", input.targetDate);
    setOrDelete(merged, "committedDate", input.committedDate);
    setOrDelete(merged, "dateConfidence", input.dateConfidence);
    setOrDelete(merged, "dateApproved", input.dateApproved);
    if (input.readinessCriteria !== undefined) {
      merged.readinessCriteria = input.readinessCriteria.map((c) => ({
        ...c,
        id: c.id || randomUUID(),
      }));
    }
    setOrDelete(merged, "prioritization", input.prioritization);
    setOrDelete(merged, "taskRefs", input.taskRefs);
    const planningStatus = input.planningStatus ?? current.planningStatus;
    const payload = parseEntityPayload("ROADMAP_ITEM", merged);
    const result = await prisma.productEntity.updateMany({
      where: { id: entityId, version: input.expectedVersion },
      data: {
        version: { increment: 1 },
        title: input.title ?? row.title,
        status: itemStatusToEntityStatus(planningStatus),
        payloadJson: JSON.stringify(payload),
        updatedBy: userId,
        archivedAt: planningStatus === "CANCELLED" ? new Date() : null,
      },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Roadmap item changed since you loaded it (version conflict). Reload and try again.",
      );
    }
    const fresh = (await prisma.productEntity.findUnique({
      where: { id: entityId },
    })) as unknown as RoadmapEntityRow;
    await prisma.roadmapRevision.create({
      data: {
        entityId,
        projectId: row.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(snapshotOf(fresh)),
        changeReason: null,
        createdById: userId,
      },
    });
    const dateFieldsTouched =
      input.targetDate !== undefined ||
      input.committedDate !== undefined ||
      input.dateConfidence !== undefined ||
      input.dateApproved !== undefined;
    const milestoneLike = current.itemType === "MILESTONE" || current.itemType === "RELEASE";
    await writeAudit(
      userId,
      milestoneLike && dateFieldsTouched
        ? ROADMAP_EVENT.milestoneChanged
        : ROADMAP_EVENT.itemUpdated,
      entityId,
      project.workspaceId,
      { roadmapId },
    );
    const [dto] = await this.withLinks([fresh]);
    return dto!;
  }

  async getRoadmapHierarchy(userId: string, roadmapId: string): Promise<RoadmapHierarchyNode[]> {
    const items = await this.listRoadmapItems(userId, roadmapId);
    const byId = new Map(items.map((item) => [item.id, item]));
    const childrenOf = new Map<string | null, RoadmapItemDto[]>();
    for (const item of items) {
      const parent = item.parentId && byId.has(item.parentId) ? item.parentId : null;
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), item]);
    }
    const build = (parentId: string | null): RoadmapHierarchyNode[] =>
      (childrenOf.get(parentId) ?? []).map((item) => ({
        item,
        children: build(item.id),
      }));
    return build(null);
  }
}
