import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  type CreateRoadmapBaselineInput,
  type RoadmapBaselineDiff,
  type RoadmapBaselineDto,
  type RoadmapRestoreOutput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { currentLifecycle } from "./roadmaps-lifecycle.service.js";
import { parsePayload, snapshotOf, type RoadmapEntityRow } from "./roadmaps.mappers.js";

/**
 * Stage 3.9.18 named baselines: immutable snapshots of roadmap +
 * items + dependency edges + links. There is deliberately no update
 * route — the only lifecycle change is ACTIVE→SUPERSEDED when a newer
 * baseline is captured. Restore is copy-forward: snapshot content is
 * written back through version-checked updates that create fresh
 * revisions (history is preserved, never rewritten).
 */

interface BaselineSnapshotItem {
  id: string;
  title: string;
  status: string;
  payload: Record<string, unknown>;
}

interface BaselineSnapshot {
  roadmap: { title: string; payload: Record<string, unknown> };
  items: BaselineSnapshotItem[];
  edges: Array<{ sourceId: string; targetId: string }>;
  links: Array<{ sourceId: string; targetId: string; type: string }>;
}

type BaselineRow = {
  id: string;
  roadmapId: string;
  name: string;
  status: string;
  itemCount: number;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

function toBaselineDto(row: BaselineRow): RoadmapBaselineDto {
  return {
    id: row.id,
    roadmapId: row.roadmapId,
    name: row.name,
    status: row.status as RoadmapBaselineDto["status"],
    itemCount: row.itemCount,
    createdById: row.createdById,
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

const LINK_TYPES = ["IMPLEMENTS", "CONTRIBUTES_TO", "RELATES_TO"] as const;
const DIFF_FIELDS = [
  "itemType",
  "planningStatus",
  "priority",
  "estimateValue",
  "estimateUnit",
  "ownerId",
  "nowNextLater",
  "parentId",
  "description",
] as const;
const DIFF_DATE_FIELDS = ["startDate", "endDate", "targetDate", "committedDate"] as const;

@Injectable()
export class RoadmapsBaselinesService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(roadmapId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) {
      this.authz.assertRole(role, "member", "manage roadmap baselines");
    }
    return row;
  }

  private async loadBaselineRow(roadmapId: string, baselineId: string) {
    const row = await prisma.roadmapBaseline.findFirst({
      where: { id: baselineId, roadmapId },
    });
    if (!row) throw new NotFoundException("Roadmap baseline not found");
    return row;
  }

  private async loadItems(roadmapId: string, projectId: string) {
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    return rows.filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId);
  }

  private async recordRevision(
    entityId: string,
    projectId: string,
    userId: string,
    reason: string,
  ) {
    const fresh = await prisma.productEntity.findUniqueOrThrow({ where: { id: entityId } });
    await prisma.roadmapRevision.create({
      data: {
        entityId,
        projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(snapshotOf(fresh as unknown as RoadmapEntityRow)),
        changeReason: reason,
        createdById: userId,
      },
    });
  }

  async createBaseline(
    userId: string,
    roadmapId: string,
    input: CreateRoadmapBaselineInput,
  ): Promise<RoadmapBaselineDto> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const lifecycle = currentLifecycle(roadmap);
    if (lifecycle !== "APPROVED" && lifecycle !== "ACTIVE") {
      throw new ConflictException(
        `Only APPROVED or ACTIVE roadmaps can be baselined (current: ${lifecycle}).`,
      );
    }
    const itemRows = await this.loadItems(roadmapId, roadmap.projectId);
    const itemIds = itemRows.map((r) => r.id);
    const edgeRows =
      itemIds.length > 0
        ? await prisma.relationship.findMany({
            where: { type: "DEPENDS_ON", sourceId: { in: itemIds } },
            take: 5000,
          })
        : [];
    const itemIdSet = new Set(itemIds);
    const linkRows =
      itemIds.length > 0
        ? await prisma.relationship.findMany({
            where: { type: { in: [...LINK_TYPES] }, sourceId: { in: itemIds } },
            take: 5000,
          })
        : [];
    const snapshot: BaselineSnapshot = {
      roadmap: { title: roadmap.title, payload: parsePayload(roadmap.payloadJson) },
      items: itemRows.map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        payload: parsePayload(r.payloadJson),
      })),
      edges: edgeRows
        .filter((e) => itemIdSet.has(e.targetId))
        .map((e) => ({ sourceId: e.sourceId, targetId: e.targetId })),
      links: linkRows.map((l) => ({ sourceId: l.sourceId, targetId: l.targetId, type: l.type })),
    };

    const [, created] = await prisma.$transaction([
      prisma.roadmapBaseline.updateMany({
        where: { roadmapId, status: "ACTIVE" },
        data: { status: "SUPERSEDED" },
      }),
      prisma.roadmapBaseline.create({
        data: {
          roadmapId,
          projectId: roadmap.projectId,
          name: input.name,
          status: "ACTIVE",
          snapshotJson: JSON.stringify(snapshot),
          itemCount: itemRows.length,
          createdById: userId,
        },
      }),
    ]);
    const row = created as unknown as BaselineRow;
    await writeAudit(userId, "roadmap.baseline.created", roadmapId, roadmap.workspaceId, {
      baselineId: row.id,
      name: input.name,
      itemCount: itemRows.length,
    });
    return toBaselineDto(row);
  }

  async listBaselines(userId: string, roadmapId: string): Promise<RoadmapBaselineDto[]> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    const rows = await prisma.roadmapBaseline.findMany({
      where: { roadmapId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toBaselineDto);
  }

  async getBaseline(
    userId: string,
    roadmapId: string,
    baselineId: string,
  ): Promise<RoadmapBaselineDto> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    return toBaselineDto(await this.loadBaselineRow(roadmapId, baselineId));
  }

  async diff(userId: string, roadmapId: string, baselineId: string): Promise<RoadmapBaselineDiff> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, false);
    const baseline = await this.loadBaselineRow(roadmapId, baselineId);
    const snapshot = JSON.parse(baseline.snapshotJson) as BaselineSnapshot;
    const baseById = new Map(snapshot.items.map((i) => [i.id, i]));

    const currentRows = await this.loadItems(roadmapId, roadmap.projectId);
    const currentById = new Map(currentRows.map((r) => [r.id, r]));
    const isCancelled = (id: string): boolean =>
      parsePayload((currentById.get(id) as NonNullable<(typeof currentRows)[number]>).payloadJson)
        .planningStatus === "CANCELLED";

    const added: RoadmapBaselineDiff["added"] = [];
    const removed: RoadmapBaselineDiff["removed"] = [];
    const changed: RoadmapBaselineDiff["changed"] = [];

    for (const item of snapshot.items) {
      const cur = currentById.get(item.id);
      if (!cur || isCancelled(item.id)) {
        removed.push({
          itemId: item.id,
          title: item.title,
          itemType:
            (item.payload.itemType as RoadmapBaselineDiff["removed"][number]["itemType"]) ??
            "FEATURE",
        });
        continue;
      }
      const curPayload = parsePayload(cur.payloadJson);
      const fields: Record<string, { from: unknown; to: unknown }> = {};
      if (cur.title !== item.title) fields.title = { from: item.title, to: cur.title };
      for (const f of DIFF_FIELDS) {
        const from = item.payload[f] ?? null;
        const to = curPayload[f] ?? null;
        if (from !== to) fields[f] = { from, to };
      }
      for (const f of DIFF_DATE_FIELDS) {
        const fromRaw = item.payload[f];
        const toRaw = curPayload[f];
        const from = typeof fromRaw === "string" ? fromRaw.slice(0, 10) : null;
        const to = typeof toRaw === "string" ? toRaw.slice(0, 10) : null;
        if (from !== to) fields[f] = { from, to };
      }
      if (Object.keys(fields).length > 0) {
        changed.push({ itemId: item.id, title: cur.title, fields });
      }
    }
    for (const row of currentRows) {
      if (baseById.has(row.id)) continue;
      const p = parsePayload(row.payloadJson);
      if (p.planningStatus === "CANCELLED") continue;
      added.push({
        itemId: row.id,
        title: row.title,
        itemType: (p.itemType as RoadmapBaselineDiff["added"][number]["itemType"]) ?? "FEATURE",
      });
    }

    const baseEdges = new Set(snapshot.edges.map((e) => `${e.sourceId}->${e.targetId}`));
    const itemIds = currentRows.map((r) => r.id);
    const curEdgeRows =
      itemIds.length > 0
        ? await prisma.relationship.findMany({
            where: { type: "DEPENDS_ON", sourceId: { in: itemIds } },
            take: 5000,
          })
        : [];
    const curItemSet = new Set(itemIds);
    const curEdges = new Set(
      curEdgeRows
        .filter((e) => curItemSet.has(e.targetId))
        .map((e) => `${e.sourceId}->${e.targetId}`),
    );
    let dependenciesAdded = 0;
    let dependenciesRemoved = 0;
    for (const key of curEdges) if (!baseEdges.has(key)) dependenciesAdded += 1;
    for (const key of baseEdges) if (!curEdges.has(key)) dependenciesRemoved += 1;

    return {
      baselineId,
      roadmapId,
      added,
      removed,
      changed,
      dependenciesAdded,
      dependenciesRemoved,
    };
  }

  async restore(
    userId: string,
    roadmapId: string,
    baselineId: string,
  ): Promise<RoadmapRestoreOutput> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const baseline = await this.loadBaselineRow(roadmapId, baselineId);
    const snapshot = JSON.parse(baseline.snapshotJson) as BaselineSnapshot;
    const reason = `baseline-restore:${baselineId}`;

    const currentRows = await this.loadItems(roadmapId, roadmap.projectId);
    const currentById = new Map(currentRows.map((r) => [r.id, r]));

    // Roadmap title/payload (lifecycle preserved — content restore only).
    const rmPayload = parseEntityPayload("ROADMAP", {
      ...snapshot.roadmap.payload,
      lifecycleStatus: currentLifecycle(roadmap),
    });
    const rmUpdated = await prisma.productEntity.updateMany({
      where: { id: roadmapId, version: roadmap.version },
      data: {
        title: snapshot.roadmap.title,
        payloadJson: JSON.stringify(rmPayload),
        updatedBy: userId,
        version: { increment: 1 },
      },
    });
    if (rmUpdated.count === 1) {
      await this.recordRevision(roadmapId, roadmap.projectId, userId, reason);
    }

    const snapItemIds = new Set(snapshot.items.map((i) => i.id));
    let updatedItems = 0;
    let createdItems = 0;
    let cancelledItems = 0;

    for (const snapItem of snapshot.items) {
      const validated = parseEntityPayload("ROADMAP_ITEM", snapItem.payload);
      const cur = currentById.get(snapItem.id);
      if (cur) {
        const res = await prisma.productEntity.updateMany({
          where: { id: snapItem.id, version: cur.version },
          data: {
            title: snapItem.title,
            status: snapItem.status,
            payloadJson: JSON.stringify(validated),
            updatedBy: userId,
            version: { increment: 1 },
          },
        });
        if (res.count === 1) {
          updatedItems += 1;
          await this.recordRevision(snapItem.id, roadmap.projectId, userId, reason);
        }
      } else {
        await prisma.productEntity.create({
          data: {
            id: snapItem.id,
            workspaceId: roadmap.workspaceId,
            projectId: roadmap.projectId,
            type: "ROADMAP_ITEM",
            title: snapItem.title,
            status: snapItem.status,
            payloadJson: JSON.stringify(validated),
            createdBy: userId,
            updatedBy: userId,
          },
        });
        createdItems += 1;
        await this.recordRevision(snapItem.id, roadmap.projectId, userId, reason);
      }
    }

    for (const row of currentRows) {
      if (snapItemIds.has(row.id)) continue;
      const p = parsePayload(row.payloadJson);
      if (p.planningStatus === "CANCELLED") continue;
      const validated = parseEntityPayload("ROADMAP_ITEM", {
        ...p,
        planningStatus: "CANCELLED",
      });
      const res = await prisma.productEntity.updateMany({
        where: { id: row.id, version: row.version },
        data: {
          payloadJson: JSON.stringify(validated),
          updatedBy: userId,
          version: { increment: 1 },
        },
      });
      if (res.count === 1) {
        cancelledItems += 1;
        await this.recordRevision(row.id, roadmap.projectId, userId, reason);
      }
    }

    // Rebuild edges/links sourced from this roadmap's items.
    const allIds = [...new Set([...snapItemIds, ...currentRows.map((r) => r.id)])];
    if (allIds.length > 0) {
      await prisma.relationship.deleteMany({
        where: {
          type: { in: ["DEPENDS_ON", ...LINK_TYPES] },
          sourceId: { in: allIds },
        },
      });
    }
    if (snapshot.edges.length > 0) {
      await prisma.relationship.createMany({
        data: snapshot.edges.map((e) => ({
          sourceId: e.sourceId,
          targetId: e.targetId,
          type: "DEPENDS_ON",
          explanation: "Restored from roadmap baseline",
          createdBy: userId,
        })),
      });
    }
    if (snapshot.links.length > 0) {
      await prisma.relationship.createMany({
        data: snapshot.links.map((l) => ({
          sourceId: l.sourceId,
          targetId: l.targetId,
          type: l.type,
          explanation: "Restored from roadmap baseline",
          createdBy: userId,
        })),
      });
    }

    await writeAudit(userId, "roadmap.baseline.restored", roadmapId, roadmap.workspaceId, {
      baselineId,
      updatedItems,
      createdItems,
      cancelledItems,
      restoredDependencies: snapshot.edges.length,
      restoredLinks: snapshot.links.length,
    });

    return {
      baselineId,
      roadmapId,
      updatedItems,
      createdItems,
      cancelledItems,
      restoredDependencies: snapshot.edges.length,
      restoredLinks: snapshot.links.length,
    };
  }
}
