import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { CreateRoadmapBranchInput, RoadmapDto, RoadmapTaskRef } from "@onesource/shared";
import { parsePayload } from "./roadmaps.mappers.js";
import { RoadmapsScenariosService } from "./roadmaps-scenarios.service.js";
import { RoadmapsService } from "./roadmaps.service.js";

/**
 * Stage 3.9.20 roadmap branches: named copies of the canonical
 * roadmap (items, dependency edges, typed links) carrying lineage
 * {sourceRoadmapId, branchName} on the new roadmap's payload. The
 * branch is a fully independent roadmap afterwards — divergences in
 * either direction never propagate back.
 */

const str = (p: Record<string, unknown>, key: string): string | null =>
  typeof p[key] === "string" ? (p[key] as string) : null;
const num = (p: Record<string, unknown>, key: string): number | null =>
  typeof p[key] === "number" ? (p[key] as number) : null;

@Injectable()
export class RoadmapsBranchesService {
  constructor(
    @Inject(RoadmapsService) private readonly roadmaps: RoadmapsService,
    @Inject(RoadmapsScenariosService) private readonly scenarios: RoadmapsScenariosService,
  ) {}

  async createBranch(
    userId: string,
    roadmapId: string,
    input: CreateRoadmapBranchInput,
  ): Promise<RoadmapDto> {
    const baseline = await this.scenarios.loadBaselineForUser(userId, roadmapId, true);
    const sourceRow = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    const sourcePayload = parsePayload(sourceRow?.payloadJson ?? "{}");

    const created = await this.roadmaps.createRoadmap(userId, baseline.roadmapRow.projectId, {
      title: input.name,
      description: str(sourcePayload, "description") ?? undefined,
      planningHorizon: (str(sourcePayload, "planningHorizon") ?? undefined) as never,
      lineage: { sourceRoadmapId: roadmapId, branchName: input.name },
    });

    const idMap = new Map<string, string>();
    const resolveParent = (oldParentId: string | null): string | null =>
      oldParentId ? (idMap.get(oldParentId) ?? null) : null;

    for (const row of baseline.rows) {
      const p = parsePayload(row.payloadJson);
      const dto = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: created.id,
        title: row.title,
        description: str(p, "description") ?? undefined,
        itemType: (str(p, "itemType") ?? "FEATURE") as never,
        parentId: resolveParent(str(p, "parentId")),
        priority: num(p, "priority") ?? undefined,
        startDate: str(p, "startDate") ?? undefined,
        endDate: str(p, "endDate") ?? undefined,
        estimateValue: num(p, "estimateValue") ?? undefined,
        estimateUnit: (str(p, "estimateUnit") ?? undefined) as never,
        ownerId: str(p, "ownerId") ?? undefined,
        nowNextLater: (str(p, "nowNextLater") ?? undefined) as never,
        targetDate: str(p, "targetDate") ?? undefined,
        committedDate: str(p, "committedDate") ?? undefined,
        dateConfidence: (str(p, "dateConfidence") ?? undefined) as never,
        prioritization: (p.prioritization ?? undefined) as never,
        taskRefs: Array.isArray(p.taskRefs) ? (p.taskRefs as RoadmapTaskRef[]) : undefined,
      });
      idMap.set(row.id, dto.id);
      const criteria = p.readinessCriteria;
      if ((Array.isArray(criteria) && criteria.length > 0) || p.dateApproved === true) {
        await this.roadmaps.updateRoadmapItem(userId, dto.id, {
          readinessCriteria: Array.isArray(criteria)
            ? (criteria as Array<{ id: string; text: string; done: boolean }>)
            : undefined,
          dateApproved: p.dateApproved === true ? true : undefined,
          expectedVersion: dto.version,
        });
      }
    }

    const oldIds = baseline.rows.map((r) => r.id);
    const rels = await prisma.relationship.findMany({
      where: { sourceId: { in: oldIds } },
      take: 5000,
    });
    for (const rel of rels) {
      const newSource = idMap.get(rel.sourceId);
      if (!newSource) continue;
      const isDep = rel.type === "DEPENDS_ON";
      const newTarget = isDep ? idMap.get(rel.targetId) : rel.targetId;
      if (!newTarget) continue;
      try {
        await prisma.relationship.create({
          data: {
            sourceId: newSource,
            targetId: newTarget,
            type: rel.type,
            explanation: rel.explanation,
            createdBy: userId,
          },
        });
      } catch {
        // Duplicate/unexpected edge: branch creation continues.
      }
    }

    await prisma.auditEvent.create({
      data: {
        action: "roadmap.branch.created",
        entity: "roadmap",
        entityId: created.id,
        workspaceId: baseline.project.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({
          fromRoadmapId: roadmapId,
          branchName: input.name,
          itemCount: idMap.size,
        }),
      },
    });
    return this.roadmaps.getRoadmap(userId, created.id);
  }
}
