import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  RoadmapImpactReport,
  RoadmapImpactRoadmap,
  RoadmapImpactSuggestion,
  RoadmapImpactPreviewInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./roadmaps.mappers.js";
import {
  computeSchedule,
  workingDaysBetweenIso,
  type ScheduleEngineEdge,
  type ScheduleEngineItem,
} from "./roadmaps-schedule-engine.js";

/**
 * Stage 3.9.17 living roadmaps: requirement-change impact analysis.
 * Computed-only — finds linked items, affected milestones (ancestors
 * + downstream closure), stale links (linked before the requirement's
 * last change), a what-if schedule delta (linked items excluded),
 * and deterministic review suggestions. Canonical rows are never
 * written; applying a suggestion stays an explicit human step.
 */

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

const asString = (v: unknown): string | null => (typeof v === "string" ? v : null);
const asNumber = (v: unknown): number | null => (typeof v === "number" ? v : null);

interface ItemInfo {
  id: string;
  title: string;
  itemType: string;
  planningStatus: string;
  estimateSet: boolean;
  roadmapId: string | null;
  parentId: string | null;
}

@Injectable()
export class RoadmapsImpactService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async getForRequirement(userId: string, requirementId: string): Promise<RoadmapImpactReport> {
    const req = await prisma.productEntity.findUnique({ where: { id: requirementId } });
    if (!req || req.type !== "REQUIREMENT") {
      throw new NotFoundException("Requirement not found");
    }
    await this.authz.assertProjectAccess(userId, req.projectId);
    const report = await this.compute(req.projectId, [requirementId], undefined);
    await writeAudit(userId, "roadmap.impact.analyzed", requirementId, req.workspaceId, {
      requirementIds: [requirementId],
      roadmapIds: report.roadmaps.map((r) => r.roadmapId),
    });
    return report;
  }

  async preview(
    userId: string,
    roadmapId: string,
    input: RoadmapImpactPreviewInput,
  ): Promise<RoadmapImpactReport> {
    const roadmap = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!roadmap || roadmap.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    await this.authz.assertProjectAccess(userId, roadmap.projectId);
    const reqs = await prisma.productEntity.findMany({
      where: {
        id: { in: input.requirementIds },
        projectId: roadmap.projectId,
        type: "REQUIREMENT",
      },
      take: 100,
    });
    if (reqs.length !== new Set(input.requirementIds).size) {
      const found = new Set(reqs.map((r) => r.id));
      const missing = input.requirementIds.find((id) => !found.has(id));
      throw new NotFoundException(`Requirement not found: ${missing ?? ""}`);
    }
    const report = await this.compute(roadmap.projectId, input.requirementIds, roadmapId);
    await writeAudit(userId, "roadmap.impact.analyzed", roadmapId, roadmap.workspaceId, {
      requirementIds: input.requirementIds,
      roadmapIds: report.roadmaps.map((r) => r.roadmapId),
    });
    return report;
  }

  private async compute(
    projectId: string,
    requirementIds: string[],
    onlyRoadmapId: string | undefined,
  ): Promise<RoadmapImpactReport> {
    const reqRows = await prisma.productEntity.findMany({
      where: { id: { in: requirementIds }, projectId, type: "REQUIREMENT" },
      take: 100,
    });
    const reqById = new Map(reqRows.map((r) => [r.id, r]));
    const requirements = requirementIds
      .filter((id) => reqById.has(id))
      .map((id) => {
        const row = reqById.get(id) as NonNullable<(typeof reqRows)[number]>;
        const p = parsePayload(row.payloadJson);
        return {
          id: row.id,
          title: row.title,
          // Requirement lifecycle lives in payload.lifecycle (mapper
          // legacy fallback: entity status ACTIVE≈approved).
          lifecycleStatus:
            asString(p.lifecycle) ??
            (row.status === "ACTIVE"
              ? "APPROVED"
              : row.status === "ARCHIVED"
                ? "ARCHIVED"
                : "DRAFT"),
        };
      });

    const links = await prisma.relationship.findMany({
      where: { type: "IMPLEMENTS", targetId: { in: requirementIds } },
      take: 2000,
    });

    const itemRows = await prisma.productEntity.findMany({
      where: { projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    const items = new Map<string, ItemInfo>();
    for (const row of itemRows) {
      const p = parsePayload(row.payloadJson);
      items.set(row.id, {
        id: row.id,
        title: row.title,
        itemType: asString(p.itemType) ?? "FEATURE",
        planningStatus: asString(p.planningStatus) ?? "PROPOSED",
        estimateSet: asNumber(p.estimateValue) !== null,
        roadmapId: asString(p.roadmapId),
        parentId: asString(p.parentId),
      });
    }

    const allItemIds = [...items.keys()];
    const depRows =
      allItemIds.length > 0
        ? await prisma.relationship.findMany({
            where: { type: "DEPENDS_ON", sourceId: { in: allItemIds } },
            take: 2000,
          })
        : [];

    const linkedByRoadmap = new Map<string, Set<string>>();
    for (const link of links) {
      const info = items.get(link.sourceId);
      if (!info?.roadmapId) continue;
      if (onlyRoadmapId && info.roadmapId !== onlyRoadmapId) continue;
      const set = linkedByRoadmap.get(info.roadmapId) ?? new Set<string>();
      set.add(info.id);
      linkedByRoadmap.set(info.roadmapId, set);
    }

    const suggestions: RoadmapImpactSuggestion[] = [];
    const roadmaps: RoadmapImpactRoadmap[] = [];

    for (const [roadmapId, linkedIds] of [...linkedByRoadmap.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const roadmapItems = [...items.values()].filter((i) => i.roadmapId === roadmapId);
      const roadmapItemIds = new Set(roadmapItems.map((i) => i.id));
      const edges: ScheduleEngineEdge[] = depRows
        .filter((e) => roadmapItemIds.has(e.sourceId) && roadmapItemIds.has(e.targetId))
        .map((e) => ({ sourceId: e.sourceId, targetId: e.targetId }));

      const affectedItems = [...linkedIds]
        .map((id) => items.get(id) as ItemInfo)
        .sort((a, b) => a.title.localeCompare(b.title))
        .map((i) => ({
          itemId: i.id,
          title: i.title,
          itemType: i.itemType as RoadmapImpactRoadmap["affectedItems"][number]["itemType"],
          planningStatus:
            i.planningStatus as RoadmapImpactRoadmap["affectedItems"][number]["planningStatus"],
          reason: "linked" as const,
        }));

      // Affected milestones: parent-chain ancestors + downstream closure.
      const milestoneReasons = new Map<string, "ancestor" | "downstream">();
      for (const id of linkedIds) {
        let cursor = items.get(id)?.parentId ?? null;
        let hops = 0;
        while (cursor && hops < 50) {
          const parent = items.get(cursor);
          if (!parent) break;
          if (parent.itemType === "MILESTONE" && !milestoneReasons.has(parent.id)) {
            milestoneReasons.set(parent.id, "ancestor");
          }
          cursor = parent.parentId;
          hops += 1;
        }
      }
      const dependents = new Map<string, string[]>();
      for (const e of edges) {
        const list = dependents.get(e.targetId) ?? [];
        list.push(e.sourceId);
        dependents.set(e.targetId, list);
      }
      const seen = new Set<string>(linkedIds);
      const stack = [...linkedIds];
      while (stack.length > 0) {
        const current = stack.pop() as string;
        for (const dep of dependents.get(current) ?? []) {
          if (seen.has(dep)) continue;
          seen.add(dep);
          stack.push(dep);
          const info = items.get(dep);
          if (info?.itemType === "MILESTONE" && !milestoneReasons.has(dep)) {
            milestoneReasons.set(dep, "downstream");
          }
        }
      }
      const affectedMilestones = [...milestoneReasons.entries()]
        .map(([itemId, reason]) => ({
          itemId,
          title: (items.get(itemId) as ItemInfo).title,
          reason,
        }))
        .sort((a, b) => a.title.localeCompare(b.title));

      const staleLinks = links
        .filter((l) => {
          const info = items.get(l.sourceId);
          const req = reqById.get(l.targetId);
          return info?.roadmapId === roadmapId && req !== undefined && req.updatedAt > l.createdAt;
        })
        .map((l) => ({
          itemId: l.sourceId,
          requirementId: l.targetId,
          linkedAt: l.createdAt.toISOString(),
          requirementUpdatedAt: (
            reqById.get(l.targetId) as NonNullable<(typeof reqRows)[number]>
          ).updatedAt.toISOString(),
        }));

      // Schedule delta: baseline vs linked items excluded.
      const schedItems: ScheduleEngineItem[] = roadmapItems.map((i) => {
        const row = itemRows.find((r) => r.id === i.id) as NonNullable<(typeof itemRows)[number]>;
        const p = parsePayload(row.payloadJson);
        return {
          id: i.id,
          title: i.title,
          itemType: i.itemType,
          estimateValue: asNumber(p.estimateValue),
          estimateUnit: asString(p.estimateUnit),
          targetDate: asString(p.targetDate),
          committedDate: asString(p.committedDate),
        };
      });
      const payloadById = new Map(itemRows.map((r) => [r.id, parsePayload(r.payloadJson)]));
      const startDate =
        roadmapItems
          .map((i) => asString(payloadById.get(i.id)?.startDate)?.slice(0, 10))
          .filter((v): v is string => typeof v === "string")
          .sort()[0] ?? new Date().toISOString().slice(0, 10);
      const baseline = computeSchedule(schedItems, edges, {
        startDate,
        hoursPerDay: 8,
        holidays: [],
      });
      const kept = schedItems.filter((i) => !linkedIds.has(i.id));
      const keptIds = new Set(kept.map((i) => i.id));
      const without = computeSchedule(
        kept,
        edges.filter((e) => keptIds.has(e.sourceId) && keptIds.has(e.targetId)),
        { startDate, hoursPerDay: 8, holidays: [] },
      );

      roadmaps.push({
        roadmapId,
        affectedItems,
        affectedMilestones,
        staleLinks,
        finishDate: baseline.finishDate,
        finishWithoutLinkedItems: without.finishDate,
        finishShiftWorkingDays:
          baseline.finishDate && without.finishDate
            ? workingDaysBetweenIso(without.finishDate, baseline.finishDate, [])
            : null,
      });

      for (const stale of staleLinks) {
        const item = items.get(stale.itemId) as ItemInfo;
        const req = reqById.get(stale.requirementId) as NonNullable<(typeof reqRows)[number]>;
        suggestions.push({
          type: "STALE_LINK",
          itemId: stale.itemId,
          requirementId: stale.requirementId,
          message: `"${item.title}" was linked to "${req.title}" before its latest change; re-verify scope against the current requirement.`,
        });
      }
    }

    for (const reqInfo of requirements) {
      const lifecycle = reqInfo.lifecycleStatus ?? "DRAFT";
      const linkedItems = links
        .filter((l) => l.targetId === reqInfo.id)
        .map((l) => items.get(l.sourceId))
        .filter((i): i is ItemInfo => i !== undefined && i.roadmapId !== null);
      for (const item of linkedItems) {
        // Removed-from-scope in 3.8 lifecycle terms: SUPERSEDED/ARCHIVED
        // (OUT_OF_SCOPE/REJECTED kept for forward compatibility).
        if (
          lifecycle === "OUT_OF_SCOPE" ||
          lifecycle === "REJECTED" ||
          lifecycle === "SUPERSEDED" ||
          lifecycle === "ARCHIVED"
        ) {
          suggestions.push({
            type: "REVIEW_SCOPE",
            itemId: item.id,
            requirementId: reqInfo.id,
            message: `Requirement "${reqInfo.title}" is ${lifecycle}; review whether "${item.title}" remains in scope.`,
          });
        } else if (lifecycle !== "APPROVED") {
          suggestions.push({
            type: "REQUIREMENT_NOT_APPROVED",
            itemId: item.id,
            requirementId: reqInfo.id,
            message: `Requirement "${reqInfo.title}" is ${lifecycle}, not approved; "${item.title}" lacks an approved baseline.`,
          });
        }
        if (item.planningStatus === "COMPLETED") {
          suggestions.push({
            type: "VERIFY_COMPLETED",
            itemId: item.id,
            requirementId: reqInfo.id,
            message: `Completed item "${item.title}" links to "${reqInfo.title}"; verify the delivered scope still matches.`,
          });
        }
        if (!item.estimateSet) {
          suggestions.push({
            type: "ESTIMATE_MISSING",
            itemId: item.id,
            requirementId: reqInfo.id,
            message: `"${item.title}" has no estimate, so its schedule impact cannot be computed.`,
          });
        }
      }
    }

    return { requirementIds, requirements, roadmaps, suggestions };
  }
}
