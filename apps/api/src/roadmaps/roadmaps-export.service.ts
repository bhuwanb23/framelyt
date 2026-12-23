import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateRoadmapShareInput,
  RoadmapExportDocument,
  RoadmapExportItem,
  RoadmapExportQuery,
  RoadmapPublicView,
  RoadmapShareCreated,
  RoadmapShareDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { currentLifecycle } from "./roadmaps-lifecycle.service.js";
import { renderCsv, renderSvg, slugifyTitle } from "./roadmaps-export-render.js";
import { parsePayload } from "./roadmaps.mappers.js";

/**
 * Stage 3.9.19 export + sharing. Exports render server-side from
 * canonical rows or an immutable baseline snapshot (gate: output
 * accurately represents the selected baseline). Shares store only
 * SHA-256 token hashes; the public route is the single
 * unauthenticated surface in the roadmap API.
 */

interface SourceItem {
  id: string;
  title: string;
  payload: Record<string, unknown>;
}

interface SourceEdge {
  dependentId: string;
  prerequisiteId: string;
}

type ShareRow = {
  id: string;
  roadmapId: string;
  status?: string;
  tokenHash?: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function shareStatus(row: ShareRow, now: Date): RoadmapShareDto["status"] {
  if (row.revokedAt) return "REVOKED";
  if (row.expiresAt && row.expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}

function toShareDto(row: ShareRow): RoadmapShareDto {
  return {
    id: row.id,
    roadmapId: row.roadmapId,
    status: shareStatus(row, new Date()),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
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

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

@Injectable()
export class RoadmapsExportService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadRoadmapRow(roadmapId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!row || row.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) {
      this.authz.assertRole(role, "member", "share and export roadmaps");
    }
    return row;
  }

  private async loadCanonicalSource(
    roadmap: { projectId: string },
    roadmapId: string,
  ): Promise<{ items: SourceItem[]; edges: SourceEdge[] }> {
    const rows = await prisma.productEntity.findMany({
      where: { projectId: roadmap.projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    const items: SourceItem[] = rows
      .filter((r) => parsePayload(r.payloadJson).roadmapId === roadmapId)
      .map((r) => ({ id: r.id, title: r.title, payload: parsePayload(r.payloadJson) }));
    const itemIds = items.map((i) => i.id);
    const itemIdSet = new Set(itemIds);
    const edgeRows =
      itemIds.length > 0
        ? await prisma.relationship.findMany({
            where: { type: "DEPENDS_ON", sourceId: { in: itemIds } },
            take: 5000,
          })
        : [];
    return {
      items,
      edges: edgeRows
        .filter((e) => itemIdSet.has(e.targetId))
        .map((e) => ({ dependentId: e.sourceId, prerequisiteId: e.targetId })),
    };
  }

  private async buildDocument(
    userId: string,
    roadmapId: string,
    query: RoadmapExportQuery,
  ): Promise<RoadmapExportDocument> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, false);
    let source: { items: SourceItem[]; edges: SourceEdge[] };
    let sourceMeta: RoadmapExportDocument["source"];
    if (query.baselineId) {
      const baseline = await prisma.roadmapBaseline.findFirst({
        where: { id: query.baselineId, roadmapId },
      });
      if (!baseline) throw new NotFoundException("Roadmap baseline not found");
      const snapshot = JSON.parse(baseline.snapshotJson) as {
        items: Array<{ id: string; title: string; payload: Record<string, unknown> }>;
        edges: Array<{ sourceId: string; targetId: string }>;
      };
      source = {
        items: snapshot.items.map((i) => ({ id: i.id, title: i.title, payload: i.payload })),
        edges: snapshot.edges.map((e) => ({
          dependentId: e.sourceId,
          prerequisiteId: e.targetId,
        })),
      };
      sourceMeta = { type: "baseline", baselineId: baseline.id, baselineName: baseline.name };
    } else {
      source = await this.loadCanonicalSource(roadmap, roadmapId);
      sourceMeta = { type: "canonical", baselineId: null, baselineName: null };
    }

    const byId = new Map(source.items.map((i) => [i.id, i]));
    const titleOf = (id: string): string => byId.get(id)?.title ?? id;
    const dependsOnTitles = (id: string): string[] =>
      source.edges.filter((e) => e.dependentId === id).map((e) => titleOf(e.prerequisiteId));

    const isUnderRelease = (item: SourceItem): boolean => {
      let cursor = str(item.payload.parentId);
      let hops = 0;
      while (cursor && hops < 50) {
        const parent = byId.get(cursor);
        if (!parent) return false;
        if (str(parent.payload.itemType) === "RELEASE") return true;
        cursor = str(parent.payload.parentId);
        hops += 1;
      }
      return false;
    };

    const audience = query.audience;
    const filtered = source.items.filter((item) => {
      const status = str(item.payload.planningStatus) ?? "PROPOSED";
      if (status === "CANCELLED") return false;
      const type = str(item.payload.itemType) ?? "FEATURE";
      if (audience === "EXECUTIVE") return type === "MILESTONE" || type === "RELEASE";
      if (audience === "RELEASE") {
        return type === "RELEASE" || type === "MILESTONE" || isUnderRelease(item);
      }
      return true;
    });

    const items: RoadmapExportItem[] = filtered
      .slice()
      .sort((a, b) => a.title.localeCompare(b.title))
      .map((item) => {
        const p = item.payload;
        const engineering = audience === "ENGINEERING";
        const release = audience === "RELEASE";
        return {
          id: item.id,
          title: item.title,
          itemType: (str(p.itemType) ?? "FEATURE") as RoadmapExportItem["itemType"],
          planningStatus: (str(p.planningStatus) ??
            "PROPOSED") as RoadmapExportItem["planningStatus"],
          parentId: str(p.parentId),
          priority: engineering ? num(p.priority) : null,
          estimateValue: engineering || release ? num(p.estimateValue) : null,
          estimateUnit: engineering || release ? str(p.estimateUnit) : null,
          ownerId: engineering ? str(p.ownerId) : null,
          startDate: str(p.startDate),
          endDate: str(p.endDate),
          targetDate: str(p.targetDate),
          committedDate: engineering ? str(p.committedDate) : null,
          nowNextLater: str(p.nowNextLater),
          dependsOnTitles: engineering ? dependsOnTitles(item.id) : [],
        };
      });

    return {
      roadmap: {
        id: roadmap.id,
        title: roadmap.title,
        lifecycleStatus: currentLifecycle(roadmap),
      },
      audience,
      source: sourceMeta,
      generatedAt: new Date().toISOString(),
      summary: {
        itemCount: items.length,
        milestoneCount: items.filter((i) => i.itemType === "MILESTONE").length,
        releaseCount: items.filter((i) => i.itemType === "RELEASE").length,
      },
      items,
    };
  }

  async exportRoadmap(
    userId: string,
    roadmapId: string,
    query: RoadmapExportQuery,
  ): Promise<{ contentType: string; filename: string; body: string }> {
    const doc = await this.buildDocument(userId, roadmapId, query);
    const slug = slugifyTitle(doc.roadmap.title);
    const audienceSlug = doc.audience.toLowerCase();
    if (query.format === "CSV") {
      return {
        contentType: "text/csv; charset=utf-8",
        filename: `${slug}-${audienceSlug}.csv`,
        body: renderCsv(doc),
      };
    }
    if (query.format === "SVG") {
      return {
        contentType: "image/svg+xml; charset=utf-8",
        filename: `${slug}-${audienceSlug}.svg`,
        body: renderSvg(doc),
      };
    }
    return {
      contentType: "application/json; charset=utf-8",
      filename: `${slug}-${audienceSlug}.json`,
      body: JSON.stringify(doc, null, 2),
    };
  }

  async createShare(
    userId: string,
    roadmapId: string,
    input: CreateRoadmapShareInput,
  ): Promise<RoadmapShareCreated> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const token = randomBytes(32).toString("base64url");
    const expiresAt =
      input.expiresInDays === undefined
        ? null
        : new Date(Date.now() + input.expiresInDays * 86_400_000);
    const row = await prisma.roadmapShare.create({
      data: {
        roadmapId,
        projectId: roadmap.projectId,
        tokenHash: hashToken(token),
        expiresAt,
        createdById: userId,
      },
    });
    await writeAudit(userId, "roadmap.share.created", roadmapId, roadmap.workspaceId, {
      shareId: row.id,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    });
    return {
      id: row.id,
      roadmapId,
      token,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listShares(userId: string, roadmapId: string): Promise<RoadmapShareDto[]> {
    await this.loadRoadmapRow(roadmapId, userId, false);
    const rows = await prisma.roadmapShare.findMany({
      where: { roadmapId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toShareDto);
  }

  async revokeShare(userId: string, roadmapId: string, shareId: string): Promise<RoadmapShareDto> {
    const roadmap = await this.loadRoadmapRow(roadmapId, userId, true);
    const existing = await prisma.roadmapShare.findFirst({
      where: { id: shareId, roadmapId },
    });
    if (!existing) throw new NotFoundException("Roadmap share not found");
    if (existing.revokedAt) return toShareDto(existing);
    const updated = await prisma.roadmapShare.update({
      where: { id: shareId },
      data: { revokedAt: new Date() },
    });
    await writeAudit(userId, "roadmap.share.revoked", roadmapId, roadmap.workspaceId, {
      shareId,
    });
    return toShareDto(updated);
  }

  /** Unauthenticated read: uniform 404 for invalid/revoked/expired tokens. */
  async getPublicShare(token: string): Promise<RoadmapPublicView> {
    const notFound = (): never => {
      throw new NotFoundException("Share link not found");
    };
    const share = await prisma.roadmapShare.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!share || share.revokedAt) notFound();
    const active = share as NonNullable<typeof share>;
    if (active.expiresAt && active.expiresAt <= new Date()) notFound();
    const roadmap = await prisma.productEntity.findUnique({
      where: { id: active.roadmapId },
    });
    if (!roadmap || roadmap.type !== "ROADMAP") notFound();
    const rm = roadmap as NonNullable<typeof roadmap>;
    const { items } = await this.loadCanonicalSource(rm, rm.id);
    const visible = items
      .filter((i) => str(i.payload.planningStatus) !== "CANCELLED")
      .sort((a, b) => a.title.localeCompare(b.title));
    return {
      roadmap: { id: rm.id, title: rm.title, lifecycleStatus: currentLifecycle(rm) },
      generatedAt: new Date().toISOString(),
      milestones: visible
        .filter((i) => str(i.payload.itemType) === "MILESTONE")
        .map((i) => ({
          id: i.id,
          title: i.title,
          planningStatus: (str(i.payload.planningStatus) ??
            "PROPOSED") as RoadmapPublicView["milestones"][number]["planningStatus"],
          targetDate: str(i.payload.targetDate),
          startDate: str(i.payload.startDate),
          endDate: str(i.payload.endDate),
        })),
      items: visible.map((i) => ({
        id: i.id,
        title: i.title,
        itemType: (str(i.payload.itemType) ??
          "FEATURE") as RoadmapPublicView["items"][number]["itemType"],
        planningStatus: (str(i.payload.planningStatus) ??
          "PROPOSED") as RoadmapPublicView["items"][number]["planningStatus"],
        nowNextLater: str(i.payload.nowNextLater),
        startDate: str(i.payload.startDate),
        endDate: str(i.payload.endDate),
      })),
    };
  }
}
