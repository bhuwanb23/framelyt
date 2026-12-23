import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  BaselineCompare,
  CreateBaselineInput,
  RequirementBaselineDto,
  RequirementBaselineItemDto,
  RequirementBaselineSummary,
  RequirementLifecycle,
  RequirementScope,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  legacyLifecycle,
  snapshotOf,
  toRequirementDto,
  type RequirementEntityRow,
} from "./requirements.mappers.js";
import { RequirementsService } from "./requirements.service.js";

// Stage 3.8.15: baselines are immutable snapshots of the APPROVED
// requirement set (key + entity version + full snapshot). There are no
// update/delete endpoints by design — compare shows drift instead.

type BaselineRow = {
  id: string;
  projectId: string;
  workspaceId: string;
  name: string;
  versionLabel: string;
  status: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

function itemFromRow(row: {
  id: string;
  baselineId: string;
  entityId: string;
  reqKey: string;
  entityVersion: number;
  snapshotJson: string;
}): RequirementBaselineItemDto {
  let title = row.reqKey;
  let lifecycle: RequirementLifecycle = "APPROVED";
  let scope: RequirementScope = "CANDIDATE";
  try {
    const snap = JSON.parse(row.snapshotJson) as {
      title?: unknown;
      status?: unknown;
      payload?: Record<string, unknown>;
    };
    if (typeof snap.title === "string" && snap.title.length > 0) title = snap.title;
    const p = snap.payload ?? {};
    if (typeof p.lifecycle === "string") lifecycle = p.lifecycle as RequirementLifecycle;
    else if (typeof snap.status === "string") lifecycle = legacyLifecycle(snap.status);
    if (
      p.scope === "IN_SCOPE" ||
      p.scope === "OUT_OF_SCOPE" ||
      p.scope === "CANDIDATE" ||
      p.scope === "DEFERRED" ||
      p.scope === "UNDER_REVIEW"
    ) {
      scope = p.scope;
    }
  } catch {
    // Keep honest fallbacks (reqKey + APPROVED) for a corrupt snapshot.
  }
  return {
    id: row.id,
    requirementId: row.entityId,
    reqKey: row.reqKey,
    entityVersion: row.entityVersion,
    title,
    lifecycle,
    scope,
  };
}

function toSummary(row: BaselineRow, itemCount: number): RequirementBaselineSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    versionLabel: row.versionLabel,
    status: row.status === "SUPERSEDED" ? "SUPERSEDED" : "ACTIVE",
    itemCount,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class BaselineService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  private async loadBaseline(userId: string, baselineId: string) {
    const row = await prisma.requirementBaseline.findUnique({ where: { id: baselineId } });
    if (!row) throw new NotFoundException("Baseline not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    return row;
  }

  async createBaseline(
    userId: string,
    projectId: string,
    input: CreateBaselineInput,
  ): Promise<RequirementBaselineDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create baselines");
    const rows = (await prisma.productEntity.findMany({
      where: { projectId, type: "REQUIREMENT" },
      take: 500,
    })) as unknown as RequirementEntityRow[];
    const approved = rows
      .map((r) => ({ row: r, dto: toRequirementDto(r) }))
      .filter((x) => x.dto.lifecycle === "APPROVED");
    if (approved.length === 0) {
      throw new BadRequestException(
        "No APPROVED requirements to baseline. Approve requirements first.",
      );
    }
    const created = await prisma.$transaction(async (tx) => {
      const baseline = await tx.requirementBaseline.create({
        data: {
          projectId,
          workspaceId: project.workspaceId,
          name: input.name,
          versionLabel: input.versionLabel,
          createdById: userId,
        },
      });
      await tx.requirementBaselineItem.createMany({
        data: approved.map((x) => ({
          baselineId: baseline.id,
          entityId: x.dto.id,
          reqKey: x.dto.key,
          entityVersion: x.dto.version,
          snapshotJson: JSON.stringify(snapshotOf(x.row)),
        })),
      });
      return baseline;
    });
    await prisma.auditEvent.create({
      data: {
        action: "requirement.baseline_created",
        entity: "requirement",
        entityId: created.id,
        workspaceId: project.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({ items: approved.length, versionLabel: input.versionLabel }),
      },
    });
    return this.getBaseline(userId, created.id);
  }

  async listBaselines(userId: string, projectId: string): Promise<RequirementBaselineSummary[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.requirementBaseline.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { items: true } } },
    });
    return rows.map((r) => toSummary(r, r._count.items));
  }

  async getBaseline(userId: string, baselineId: string): Promise<RequirementBaselineDto> {
    await this.loadBaseline(userId, baselineId);
    const row = await prisma.requirementBaseline.findUnique({
      where: { id: baselineId },
      include: { items: { orderBy: { reqKey: "asc" } } },
    });
    if (!row) throw new NotFoundException("Baseline not found");
    const items = row.items.map(itemFromRow);
    return { ...toSummary(row, items.length), items };
  }

  /**
   * Baseline items vs current non-archived requirements, keyed by REQ key:
   * added (current only), removed (baseline only — archived counts as
   * removed), changed (version moved), unchanged (same version).
   */
  async compareBaseline(userId: string, baselineId: string): Promise<BaselineCompare> {
    const base = await this.getBaseline(userId, baselineId);
    const current = await this.requirements.listRequirements(userId, base.projectId, {});
    const baseByKey = new Map(base.items.map((i) => [i.reqKey, i]));
    const currentByKey = new Map(current.map((r) => [r.key, r]));
    const added: BaselineCompare["added"] = [];
    const removed: BaselineCompare["removed"] = [];
    const changed: BaselineCompare["changed"] = [];
    let unchangedCount = 0;
    for (const r of current) {
      const item = baseByKey.get(r.key);
      if (!item) {
        added.push({ key: r.key, title: r.title });
      } else if (r.version !== item.entityVersion) {
        changed.push({
          key: r.key,
          title: r.title,
          baselineVersion: item.entityVersion,
          currentVersion: r.version,
        });
      } else {
        unchangedCount++;
      }
    }
    for (const item of base.items) {
      if (!currentByKey.has(item.reqKey)) {
        removed.push({ key: item.reqKey, title: item.title, baselineVersion: item.entityVersion });
      }
    }
    return {
      baselineId: base.id,
      baselineName: base.name,
      added,
      removed,
      changed,
      unchangedCount,
    };
  }
}
