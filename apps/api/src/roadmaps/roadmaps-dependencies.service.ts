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
  type CreateRoadmapDependencyInput,
  type RoadmapDependencyAnalysis,
  type RoadmapDependencyDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./roadmaps.mappers.js";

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
 * Stage 3.9.9 dependency intelligence on the Relationship engine.
 * Storage is always canonical DEPENDS_ON (source depends on target);
 * the BLOCKS input direction is inverted here. Edges must stay inside
 * one roadmap; cycles are rejected with the requirements DFS pattern.
 */
@Injectable()
export class RoadmapsDependenciesService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadItemForAccess(userId: string, itemId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: itemId } });
    if (!row || row.type !== "ROADMAP_ITEM") {
      throw new NotFoundException("Roadmap item not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "manage roadmap item dependencies");
    return { row, project, role };
  }

  /** DFS over DEPENDS_ON edges from `start`; true if `goal` is reachable. */
  private async dependsReachable(start: string, goal: string): Promise<boolean> {
    const seen = new Set<string>();
    const stack = [start];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === goal) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      const edges = await prisma.relationship.findMany({
        where: { sourceId: current, type: "DEPENDS_ON" },
        select: { targetId: true },
      });
      for (const e of edges) stack.push(e.targetId);
    }
    return false;
  }

  private roadmapIdOf(payloadJson: string): string | null {
    const value = parsePayload(payloadJson).roadmapId;
    return typeof value === "string" ? value : null;
  }

  async createDependency(
    userId: string,
    itemId: string,
    input: CreateRoadmapDependencyInput,
  ): Promise<RoadmapDependencyDto> {
    const { row, project } = await this.loadItemForAccess(userId, itemId, true);
    // Normalize to canonical storage: source depends on target.
    const dependentId = input.direction === "DEPENDS_ON" ? itemId : input.targetId;
    const dependencyId = input.direction === "DEPENDS_ON" ? input.targetId : itemId;
    if (dependentId === dependencyId) {
      throw new BadRequestException("A roadmap item cannot depend on itself.");
    }
    const target = await prisma.productEntity.findUnique({ where: { id: input.targetId } });
    if (!target || target.type !== "ROADMAP_ITEM" || target.projectId !== row.projectId) {
      throw new NotFoundException("Dependency target not found in this project");
    }
    const itemRoadmap = this.roadmapIdOf(row.payloadJson);
    const targetRoadmap = this.roadmapIdOf(target.payloadJson);
    if (!itemRoadmap || itemRoadmap !== targetRoadmap) {
      throw new BadRequestException("Dependencies must stay within the same roadmap.");
    }
    if (await this.dependsReachable(dependencyId, dependentId)) {
      throw new BadRequestException(
        "DEPENDS_ON cycle detected: the target already depends on this item.",
      );
    }
    let created: { id: string };
    try {
      created = await prisma.relationship.create({
        data: {
          sourceId: dependentId,
          targetId: dependencyId,
          type: "DEPENDS_ON",
          explanation: `Roadmap dependency (${input.direction})`,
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
        throw new ConflictException("This dependency already exists.");
      }
      throw error;
    }
    await writeAudit(userId, ROADMAP_EVENT.dependencyChanged, itemId, project.workspaceId, {
      direction: input.direction,
      sourceId: dependentId,
      targetId: dependencyId,
    });
    const dependentRow = dependentId === itemId ? row : target;
    const dependencyRow = dependencyId === itemId ? row : target;
    return {
      id: created.id,
      sourceId: dependentId,
      sourceTitle: dependentRow.title,
      targetId: dependencyId,
      targetTitle: dependencyRow.title,
    };
  }

  async listDependencies(userId: string, itemId: string): Promise<RoadmapDependencyDto[]> {
    await this.loadItemForAccess(userId, itemId, false);
    const edges = await prisma.relationship.findMany({
      where: {
        type: "DEPENDS_ON",
        OR: [{ sourceId: itemId }, { targetId: itemId }],
      },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    const titleIds = [...new Set(edges.flatMap((e) => [e.sourceId, e.targetId]))];
    const rows = await prisma.productEntity.findMany({
      where: { id: { in: titleIds } },
      select: { id: true, title: true },
    });
    const titles = new Map(rows.map((r) => [r.id, r.title]));
    return edges.map((e) => ({
      id: e.id,
      sourceId: e.sourceId,
      sourceTitle: titles.get(e.sourceId) ?? "",
      targetId: e.targetId,
      targetTitle: titles.get(e.targetId) ?? "",
    }));
  }

  async deleteDependency(
    userId: string,
    itemId: string,
    edgeId: string,
  ): Promise<{ deleted: true }> {
    const { project } = await this.loadItemForAccess(userId, itemId, true);
    const edge = await prisma.relationship.findUnique({ where: { id: edgeId } });
    if (
      !edge ||
      edge.type !== "DEPENDS_ON" ||
      (edge.sourceId !== itemId && edge.targetId !== itemId)
    ) {
      throw new NotFoundException("Dependency not found for this item");
    }
    await prisma.relationship.delete({ where: { id: edgeId } });
    await writeAudit(userId, ROADMAP_EVENT.dependencyChanged, itemId, project.workspaceId, {
      deleted: edgeId,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
    });
    return { deleted: true };
  }

  async getAnalysis(userId: string, roadmapId: string): Promise<RoadmapDependencyAnalysis> {
    const roadmap = await prisma.productEntity.findUnique({ where: { id: roadmapId } });
    if (!roadmap || roadmap.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    await this.authz.assertProjectAccess(userId, roadmap.projectId);

    const allItems = await prisma.productEntity.findMany({
      where: { projectId: roadmap.projectId, type: "ROADMAP_ITEM" },
      take: 1000,
    });
    const items = allItems.filter((r) => this.roadmapIdOf(r.payloadJson) === roadmapId);
    const itemIds = new Set(items.map((r) => r.id));
    const edges = await prisma.relationship.findMany({
      where: { type: "DEPENDS_ON", sourceId: { in: [...itemIds] } },
      take: 2000,
    });
    const dependsOn = new Map<string, Set<string>>();
    const dependents = new Map<string, Set<string>>();
    for (const id of itemIds) {
      dependsOn.set(id, new Set());
      dependents.set(id, new Set());
    }
    for (const e of edges) {
      if (!itemIds.has(e.targetId)) continue;
      dependsOn.get(e.sourceId)?.add(e.targetId);
      dependents.get(e.targetId)?.add(e.sourceId);
    }

    // Cycle detection (iterative three-color DFS over dependsOn edges).
    let hasCycle = false;
    const color = new Map<string, number>(); // 1=in-stack, 2=done
    for (const start of itemIds) {
      if (color.get(start) === 2) continue;
      const stack: Array<[string, boolean]> = [[start, false]];
      while (stack.length > 0 && !hasCycle) {
        const [node, expanded] = stack.pop()!;
        if (expanded) {
          color.set(node, 2);
          continue;
        }
        if (color.get(node) === 2) continue;
        if (color.get(node) === 1) {
          hasCycle = true;
          break;
        }
        color.set(node, 1);
        stack.push([node, true]);
        for (const nxt of dependsOn.get(node) ?? []) {
          if (color.get(nxt) === 1) {
            hasCycle = true;
            break;
          }
          if (!color.has(nxt)) stack.push([nxt, false]);
        }
      }
      if (hasCycle) break;
    }

    const closure = (from: string, adjacency: Map<string, Set<string>>): string[] => {
      const seen = new Set<string>();
      const stack = [...(adjacency.get(from) ?? [])];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const nxt of adjacency.get(cur) ?? []) stack.push(nxt);
      }
      seen.delete(from);
      return [...seen];
    };

    const statusOf = new Map<string, string>();
    const estimateOf = new Map<string, number>();
    const titleOf = new Map<string, string>();
    for (const r of items) {
      const payload = parsePayload(r.payloadJson);
      statusOf.set(
        r.id,
        typeof payload.planningStatus === "string" ? payload.planningStatus : "PROPOSED",
      );
      estimateOf.set(r.id, typeof payload.estimateValue === "number" ? payload.estimateValue : 0);
      titleOf.set(r.id, r.title);
    }

    // Critical path: max-weight chain following dependsOn edges (memoized,
    // cycle-safe: back-edges contribute 0 and hasCycle reports the truth).
    const memo = new Map<string, { weight: number; next: string | null }>();
    const best = (id: string, stack: Set<string>): number => {
      const hit = memo.get(id);
      if (hit) return hit.weight;
      if (stack.has(id)) return 0;
      stack.add(id);
      let bestNext: string | null = null;
      let bestRest = 0;
      for (const dep of dependsOn.get(id) ?? []) {
        const w = best(dep, stack);
        if (w > bestRest) {
          bestRest = w;
          bestNext = dep;
        }
      }
      stack.delete(id);
      const weight = (estimateOf.get(id) ?? 0) + bestRest;
      memo.set(id, { weight, next: bestNext });
      return weight;
    };
    let criticalPath: string[] = [];
    let bestWeight = -1;
    for (const id of itemIds) {
      const w = best(id, new Set());
      if (w > bestWeight) {
        bestWeight = w;
        criticalPath = [];
        let cur: string | null = id;
        const guard = new Set<string>();
        while (cur && !guard.has(cur)) {
          guard.add(cur);
          criticalPath.push(cur);
          cur = memo.get(cur)?.next ?? null;
        }
      }
    }

    const blockers = items
      .filter((r) => {
        const s = statusOf.get(r.id);
        return s === "IN_PROGRESS" || s === "BLOCKED";
      })
      .map((r) => ({
        itemId: r.id,
        itemTitle: titleOf.get(r.id) ?? r.title,
        blockedBy: [...(dependsOn.get(r.id) ?? [])]
          .filter((dep) => statusOf.get(dep) !== "COMPLETED")
          .map((dep) => ({ itemId: dep, itemTitle: titleOf.get(dep) ?? "" })),
      }))
      .filter((b) => b.blockedBy.length > 0);

    return {
      roadmapId,
      hasCycle,
      criticalPath,
      blockers,
      items: items.map((r) => ({
        itemId: r.id,
        upstream: closure(r.id, dependsOn),
        downstream: closure(r.id, dependents),
      })),
    };
  }
}
