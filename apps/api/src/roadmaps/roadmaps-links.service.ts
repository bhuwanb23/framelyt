import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  ROADMAP_EVENT,
  roadmapViewFiltersSchema,
  type CreateRoadmapLinkInput,
  type CreateRoadmapSavedViewInput,
  type RoadmapLinkDto,
  type RoadmapLinkTarget,
  type RoadmapLinkType,
  type RoadmapSavedViewDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./roadmaps.mappers.js";

const LINK_TYPES: RoadmapLinkType[] = ["IMPLEMENTS", "CONTRIBUTES_TO", "RELATES_TO"];

// Stage 3.9.16 (§20 boundary): items link to requirements, goals, and
// decisions through the Product Brain; OPPORTUNITY (Ideation) is the
// fourth RELATES_TO flavor. IMPLEMENTS/CONTRIBUTES_TO stay strict.
const TARGET_TYPES: Record<RoadmapLinkType, string[]> = {
  IMPLEMENTS: ["REQUIREMENT"],
  CONTRIBUTES_TO: ["GOAL"],
  RELATES_TO: ["REQUIREMENT", "GOAL", "DECISION", "OPPORTUNITY"],
};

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
 * Stage 3.9.7 item linking + 3.9.6 saved views. Links are Relationship
 * rows (IMPLEMENTS item->requirement, CONTRIBUTES_TO item->goal,
 * RELATES_TO either); hierarchy stays payload parentId, never mixed.
 */
@Injectable()
export class RoadmapsLinksService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadItemForAccess(userId: string, itemId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: itemId } });
    if (!row || row.type !== "ROADMAP_ITEM") {
      throw new NotFoundException("Roadmap item not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify roadmap item links");
    return { row, project };
  }

  async createLink(
    userId: string,
    itemId: string,
    input: CreateRoadmapLinkInput,
  ): Promise<RoadmapLinkDto> {
    const { row, project } = await this.loadItemForAccess(userId, itemId, true);
    const target = await prisma.productEntity.findUnique({
      where: { id: input.targetId },
    });
    if (!target || target.projectId !== row.projectId) {
      throw new NotFoundException("Link target not found in this project");
    }
    if (!TARGET_TYPES[input.linkType].includes(target.type)) {
      throw new BadRequestException(
        `${input.linkType} links require a ${TARGET_TYPES[input.linkType].join(" or ")} target (got ${target.type}).`,
      );
    }
    let created: { id: string };
    try {
      created = await prisma.relationship.create({
        data: {
          sourceId: itemId,
          targetId: input.targetId,
          type: input.linkType,
          explanation: `Roadmap item link (${input.linkType})`,
          createdBy: userId,
        },
        select: { id: true },
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: string }).code === "P2002"
      ) {
        throw new ConflictException("This link already exists.");
      }
      throw error;
    }
    await writeAudit(userId, ROADMAP_EVENT.itemUpdated, itemId, project.workspaceId, {
      linkType: input.linkType,
      targetId: input.targetId,
    });
    return {
      id: created.id,
      sourceId: itemId,
      targetId: target.id,
      targetType: target.type,
      targetTitle: target.title,
      linkType: input.linkType,
    };
  }

  async listLinks(userId: string, itemId: string): Promise<RoadmapLinkDto[]> {
    await this.loadItemForAccess(userId, itemId, false);
    const rels = await prisma.relationship.findMany({
      where: { sourceId: itemId, type: { in: LINK_TYPES } },
      orderBy: { createdAt: "asc" },
    });
    if (rels.length === 0) return [];
    const targets = await prisma.productEntity.findMany({
      where: { id: { in: rels.map((r) => r.targetId) } },
      select: { id: true, type: true, title: true },
    });
    const byId = new Map(targets.map((t) => [t.id, t]));
    const out: RoadmapLinkDto[] = [];
    for (const rel of rels) {
      const target = byId.get(rel.targetId);
      if (!target) continue;
      out.push({
        id: rel.id,
        sourceId: rel.sourceId,
        targetId: rel.targetId,
        targetType: target.type,
        targetTitle: target.title,
        linkType: rel.type as RoadmapLinkType,
      });
    }
    return out;
  }

  async deleteLink(userId: string, itemId: string, linkId: string): Promise<{ deleted: true }> {
    const { project } = await this.loadItemForAccess(userId, itemId, true);
    const rel = await prisma.relationship.findUnique({ where: { id: linkId } });
    if (!rel || rel.sourceId !== itemId) {
      throw new NotFoundException("Roadmap item link not found");
    }
    await prisma.relationship.delete({ where: { id: linkId } });
    await writeAudit(userId, ROADMAP_EVENT.itemUpdated, itemId, project.workspaceId, {
      linkRemoved: linkId,
    });
    return { deleted: true };
  }

  async listLinkTargets(userId: string, projectId: string): Promise<RoadmapLinkTarget[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: { in: ["REQUIREMENT", "GOAL", "DECISION", "OPPORTUNITY"] } },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    return rows.map((row) => {
      const payload = parsePayload(row.payloadJson);
      return {
        id: row.id,
        type: row.type as "REQUIREMENT" | "GOAL" | "DECISION" | "OPPORTUNITY",
        title: row.title,
        key: typeof payload.key === "string" ? payload.key : null,
      };
    });
  }

  // ---- Saved views (per-user) ----

  private toSavedViewDto(row: {
    id: string;
    projectId: string;
    roadmapId: string | null;
    userId: string;
    name: string;
    viewType: string;
    filtersJson: string;
    createdAt: Date;
    updatedAt: Date;
  }): RoadmapSavedViewDto {
    let filters: RoadmapSavedViewDto["filters"] = {};
    try {
      const parsed = roadmapViewFiltersSchema.safeParse(JSON.parse(row.filtersJson) as unknown);
      if (parsed.success) filters = parsed.data;
    } catch {
      filters = {};
    }
    return {
      id: row.id,
      projectId: row.projectId,
      roadmapId: row.roadmapId,
      userId: row.userId,
      name: row.name,
      viewType: row.viewType as RoadmapSavedViewDto["viewType"],
      filters,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createSavedView(
    userId: string,
    projectId: string,
    input: CreateRoadmapSavedViewInput,
  ): Promise<RoadmapSavedViewDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "save roadmap views");
    const row = await prisma.roadmapSavedView.create({
      data: {
        projectId,
        roadmapId: input.roadmapId ?? null,
        userId,
        name: input.name,
        viewType: input.viewType,
        filtersJson: JSON.stringify(input.filters ?? {}),
      },
    });
    return this.toSavedViewDto(row);
  }

  async listSavedViews(userId: string, projectId: string): Promise<RoadmapSavedViewDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.roadmapSavedView.findMany({
      where: { projectId, userId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map((r) => this.toSavedViewDto(r));
  }

  async deleteSavedView(
    userId: string,
    projectId: string,
    viewId: string,
  ): Promise<{ deleted: true }> {
    await this.authz.assertProjectAccess(userId, projectId);
    const row = await prisma.roadmapSavedView.findUnique({ where: { id: viewId } });
    if (!row || row.projectId !== projectId || row.userId !== userId) {
      throw new NotFoundException("Saved view not found");
    }
    await prisma.roadmapSavedView.delete({ where: { id: viewId } });
    return { deleted: true };
  }
}
