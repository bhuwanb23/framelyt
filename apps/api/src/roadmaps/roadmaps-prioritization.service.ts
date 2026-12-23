import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { parseEntityPayload } from "@onesource/shared";
import { prisma } from "@onesource/database";
import {
  ROADMAP_EVENT,
  roadmapPrioritizationSchema,
  type RoadmapItemDto,
  type RoadmapPrioritizationInput,
  type RoadmapPrioritizationPreview,
  type RoadmapRanking,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  parsePayload,
  snapshotOf,
  toRoadmapItemDto,
  type RoadmapEntityRow,
} from "./roadmaps.mappers.js";
import { scoreRoadmapPrioritization } from "./roadmaps-prioritization-score.js";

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

/**
 * Stage 3.9.10 prioritization: deterministic preview (no writes) and
 * apply (payload.prioritization + revision + audit, version-checked).
 * The stored explanation cites linked-evidence counts so a score can be
 * audited against the item's requirement/goal links.
 */
@Injectable()
export class RoadmapsPrioritizationService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadItemForAccess(userId: string, itemId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: itemId } });
    if (!row || row.type !== "ROADMAP_ITEM") {
      throw new NotFoundException("Roadmap item not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "prioritize roadmap items");
    return { row, project };
  }

  private async loadRoadmapForAccess(userId: string, roadmapId: string) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { project } = await this.authz.assertProjectAccess(userId, row.projectId);
    return { row, project };
  }

  preview(input: RoadmapPrioritizationInput): RoadmapPrioritizationPreview {
    const result = scoreRoadmapPrioritization(input);
    return {
      method: input.method,
      score: result.score ?? null,
      explanation: result.explanation,
      missingInputs: result.missingInputs,
    };
  }

  async previewForRoadmap(
    userId: string,
    roadmapId: string,
    input: RoadmapPrioritizationInput,
  ): Promise<RoadmapPrioritizationPreview> {
    await this.loadRoadmapForAccess(userId, roadmapId);
    return this.preview(input);
  }

  async prioritize(
    userId: string,
    itemId: string,
    input: RoadmapPrioritizationInput,
  ): Promise<RoadmapItemDto> {
    const { row, project } = await this.loadItemForAccess(userId, itemId, true);
    const result = scoreRoadmapPrioritization(input);
    const [reqLinks, goalLinks] = await Promise.all([
      prisma.relationship.count({ where: { sourceId: itemId, type: "IMPLEMENTS" } }),
      prisma.relationship.count({ where: { sourceId: itemId, type: "CONTRIBUTES_TO" } }),
    ]);
    const explanation = `${result.explanation} Evidence: ${reqLinks} linked requirement(s), ${goalLinks} goal(s).`;
    const stored: Record<string, unknown> = { ...input };
    if (result.score !== undefined) stored.score = result.score;
    stored.explanation = explanation.slice(0, 2000);

    const merged: Record<string, unknown> = {
      ...parsePayload(row.payloadJson),
      prioritization: stored,
    };
    const payload = parseEntityPayload("ROADMAP_ITEM", merged);
    const updated = await prisma.productEntity.updateMany({
      where: { id: itemId, version: row.version },
      data: {
        version: { increment: 1 },
        payloadJson: JSON.stringify(payload),
        updatedBy: userId,
      },
    });
    if (updated.count === 0) {
      throw new ConflictException(
        "Roadmap item changed since you loaded it (version conflict). Reload and try again.",
      );
    }
    const fresh = (await prisma.productEntity.findUnique({
      where: { id: itemId },
    })) as unknown as RoadmapEntityRow;
    await prisma.roadmapRevision.create({
      data: {
        entityId: itemId,
        projectId: row.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(snapshotOf(fresh)),
        changeReason: null,
        createdById: userId,
      },
    });
    await writeAudit(userId, ROADMAP_EVENT.itemUpdated, itemId, project.workspaceId, {
      prioritizationMethod: input.method,
      score: result.score ?? null,
    });
    const edges = await prisma.relationship.findMany({
      where: { sourceId: itemId, type: { in: ["DEPENDS_ON", "IMPLEMENTS", "CONTRIBUTES_TO"] } },
      select: { type: true, targetId: true },
    });
    return toRoadmapItemDto(fresh, {
      dependencyIds: edges.filter((e) => e.type === "DEPENDS_ON").map((e) => e.targetId),
      requirementIds: edges.filter((e) => e.type === "IMPLEMENTS").map((e) => e.targetId),
      goalIds: edges.filter((e) => e.type === "CONTRIBUTES_TO").map((e) => e.targetId),
    });
  }

  async ranking(userId: string, roadmapId: string): Promise<RoadmapRanking> {
    const { row } = await this.loadRoadmapForAccess(userId, roadmapId);
    const all = await prisma.productEntity.findMany({
      where: { projectId: row.projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    const entries = all
      .filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId)
      .map((r) => {
        const parsed = roadmapPrioritizationSchema.safeParse(
          parsePayload(r.payloadJson).prioritization,
        );
        const block = parsed.success ? parsed.data : null;
        return {
          itemId: r.id,
          title: r.title,
          score: block?.score ?? null,
          method: block?.method ?? null,
        };
      })
      .sort((a, b) => {
        if (a.score === null && b.score === null) return a.title.localeCompare(b.title);
        if (a.score === null) return 1;
        if (b.score === null) return -1;
        return b.score - a.score || a.title.localeCompare(b.title);
      });
    return {
      roadmapId,
      items: entries.map((e, idx) => ({ ...e, rank: idx + 1 })),
    };
  }
}
