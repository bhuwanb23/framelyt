import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { CalculateScheduleInput, RoadmapSchedule } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./roadmaps.mappers.js";
import {
  capacityFeasibilityWarnings,
  computeSchedule,
  type ScheduleEngineItem,
} from "./roadmaps-schedule-engine.js";

/**
 * Stage 3.9.12 scheduling endpoint: loads canonical items/edges and
 * runs the pure CPM engine (ephemeral — recalculation from canonical
 * data is the feature; no snapshot table in v1). Optional capacity
 * feasibility check against a capacity plan's availability buckets.
 */
@Injectable()
export class RoadmapsSchedulingService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(roadmapId: string, userId: string) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    await this.authz.assertProjectAccess(userId, row.projectId);
    return row;
  }

  async calculate(
    userId: string,
    roadmapId: string,
    input: CalculateScheduleInput,
    capacityScale = 1,
  ): Promise<RoadmapSchedule> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId);
    const rows = await prisma.productEntity.findMany({
      where: { projectId: roadmap.projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    const items: ScheduleEngineItem[] = rows
      .filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId)
      .map((r) => {
        const p = parsePayload(r.payloadJson);
        return {
          id: r.id,
          title: r.title,
          itemType: typeof p.itemType === "string" ? p.itemType : "FEATURE",
          estimateValue: typeof p.estimateValue === "number" ? p.estimateValue : null,
          estimateUnit: typeof p.estimateUnit === "string" ? p.estimateUnit : null,
          targetDate: typeof p.targetDate === "string" ? p.targetDate : null,
          committedDate: typeof p.committedDate === "string" ? p.committedDate : null,
        };
      });
    const itemIds = new Set(items.map((i) => i.id));
    const edges = await prisma.relationship.findMany({
      where: { type: "DEPENDS_ON", sourceId: { in: [...itemIds] } },
      take: 2000,
    });

    const computed = computeSchedule(
      items,
      edges
        .filter((e) => itemIds.has(e.targetId))
        .map((e) => ({ sourceId: e.sourceId, targetId: e.targetId })),
      {
        startDate: input.startDate,
        hoursPerDay: input.hoursPerDay,
        holidays: input.holidays,
      },
    );

    let capacityWarnings: string[] = [];
    if (input.capacityPlanId) {
      const plan = await prisma.capacityPlan.findUnique({
        where: { id: input.capacityPlanId },
      });
      if (!plan || plan.projectId !== roadmap.projectId) {
        throw new NotFoundException("Capacity plan not found in this project");
      }
      const entries = await prisma.capacityEntry.findMany({
        where: { capacityPlanId: plan.id, kind: "AVAILABILITY" },
        take: 5000,
      });
      const buckets = new Map<string, number>();
      for (const e of entries) {
        buckets.set(e.periodStart, (buckets.get(e.periodStart) ?? 0) + e.value);
      }
      capacityWarnings = capacityFeasibilityWarnings(
        computed.items,
        [...buckets.entries()].map(([periodStart, availability]) => ({
          periodStart,
          availability,
        })),
        plan.unit,
        new Set(input.holidays),
        capacityScale,
      );
    }

    return { roadmapId, ...computed, capacityWarnings };
  }
}
