import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  DetectRoadmapRisksInput,
  RoadmapRiskDto,
  UpdateRoadmapRiskInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./roadmaps.mappers.js";
import { computeRisks, type RiskEngineItem } from "./roadmaps-risk-engine.js";
import {
  capacityFeasibilityWarnings,
  computeSchedule,
  type ScheduleEngineItem,
} from "./roadmaps-schedule-engine.js";

/**
 * Stage 3.9.14 risk intelligence: deterministic detection over the
 * dependency graph, computed schedule, capacity plan, and requirement
 * links. Detection upserts by stable risk key (occurrenceCount grows,
 * review status preserved), so re-running detect is idempotent in row
 * identity. Risks that stop being detected keep their lastSeenAt as
 * history instead of being deleted.
 */

type RiskRow = {
  id: string;
  roadmapId: string;
  riskKey: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  evidenceJson: string;
  mitigation: string | null;
  ownerId: string | null;
  status: string;
  occurrenceCount: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

const SEVERITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

function toRiskDto(row: RiskRow): RoadmapRiskDto {
  let evidence: { itemIds?: unknown; requirementIds?: unknown } = {};
  try {
    evidence = JSON.parse(row.evidenceJson) as typeof evidence;
  } catch {
    evidence = {};
  }
  const strings = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    id: row.id,
    roadmapId: row.roadmapId,
    riskKey: row.riskKey,
    category: row.category as RoadmapRiskDto["category"],
    severity: row.severity as RoadmapRiskDto["severity"],
    title: row.title,
    message: row.message,
    evidenceItemIds: strings(evidence.itemIds),
    evidenceRequirementIds: strings(evidence.requirementIds),
    mitigation: row.mitigation,
    ownerId: row.ownerId,
    status: row.status as RoadmapRiskDto["status"],
    occurrenceCount: row.occurrenceCount,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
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

@Injectable()
export class RoadmapsRisksService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(roadmapId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) {
      this.authz.assertRole(role, "member", "detect and manage roadmap risks");
    }
    return row;
  }

  async detect(
    userId: string,
    roadmapId: string,
    input: DetectRoadmapRisksInput,
  ): Promise<RoadmapRiskDto[]> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const roadmapPayload = parsePayload(roadmap.payloadJson);
    const rows = await prisma.productEntity.findMany({
      where: { projectId: roadmap.projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    const itemRows = rows.filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId);
    const itemIds = new Set(itemRows.map((r) => r.id));

    const engineItems: RiskEngineItem[] = itemRows.map((r) => {
      const p = parsePayload(r.payloadJson);
      return {
        id: r.id,
        title: r.title,
        itemType: typeof p.itemType === "string" ? p.itemType : "FEATURE",
        planningStatus: typeof p.planningStatus === "string" ? p.planningStatus : null,
        ownerId: typeof p.ownerId === "string" ? p.ownerId : null,
        priority: typeof p.priority === "number" ? p.priority : null,
        estimateValue: typeof p.estimateValue === "number" ? p.estimateValue : null,
      };
    });
    const schedItems: ScheduleEngineItem[] = itemRows.map((r) => {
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

    const depRows = await prisma.relationship.findMany({
      where: { type: "DEPENDS_ON", sourceId: { in: [...itemIds] } },
      take: 2000,
    });
    const schedEdges = depRows
      .filter((e) => itemIds.has(e.targetId))
      .map((e) => ({ sourceId: e.sourceId, targetId: e.targetId }));
    const engineEdges = schedEdges.map((e) => ({
      dependentId: e.sourceId,
      prerequisiteId: e.targetId,
    }));

    const linkRows = await prisma.relationship.findMany({
      where: { type: "IMPLEMENTS", sourceId: { in: [...itemIds] } },
      take: 2000,
    });
    const reqIds = [...new Set(linkRows.map((l) => l.targetId))];
    const reqRows =
      reqIds.length > 0
        ? await prisma.productEntity.findMany({ where: { id: { in: reqIds } }, take: 2000 })
        : [];
    const reqById = new Map(reqRows.map((r) => [r.id, r]));
    const requirementLinks = linkRows.map((l) => {
      const req = reqById.get(l.targetId);
      const p = req ? parsePayload(req.payloadJson) : {};
      // Requirement lifecycle lives in payload.lifecycle (not *Status);
      // legacy fallback mirrors the requirements mapper.
      const lifecycle =
        typeof p.lifecycle === "string"
          ? p.lifecycle
          : req?.status === "ACTIVE"
            ? "APPROVED"
            : req?.status === "ARCHIVED"
              ? "ARCHIVED"
              : "DRAFT";
      // Requirement text lives in payload.statement (DTO description
      // derives from it); fall back to a literal description key.
      const description =
        typeof p.statement === "string"
          ? p.statement
          : typeof p.description === "string"
            ? p.description
            : "";
      return {
        itemId: l.sourceId,
        requirementId: l.targetId,
        lifecycleStatus: lifecycle,
        hasDescription: description.trim().length > 0,
      };
    });

    // Stage 3.9.17: an IMPLEMENTS link created before the requirement's
    // latest update is stale — the item was scoped against older text.
    const staleLinks = linkRows.flatMap((l) => {
      const req = reqById.get(l.targetId);
      if (!req) return [];
      return req.updatedAt > l.createdAt
        ? [{ itemId: l.sourceId, requirementId: l.targetId, requirementTitle: req.title }]
        : [];
    });

    const earliestStart = itemRows
      .map((r) => parsePayload(r.payloadJson).startDate)
      .filter((v): v is string => typeof v === "string")
      .map((v: string) => v.slice(0, 10))
      .sort()[0];
    const startDate = input.startDate ?? earliestStart ?? new Date().toISOString().slice(0, 10);
    const schedule = computeSchedule(schedItems, schedEdges, {
      startDate,
      hoursPerDay: 8,
      holidays: [],
    });

    let capacityWarnings: string[] = [];
    const overAllocated: { userId: string; period: string; load: number; availability: number }[] =
      [];
    if (input.capacityPlanId) {
      const plan = await prisma.capacityPlan.findUnique({
        where: { id: input.capacityPlanId },
      });
      if (!plan || plan.projectId !== roadmap.projectId) {
        throw new NotFoundException("Capacity plan not found in this project");
      }
      const entries = await prisma.capacityEntry.findMany({
        where: { capacityPlanId: plan.id },
        take: 5000,
      });
      const buckets = new Map<string, number>();
      const grouped = new Map<
        string,
        { userId: string; period: string; availability: number; load: number }
      >();
      for (const e of entries) {
        if (e.kind === "AVAILABILITY") {
          buckets.set(e.periodStart, (buckets.get(e.periodStart) ?? 0) + e.value);
        }
        const key = `${e.userId}|${e.periodStart}`;
        let g = grouped.get(key);
        if (!g) {
          g = { userId: e.userId, period: e.periodStart, availability: 0, load: 0 };
          grouped.set(key, g);
        }
        if (e.kind === "AVAILABILITY") g.availability += e.value;
        else if (e.kind === "ALLOCATION" || e.kind === "COMMITMENT") g.load += e.value;
      }
      for (const g of grouped.values()) {
        if (g.availability > 0 && g.load > g.availability) {
          overAllocated.push(g);
        }
      }
      capacityWarnings = capacityFeasibilityWarnings(
        schedule.items,
        [...buckets.entries()].map(([periodStart, availability]) => ({
          periodStart,
          availability,
        })),
        plan.unit,
        new Set<string>(),
        1,
      );
    }

    const detected = computeRisks({
      items: engineItems,
      edges: engineEdges,
      conflicts: schedule.conflicts,
      capacityWarnings,
      overAllocated,
      requirementLinks,
      staleLinks,
      roadmapHypothetical: roadmapPayload.hypothetical === true,
      roadmapTitle: roadmap.title,
    });

    for (const risk of detected) {
      await prisma.roadmapRisk.upsert({
        where: { roadmapId_riskKey: { roadmapId, riskKey: risk.riskKey } },
        create: {
          roadmapId,
          projectId: roadmap.projectId,
          riskKey: risk.riskKey,
          category: risk.category,
          severity: risk.severity,
          title: risk.title,
          message: risk.message,
          evidenceJson: JSON.stringify({
            itemIds: risk.evidenceItemIds,
            requirementIds: risk.evidenceRequirementIds,
          }),
          mitigation: risk.mitigation,
          status: "OPEN",
          occurrenceCount: 1,
        },
        update: {
          severity: risk.severity,
          title: risk.title,
          message: risk.message,
          evidenceJson: JSON.stringify({
            itemIds: risk.evidenceItemIds,
            requirementIds: risk.evidenceRequirementIds,
          }),
          mitigation: risk.mitigation,
          lastSeenAt: new Date(),
          occurrenceCount: { increment: 1 },
        },
      });
    }

    await writeAudit(userId, "roadmap.risk.detected", roadmapId, roadmap.workspaceId, {
      detectedCount: detected.length,
      capacityPlanId: input.capacityPlanId ?? null,
    });

    return this.listRisks(userId, roadmapId);
  }

  async listRisks(userId: string, roadmapId: string): Promise<RoadmapRiskDto[]> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    const rows = await prisma.roadmapRisk.findMany({
      where: { roadmapId },
      orderBy: { lastSeenAt: "desc" },
      take: 500,
    });
    if (rows.length === 0) return [];
    return rows
      .map(toRiskDto)
      .sort(
        (a, b) =>
          (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) ||
          b.lastSeenAt.localeCompare(a.lastSeenAt),
      );
  }

  async patchRisk(
    userId: string,
    roadmapId: string,
    riskId: string,
    input: UpdateRoadmapRiskInput,
  ): Promise<RoadmapRiskDto> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const existing = await prisma.roadmapRisk.findFirst({
      where: { id: riskId, roadmapId },
    });
    if (!existing) throw new NotFoundException("Roadmap risk not found");
    const data: { status?: string; ownerId?: string | null; mitigation?: string | null } = {};
    if (input.status !== undefined) data.status = input.status;
    if ("ownerId" in input) data.ownerId = input.ownerId ?? null;
    if ("mitigation" in input) data.mitigation = input.mitigation ?? null;
    const updated = await prisma.roadmapRisk.update({ where: { id: riskId }, data });
    await writeAudit(userId, "roadmap.risk.updated", roadmapId, roadmap.workspaceId, {
      riskId,
      status: updated.status,
    });
    return toRiskDto(updated);
  }
}
