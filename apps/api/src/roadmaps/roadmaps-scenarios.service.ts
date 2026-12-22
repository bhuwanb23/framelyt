import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  ROADMAP_EVENT,
  roadmapScenarioAssumptionsSchema,
  roadmapScenarioSummarySchema,
  type RoadmapScenarioAssumptions,
  type RoadmapScenarioDto,
  type RoadmapScenarioSummary,
  type SimulateRoadmapScenarioInput,
  type SimulateRoadmapScenarioOutput,
  type UpdateRoadmapScenarioInput,
  type CreateRoadmapScenarioInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./roadmaps.mappers.js";
import {
  capacityFeasibilityWarnings,
  computeSchedule,
  workingDaysBetweenIso,
  type ScheduleEngineEdge,
  type ScheduleEngineItem,
  type ScheduleEngineOptions,
} from "./roadmaps-schedule-engine.js";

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

export interface ScenarioBaseline {
  roadmapRow: { id: string; title: string; projectId: string };
  project: { workspaceId: string };
  items: ScheduleEngineItem[];
  rows: Array<{ id: string; title: string; payloadJson: string; createdAt: Date }>;
  edges: ScheduleEngineEdge[];
}

const str = (p: Record<string, unknown>, k: string): string | null =>
  typeof p[k] === "string" ? (p[k] as string) : null;
const num = (p: Record<string, unknown>, k: string): number | null =>
  typeof p[k] === "number" ? (p[k] as number) : null;

/**
 * Stage 3.9.13 scenario simulation: clones baseline assumptions +
 * computed snapshot, recalculates through the 3.9.12 engine on an
 * in-memory clone (canonical roadmap never mutated), and supports
 * adopt-as-copy via RoadmapsScenariosAdoptService.
 */
@Injectable()
export class RoadmapsScenariosService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmap(userId: string, roadmapId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "simulate roadmap scenarios");
    return { row, project };
  }

  async loadBaseline(
    roadmapRow: { id: string; title: string; projectId: string },
    workspaceId: string,
  ): Promise<ScenarioBaseline> {
    const rows = (
      await prisma.productEntity.findMany({
        where: { projectId: roadmapRow.projectId, type: "ROADMAP_ITEM" },
        orderBy: { createdAt: "asc" },
        take: 1000,
      })
    ).filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapRow.id);
    const items: ScheduleEngineItem[] = rows.map((r) => {
      const p = parsePayload(r.payloadJson);
      return {
        id: r.id,
        title: r.title,
        itemType: typeof p.itemType === "string" ? p.itemType : "FEATURE",
        estimateValue: num(p, "estimateValue"),
        estimateUnit: str(p, "estimateUnit"),
        targetDate: str(p, "targetDate"),
        committedDate: str(p, "committedDate"),
      };
    });
    const itemIds = new Set(items.map((i) => i.id));
    const edges = (
      await prisma.relationship.findMany({
        where: { type: "DEPENDS_ON", sourceId: { in: [...itemIds] } },
        take: 2000,
      })
    )
      .filter((e) => itemIds.has(e.targetId))
      .map((e) => ({ sourceId: e.sourceId, targetId: e.targetId }));
    return {
      roadmapRow,
      project: { workspaceId },
      items,
      rows: rows.map((r) => ({
        id: r.id,
        title: r.title,
        payloadJson: r.payloadJson,
        createdAt: r.createdAt,
      })),
      edges,
    };
  }

  /** Public for adopt/AI collaborators: load + access-check in one step. */
  async loadBaselineForUser(
    userId: string,
    roadmapId: string,
    write: boolean,
  ): Promise<ScenarioBaseline> {
    const { row, project } = await this.loadRoadmap(userId, roadmapId, write);
    return this.loadBaseline(
      { id: row.id, title: row.title, projectId: row.projectId },
      project.workspaceId,
    );
  }

  private scheduleOptions(
    assumptions: RoadmapScenarioAssumptions,
    input?: { startDate?: string; hoursPerDay?: number; holidays?: string[] },
  ): ScheduleEngineOptions {
    return {
      startDate: input?.startDate ?? assumptions.startDate ?? new Date().toISOString().slice(0, 10),
      hoursPerDay: input?.hoursPerDay ?? assumptions.hoursPerDay ?? 8,
      holidays: input?.holidays ?? assumptions.holidays ?? [],
    };
  }

  private applyAssumptions(
    items: ScheduleEngineItem[],
    assumptions: RoadmapScenarioAssumptions,
  ): ScheduleEngineItem[] {
    const excluded = new Set(assumptions.excludeItemIds);
    const delays = new Map(assumptions.delays.map((d) => [d.itemId, d.extraWorkingDays]));
    const overrides = new Map(
      assumptions.milestoneTargetOverrides.map((o) => [o.itemId, o.targetDate]),
    );
    const mapped = items
      .filter((i) => !excluded.has(i.id))
      .map((i) => ({
        ...i,
        extraDelayWorkingDays: delays.get(i.id) ?? 0,
        targetDate: overrides.has(i.id) ? `${overrides.get(i.id)}T00:00:00.000Z` : i.targetDate,
      }));
    const added: ScheduleEngineItem[] = assumptions.addedItems.map((a, idx) => ({
      id: `added-${idx}`,
      title: a.title,
      itemType: a.itemType,
      estimateValue: a.estimateValue ?? null,
      estimateUnit: a.estimateUnit ?? null,
      targetDate: null,
      committedDate: null,
    }));
    return [...mapped, ...added];
  }

  private async capacityWarnings(
    baseline: ScenarioBaseline,
    assumptions: RoadmapScenarioAssumptions,
    scheduled: Array<{
      title: string;
      scheduledStart: string;
      scheduledFinish: string;
      durationWorkingDays: number;
    }>,
    scale: number,
    holidays: string[],
  ): Promise<string[]> {
    if (!assumptions.capacityPlanId) return [];
    const plan = await prisma.capacityPlan.findUnique({
      where: { id: assumptions.capacityPlanId },
    });
    if (!plan || plan.projectId !== baseline.roadmapRow.projectId) {
      throw new NotFoundException("Capacity plan not found in this project");
    }
    const entries = await prisma.capacityEntry.findMany({
      where: { capacityPlanId: plan.id, kind: "AVAILABILITY" },
      take: 5000,
    });
    const buckets = new Map<string, number>();
    for (const e of entries)
      buckets.set(e.periodStart, (buckets.get(e.periodStart) ?? 0) + e.value);
    return capacityFeasibilityWarnings(
      scheduled,
      [...buckets.entries()].map(([periodStart, availability]) => ({ periodStart, availability })),
      plan.unit,
      new Set(holidays),
      scale,
    );
  }

  async simulateInternal(
    baseline: ScenarioBaseline,
    assumptions: RoadmapScenarioAssumptions,
    input?: { startDate?: string; hoursPerDay?: number; holidays?: string[] },
  ): Promise<{ output: SimulateRoadmapScenarioOutput; summary: RoadmapScenarioSummary }> {
    const opts = this.scheduleOptions(assumptions, input);
    const baseComputed = computeSchedule(baseline.items, baseline.edges, opts);
    const scenarioItems = this.applyAssumptions(baseline.items, assumptions);
    const included = new Set(scenarioItems.map((i) => i.id));
    const scenEdges = baseline.edges.filter(
      (e) => included.has(e.sourceId) && included.has(e.targetId),
    );
    const scenComputed = computeSchedule(scenarioItems, scenEdges, opts);

    const baseWarnings = await this.capacityWarnings(
      baseline,
      assumptions,
      baseComputed.items,
      1,
      opts.holidays,
    );
    const scenScale = 1 + (assumptions.capacityChangePercent ?? 0) / 100;
    const scenWarnings = await this.capacityWarnings(
      baseline,
      assumptions,
      scenComputed.items,
      scenScale,
      opts.holidays,
    );
    const baselineSchedule = {
      roadmapId: baseline.roadmapRow.id,
      ...baseComputed,
      capacityWarnings: baseWarnings,
    };
    const scenarioSchedule = {
      roadmapId: baseline.roadmapRow.id,
      ...scenComputed,
      capacityWarnings: scenWarnings,
    };

    const baseFinishById = new Map(baseComputed.items.map((i) => [i.itemId, i.scheduledFinish]));
    const delayedItemIds = scenComputed.items
      .filter((i) => {
        const base = baseFinishById.get(i.itemId);
        return base !== undefined && i.scheduledFinish > base;
      })
      .map((i) => i.itemId);
    const delayedSet = new Set(delayedItemIds);
    const typeById = new Map(baseline.items.map((i) => [i.id, i.itemType]));
    const scenFinishById = new Map(scenComputed.items.map((i) => [i.itemId, i.scheduledFinish]));
    const delayedMilestones = delayedItemIds
      .filter((id) => typeById.get(id) === "MILESTONE" || typeById.get(id) === "RELEASE")
      .map((id) => ({
        itemId: id,
        title: baseline.items.find((i) => i.id === id)?.title ?? id,
        baselineFinish: baseFinishById.get(id) ?? null,
        scenarioFinish: scenFinishById.get(id) ?? null,
        shiftWorkingDays: workingDaysBetweenIso(
          baseFinishById.get(id) ?? opts.startDate,
          scenFinishById.get(id) ?? opts.startDate,
          opts.holidays,
        ),
      }));
    const output: SimulateRoadmapScenarioOutput = {
      baseline: baselineSchedule,
      scenario: scenarioSchedule,
      deltas: {
        baselineFinish: baseComputed.finishDate,
        scenarioFinish: scenComputed.finishDate,
        finishShiftWorkingDays:
          baseComputed.finishDate && scenComputed.finishDate
            ? workingDaysBetweenIso(baseComputed.finishDate, scenComputed.finishDate, opts.holidays)
            : 0,
        delayedMilestones,
        delayedItemIds,
        affectedDependencyCount: baseline.edges.filter(
          (e) => delayedSet.has(e.sourceId) || delayedSet.has(e.targetId),
        ).length,
        criticalPathChanged:
          JSON.stringify(baseComputed.criticalPath) !== JSON.stringify(scenComputed.criticalPath),
      },
    };
    return {
      output,
      summary: {
        finishDate: scenComputed.finishDate,
        itemCount: scenComputed.items.length,
        delayedMilestoneCount: delayedMilestones.length,
      },
    };
  }

  private parseAssumptions(json: string): RoadmapScenarioAssumptions {
    try {
      const parsed = roadmapScenarioAssumptionsSchema.safeParse(JSON.parse(json));
      return parsed.success ? parsed.data : roadmapScenarioAssumptionsSchema.parse({});
    } catch {
      return roadmapScenarioAssumptionsSchema.parse({});
    }
  }

  private toDto(row: {
    id: string;
    roadmapId: string;
    name: string;
    description: string | null;
    status: string;
    assumptionsJson: string;
    snapshotJson: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  }): RoadmapScenarioDto {
    let summary: RoadmapScenarioSummary | null = null;
    try {
      const snap = JSON.parse(row.snapshotJson) as { summary?: unknown };
      const parsed = roadmapScenarioSummarySchema.safeParse(snap.summary);
      summary = parsed.success ? parsed.data : null;
    } catch {
      summary = null;
    }
    return {
      id: row.id,
      roadmapId: row.roadmapId,
      name: row.name,
      description: row.description,
      status: (["DRAFT", "ACTIVE", "ARCHIVED"].includes(row.status)
        ? row.status
        : "DRAFT") as RoadmapScenarioDto["status"],
      assumptions: this.parseAssumptions(row.assumptionsJson),
      summary,
      createdBy: row.createdById,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private snapshotOf(
    summary: RoadmapScenarioSummary,
    output: SimulateRoadmapScenarioOutput,
  ): string {
    return JSON.stringify({
      summary,
      deltas: output.deltas,
      baselineFinish: output.baseline.finishDate,
      scenarioFinish: output.scenario.finishDate,
      computedAt: new Date().toISOString(),
    });
  }

  async createScenario(
    userId: string,
    roadmapId: string,
    input: CreateRoadmapScenarioInput,
  ): Promise<RoadmapScenarioDto> {
    const baseline = await this.loadBaselineForUser(userId, roadmapId, true);
    const assumptions = roadmapScenarioAssumptionsSchema.parse(input.assumptions ?? {});
    const { output, summary } = await this.simulateInternal(baseline, assumptions);
    const row = await prisma.roadmapScenario.create({
      data: {
        roadmapId,
        projectId: baseline.roadmapRow.projectId,
        name: input.name,
        description: input.description ?? null,
        status: "DRAFT",
        assumptionsJson: JSON.stringify(assumptions),
        snapshotJson: this.snapshotOf(summary, output),
        createdById: userId,
      },
    });
    await writeAudit(userId, ROADMAP_EVENT.scenarioCreated, row.id, baseline.project.workspaceId, {
      roadmapId,
      name: input.name,
    });
    return this.toDto(row);
  }

  async listScenarios(userId: string, roadmapId: string): Promise<RoadmapScenarioDto[]> {
    await this.loadRoadmap(userId, roadmapId, false);
    const rows = await prisma.roadmapScenario.findMany({
      where: { roadmapId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map((r) => this.toDto(r));
  }

  private async loadScenarioRow(roadmapId: string, scenarioId: string) {
    const row = await prisma.roadmapScenario.findFirst({ where: { id: scenarioId, roadmapId } });
    if (!row) {
      throw new NotFoundException("Scenario not found in this roadmap");
    }
    return row;
  }

  async getScenario(
    userId: string,
    roadmapId: string,
    scenarioId: string,
  ): Promise<RoadmapScenarioDto> {
    await this.loadRoadmap(userId, roadmapId, false);
    return this.toDto(await this.loadScenarioRow(roadmapId, scenarioId));
  }

  /** Public for AI explain: DTO + stored assumptions after access check (member). */
  async loadScenarioForExplain(userId: string, roadmapId: string, scenarioId: string) {
    const baseline = await this.loadBaselineForUser(userId, roadmapId, true);
    const row = await this.loadScenarioRow(roadmapId, scenarioId);
    return { baseline, row, dto: this.toDto(row) };
  }

  async simulate(
    userId: string,
    roadmapId: string,
    input: SimulateRoadmapScenarioInput,
  ): Promise<SimulateRoadmapScenarioOutput> {
    const baseline = await this.loadBaselineForUser(userId, roadmapId, false);
    const assumptions = roadmapScenarioAssumptionsSchema.parse(input.assumptions ?? {});
    const { output } = await this.simulateInternal(baseline, assumptions, input);
    return output;
  }

  async updateScenario(
    userId: string,
    roadmapId: string,
    scenarioId: string,
    input: UpdateRoadmapScenarioInput,
  ): Promise<RoadmapScenarioDto> {
    const baseline = await this.loadBaselineForUser(userId, roadmapId, true);
    const row = await this.loadScenarioRow(roadmapId, scenarioId);
    let snapshotJson = row.snapshotJson;
    if (input.assumptions !== undefined) {
      const assumptions = roadmapScenarioAssumptionsSchema.parse(input.assumptions);
      const { output, summary } = await this.simulateInternal(baseline, assumptions);
      snapshotJson = this.snapshotOf(summary, output);
    }
    const updated = await prisma.roadmapScenario.update({
      where: { id: row.id },
      data: {
        name: input.name ?? row.name,
        description: input.description !== undefined ? input.description : row.description,
        status: input.status ?? row.status,
        assumptionsJson:
          input.assumptions !== undefined
            ? JSON.stringify(roadmapScenarioAssumptionsSchema.parse(input.assumptions))
            : row.assumptionsJson,
        snapshotJson,
      },
    });
    return this.toDto(updated);
  }

  async deleteScenario(
    userId: string,
    roadmapId: string,
    scenarioId: string,
  ): Promise<{ deleted: true }> {
    const baseline = await this.loadBaselineForUser(userId, roadmapId, true);
    const row = await this.loadScenarioRow(roadmapId, scenarioId);
    await prisma.roadmapScenario.delete({ where: { id: row.id } });
    await writeAudit(userId, ROADMAP_EVENT.scenarioCreated, row.id, baseline.project.workspaceId, {
      roadmapId,
      deleted: true,
    });
    return { deleted: true };
  }
}
