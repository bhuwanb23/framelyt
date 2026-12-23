import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CapacityEntryDto,
  CapacityKind,
  CapacityPlanDto,
  CapacityUnit,
  CapacityWorkload,
  CreateCapacityEntryInput,
  CreateCapacityPlanInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Stage 3.9.11 capacity planning on the dedicated capacity tables
 * (Wave A). One plan carries one unit for every entry. Workload sums
 * entries per user+period; over-allocation = allocation + commitments
 * exceeding recorded availability (holidays are reported, not netted —
 * availability entries should already exclude them).
 */
@Injectable()
export class RoadmapsCapacityService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadPlanForAccess(userId: string, planId: string, write: boolean) {
    const plan = await prisma.capacityPlan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw new NotFoundException("Capacity plan not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, plan.projectId);
    if (write) this.authz.assertRole(role, "member", "manage capacity plans");
    return { plan, project };
  }

  async createPlan(
    userId: string,
    projectId: string,
    input: CreateCapacityPlanInput,
  ): Promise<CapacityPlanDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create capacity plans");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating capacity plans.",
      );
    }
    const plan = await prisma.capacityPlan.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        name: input.name,
        unit: input.unit ?? "PERSON_DAYS",
        createdById: userId,
      },
    });
    return {
      id: plan.id,
      projectId: plan.projectId,
      workspaceId: plan.workspaceId,
      name: plan.name,
      unit: plan.unit as CapacityUnit,
      entryCount: 0,
      createdById: plan.createdById,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
    };
  }

  async listPlans(userId: string, projectId: string): Promise<CapacityPlanDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const plans = await prisma.capacityPlan.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { entries: true } } },
    });
    return plans.map((p) => ({
      id: p.id,
      projectId: p.projectId,
      workspaceId: p.workspaceId,
      name: p.name,
      unit: p.unit as CapacityUnit,
      entryCount: p._count.entries,
      createdById: p.createdById,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  async createEntry(
    userId: string,
    planId: string,
    input: CreateCapacityEntryInput,
  ): Promise<CapacityEntryDto> {
    const { plan } = await this.loadPlanForAccess(userId, planId, true);
    if (input.itemId) {
      const item = await prisma.productEntity.findUnique({ where: { id: input.itemId } });
      if (!item || item.type !== "ROADMAP_ITEM" || item.projectId !== plan.projectId) {
        throw new NotFoundException("Capacity item not found in this project");
      }
    }
    const entry = await prisma.capacityEntry.create({
      data: {
        capacityPlanId: planId,
        userId: input.userId,
        role: input.role ?? null,
        periodStart: input.periodStart,
        kind: input.kind,
        value: input.value,
        itemId: input.itemId ?? null,
        note: input.note ?? null,
        createdById: userId,
      },
    });
    return {
      id: entry.id,
      capacityPlanId: entry.capacityPlanId,
      userId: entry.userId,
      role: entry.role,
      periodStart: entry.periodStart,
      kind: entry.kind as CapacityKind,
      value: entry.value,
      itemId: entry.itemId,
      note: entry.note,
      createdById: entry.createdById,
      createdAt: entry.createdAt.toISOString(),
      updatedAt: entry.updatedAt.toISOString(),
    };
  }

  async listEntries(userId: string, planId: string): Promise<CapacityEntryDto[]> {
    await this.loadPlanForAccess(userId, planId, false);
    const entries = await prisma.capacityEntry.findMany({
      where: { capacityPlanId: planId },
      orderBy: [{ periodStart: "asc" }, { createdAt: "asc" }],
      take: 1000,
    });
    return entries.map((e) => ({
      id: e.id,
      capacityPlanId: e.capacityPlanId,
      userId: e.userId,
      role: e.role,
      periodStart: e.periodStart,
      kind: e.kind as CapacityKind,
      value: e.value,
      itemId: e.itemId,
      note: e.note,
      createdById: e.createdById,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    }));
  }

  async workload(userId: string, planId: string): Promise<CapacityWorkload> {
    const { plan } = await this.loadPlanForAccess(userId, planId, false);
    const entries = await prisma.capacityEntry.findMany({
      where: { capacityPlanId: planId },
      take: 5000,
    });
    interface RowAcc {
      userId: string;
      periodStart: string;
      availability: number;
      allocation: number;
      holiday: number;
      commitment: number;
      itemAllocations: Map<string, number>;
    }
    const rows = new Map<string, RowAcc>();
    const roles = new Map<
      string,
      { availability: number; allocation: number; commitment: number }
    >();
    for (const e of entries) {
      const key = `${e.userId}|${e.periodStart}`;
      let row = rows.get(key);
      if (!row) {
        row = {
          userId: e.userId,
          periodStart: e.periodStart,
          availability: 0,
          allocation: 0,
          holiday: 0,
          commitment: 0,
          itemAllocations: new Map(),
        };
        rows.set(key, row);
      }
      if (e.kind === "AVAILABILITY") row.availability += e.value;
      else if (e.kind === "ALLOCATION") {
        row.allocation += e.value;
        if (e.itemId) {
          row.itemAllocations.set(e.itemId, (row.itemAllocations.get(e.itemId) ?? 0) + e.value);
        }
      } else if (e.kind === "HOLIDAY") row.holiday += e.value;
      else if (e.kind === "COMMITMENT") row.commitment += e.value;

      const roleKey = e.role ?? "Unspecified";
      let roleAcc = roles.get(roleKey);
      if (!roleAcc) {
        roleAcc = { availability: 0, allocation: 0, commitment: 0 };
        roles.set(roleKey, roleAcc);
      }
      if (e.kind === "AVAILABILITY") roleAcc.availability += e.value;
      else if (e.kind === "ALLOCATION") roleAcc.allocation += e.value;
      else if (e.kind === "COMMITMENT") roleAcc.commitment += e.value;
    }

    const unit = plan.unit as CapacityUnit;
    const workloadRows = [...rows.values()]
      .sort(
        (a, b) => a.userId.localeCompare(b.userId) || a.periodStart.localeCompare(b.periodStart),
      )
      .map((r) => {
        const hasAvailability = r.availability > 0;
        return {
          userId: r.userId,
          periodStart: r.periodStart,
          availability: r.availability,
          allocation: r.allocation,
          holiday: r.holiday,
          commitment: r.commitment,
          hasAvailability,
          overAllocated: hasAvailability && r.allocation + r.commitment > r.availability,
          itemAllocations: [...r.itemAllocations.entries()].map(([itemId, value]) => ({
            itemId,
            value,
          })),
        };
      });
    const roleTotals = [...roles.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([role, a]) => ({
        role,
        availability: a.availability,
        allocation: a.allocation,
        commitment: a.commitment,
        overAllocated: a.availability > 0 && a.allocation + a.commitment > a.availability,
      }));
    const warnings: string[] = [
      ...workloadRows
        .filter((r) => r.overAllocated)
        .map(
          (r) =>
            `Over-allocated: user ${r.userId} in ${r.periodStart} has allocation ${r.allocation} + commitments ${r.commitment} exceeding availability ${r.availability} (${unit}).`,
        ),
      ...roleTotals
        .filter((r) => r.overAllocated)
        .map(
          (r) =>
            `Role bottleneck: ${r.role} allocation ${r.allocation} + commitments ${r.commitment} exceeds availability ${r.availability} (${unit}).`,
        ),
    ];
    return { planId, unit, rows: workloadRows, roleTotals, warnings };
  }
}
