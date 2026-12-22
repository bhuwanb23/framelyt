import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  roadmapScenarioAssumptionsSchema,
  type AdoptRoadmapScenarioInput,
  type RoadmapDto,
} from "@onesource/shared";
import { parsePayload } from "./roadmaps.mappers.js";
import { RoadmapsService } from "./roadmaps.service.js";
import { RoadmapsScenariosService } from "./roadmaps-scenarios.service.js";

const str = (p: Record<string, unknown>, k: string): string | null =>
  typeof p[k] === "string" ? (p[k] as string) : null;
const num = (p: Record<string, unknown>, k: string): number | null =>
  typeof p[k] === "number" ? (p[k] as number) : null;

/**
 * Stage 3.9.13 adoption: copies canonical items with scenario
 * assumptions applied into a NEW roadmap. The source roadmap and its
 * items are never modified (locked design decision).
 */
@Injectable()
export class RoadmapsScenariosAdoptService {
  constructor(
    @Inject(RoadmapsScenariosService) private readonly scenarios: RoadmapsScenariosService,
    @Inject(RoadmapsService) private readonly roadmaps: RoadmapsService,
  ) {}

  async adopt(
    userId: string,
    roadmapId: string,
    scenarioId: string,
    input: AdoptRoadmapScenarioInput,
  ): Promise<RoadmapDto> {
    const baseline = await this.scenarios.loadBaselineForUser(userId, roadmapId, true);
    const scenario = await prisma.roadmapScenario.findFirst({
      where: { id: scenarioId, roadmapId },
    });
    if (!scenario) {
      throw new NotFoundException("Scenario not found in this roadmap");
    }
    let assumptions = roadmapScenarioAssumptionsSchema.parse({});
    try {
      assumptions = roadmapScenarioAssumptionsSchema.parse(JSON.parse(scenario.assumptionsJson));
    } catch {
      assumptions = roadmapScenarioAssumptionsSchema.parse({});
    }
    const excluded = new Set(assumptions.excludeItemIds);
    const delays = new Map(assumptions.delays.map((d) => [d.itemId, d.extraWorkingDays]));
    const overrides = new Map(
      assumptions.milestoneTargetOverrides.map((o) => [o.itemId, o.targetDate]),
    );
    const payloadById = new Map(baseline.rows.map((r) => [r.id, parsePayload(r.payloadJson)]));

    const created = await this.roadmaps.createRoadmap(userId, baseline.roadmapRow.projectId, {
      title: input.title ?? `${baseline.roadmapRow.title} (scenario: ${scenario.name})`,
      description: scenario.description ?? undefined,
    });

    const idMap = new Map<string, string>();
    const titleMap = new Map<string, string>();
    const resolveParent = (oldParentId: string | null): string | null => {
      let cur = oldParentId;
      const guard = new Set<string>();
      while (cur && excluded.has(cur) && !guard.has(cur)) {
        guard.add(cur);
        cur = str(payloadById.get(cur) ?? {}, "parentId");
      }
      return cur ? (idMap.get(cur) ?? null) : null;
    };

    for (const row of baseline.rows) {
      if (excluded.has(row.id)) continue;
      const p = parsePayload(row.payloadJson);
      const extra = delays.get(row.id) ?? 0;
      let estimateValue = num(p, "estimateValue");
      let estimateUnit = str(p, "estimateUnit");
      if (extra > 0) {
        if (estimateValue === null) {
          estimateValue = extra;
          estimateUnit = "PERSON_DAYS";
        } else {
          const days =
            estimateUnit === "HOURS" ? Math.ceil(estimateValue / 8) : Math.ceil(estimateValue);
          estimateValue = estimateUnit === "HOURS" ? (days + extra) * 8 : days + extra;
        }
      }
      const override = overrides.get(row.id);
      const dto = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: created.id,
        title: row.title,
        description: str(p, "description") ?? undefined,
        itemType: (str(p, "itemType") ?? "FEATURE") as never,
        parentId: resolveParent(str(p, "parentId")),
        priority: num(p, "priority") ?? undefined,
        startDate: str(p, "startDate") ?? undefined,
        endDate: str(p, "endDate") ?? undefined,
        estimateValue: estimateValue ?? undefined,
        estimateUnit: (estimateUnit ?? undefined) as never,
        ownerId: str(p, "ownerId") ?? undefined,
        nowNextLater: (str(p, "nowNextLater") ?? undefined) as never,
        targetDate: override ? `${override}T00:00:00.000Z` : (str(p, "targetDate") ?? undefined),
        committedDate: str(p, "committedDate") ?? undefined,
        dateConfidence: (str(p, "dateConfidence") ?? undefined) as never,
      });
      idMap.set(row.id, dto.id);
      if (!titleMap.has(row.title)) titleMap.set(row.title, dto.id);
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

    // Scenario-added items (parentTitle resolves against copied + added titles; unknown → root).
    for (const added of assumptions.addedItems) {
      const dto = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: created.id,
        title: added.title,
        itemType: added.itemType,
        parentId: added.parentTitle ? (titleMap.get(added.parentTitle) ?? null) : null,
        estimateValue: added.estimateValue,
        estimateUnit: added.estimateUnit,
      });
      if (!titleMap.has(dto.title)) titleMap.set(dto.title, dto.id);
    }

    // Relationships among copied items + links to shared requirements/goals.
    const oldIds = baseline.rows.map((r) => r.id);
    const rels = await prisma.relationship.findMany({
      where: { sourceId: { in: oldIds } },
      take: 2000,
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
        // Duplicate/unexpected edge: adoption continues with the rest.
      }
    }

    await prisma.auditEvent.create({
      data: {
        action: "roadmap.scenario.adopted",
        entity: "roadmap",
        entityId: created.id,
        workspaceId: baseline.project.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({
          fromScenarioId: scenario.id,
          fromRoadmapId: roadmapId,
          excludedCount: excluded.size,
        }),
      },
    });
    return this.roadmaps.getRoadmap(userId, created.id);
  }
}
