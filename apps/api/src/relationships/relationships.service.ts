import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateRelationshipInput,
  EntityTrace,
  ProductEntityType,
  RelationshipDto,
  RelationshipType,
  TraceNode,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ChangesService } from "../changes/changes.service.js";

/**
 * Phase 2.9 relationship and dependency engine.
 * Edges live in one table. Walks run in code with a depth cap.
 * Acyclic types cannot close a loop. Duplicates return 409.
 * Cross-project links return 404 so existence stays hidden.
 */

const MAX_DEPTH = 10;

const ACYCLIC_TYPES = new Set(["DEPENDS_ON", "BLOCKS", "DERIVED_FROM", "IMPLEMENTS", "SUPERSEDES"]);

const SYMMETRIC_TYPES = new Set(["RELATES_TO"]);

// source type -> allowed relationship types. Targets checked per rule below.
const RULES: Record<string, { types: string[]; targets: string[] }> = {
  REQUIREMENT: {
    types: ["SUPPORTED_BY", "DERIVED_FROM", "DEPENDS_ON", "RELATES_TO", "REFERENCES"],
    targets: [
      "SOURCE",
      "INSIGHT",
      "OPPORTUNITY",
      "GOAL",
      "REQUIREMENT",
      "FEATURE",
      "DECISION",
      "TASK",
      "METRIC",
      "ASSUMPTION",
      "RISK",
      "MILESTONE",
    ],
  },
  INSIGHT: {
    types: ["SUPPORTED_BY", "DERIVED_FROM", "RELATES_TO", "REFERENCES"],
    targets: ["SOURCE", "INSIGHT", "OPPORTUNITY", "GOAL", "REQUIREMENT", "DECISION", "ASSUMPTION"],
  },
  TASK: {
    types: ["IMPLEMENTS", "DEPENDS_ON", "BLOCKS", "RELATES_TO", "REFERENCES"],
    targets: ["REQUIREMENT", "FEATURE", "DECISION", "TASK", "MILESTONE"],
  },
  FEATURE: {
    types: ["IMPLEMENTS", "DERIVED_FROM", "DEPENDS_ON", "RELATES_TO", "REFERENCES", "MEASURES"],
    targets: ["REQUIREMENT", "GOAL", "FEATURE", "TASK", "METRIC", "DECISION"],
  },
  MILESTONE: {
    types: ["DEPENDS_ON", "RELATES_TO", "REFERENCES"],
    targets: ["MILESTONE", "FEATURE", "GOAL", "METRIC", "TASK"],
  },
  METRIC: {
    types: ["MEASURES", "RELATES_TO", "REFERENCES"],
    targets: ["REQUIREMENT", "FEATURE", "GOAL", "MILESTONE", "PRODUCT"],
  },
  DECISION: {
    types: [
      "SUPERSEDES",
      "DERIVED_FROM",
      "RELATES_TO",
      "REFERENCES",
      "SUPPORTS",
      "EXCLUDES",
      "AFFECTS",
      "CONSTRAINS",
    ],
    targets: ["DECISION", "GOAL", "REQUIREMENT", "INSIGHT", "FEATURE", "ROADMAP", "SOURCE"],
  },
  GOAL: {
    types: ["DERIVED_FROM", "DEPENDS_ON", "RELATES_TO", "MEASURES", "REFERENCES"],
    targets: ["OPPORTUNITY", "INSIGHT", "METRIC", "REQUIREMENT", "GOAL"],
  },
  OPPORTUNITY: {
    types: ["DERIVED_FROM", "SUPPORTED_BY", "RELATES_TO"],
    targets: ["SOURCE", "INSIGHT", "GOAL", "ASSUMPTION"],
  },
  ASSUMPTION: {
    types: ["RELATES_TO", "REFERENCES", "SUPPORTED_BY"],
    targets: ["SOURCE", "INSIGHT", "RISK", "REQUIREMENT"],
  },
  RISK: {
    types: ["RELATES_TO", "REFERENCES"],
    targets: ["REQUIREMENT", "FEATURE", "ASSUMPTION", "TASK", "MILESTONE"],
  },
  SOURCE: { types: ["REFERENCES", "RELATES_TO"], targets: ["INSIGHT", "REQUIREMENT", "SOURCE"] },
  PRODUCT: { types: ["RELATES_TO", "REFERENCES"], targets: ["GOAL", "FEATURE", "METRIC"] },
};

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  // Stage 2 final check: link audit rows to the workspace for the read route.
  const rel = await prisma.relationship.findUnique({
    where: { id: entityId },
    select: { source: { select: { workspaceId: true } } },
  });
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "relationship",
      entityId,
      workspaceId: rel?.source.workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

type EdgeRow = {
  id: string;
  sourceId: string;
  targetId: string;
  type: string;
  verificationStatus: string;
  explanation: string | null;
  createdBy: string;
  createdAt: Date;
};

function toDto(row: EdgeRow, sourceType: string, targetType: string): RelationshipDto {
  return {
    id: row.id,
    sourceId: row.sourceId,
    sourceType: sourceType as ProductEntityType,
    targetId: row.targetId,
    targetType: targetType as ProductEntityType,
    type: row.type as RelationshipType,
    verificationStatus: row.verificationStatus as RelationshipDto["verificationStatus"],
    explanation: row.explanation,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class RelationshipsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ChangesService) private readonly changes: ChangesService,
  ) {}

  private async loadEntity(userId: string, entityId: string) {
    const entity = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!entity) throw new NotFoundException("Entity not found");
    await this.authz.assertEntityAccess(userId, entity);
    return entity;
  }

  private async loadForWrite(userId: string, entityId: string) {
    const entity = await this.loadEntity(userId, entityId);
    const { role } = await this.authz.assertProjectAccess(userId, entity.projectId);
    this.authz.assertRole(role, "member", "modify relationships");
    return entity;
  }

  /** Would adding source->target of this type close a cycle? */
  private async createsCycle(sourceId: string, targetId: string, type: string): Promise<boolean> {
    if (!ACYCLIC_TYPES.has(type)) return false;
    // Walk downstream from target; if we reach source, the new edge closes a loop.
    const seen = new Set<string>([targetId]);
    const queue: string[] = [targetId];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      if (current === sourceId) return true;
      const edges = await prisma.relationship.findMany({
        where: { sourceId: current, type: { in: [...ACYCLIC_TYPES] } },
        select: { targetId: true },
      });
      for (const edge of edges) {
        if (!seen.has(edge.targetId)) {
          seen.add(edge.targetId);
          queue.push(edge.targetId);
        }
      }
    }
    return false;
  }

  async createRelationship(
    userId: string,
    sourceId: string,
    input: CreateRelationshipInput,
  ): Promise<RelationshipDto> {
    const source = await this.loadForWrite(userId, sourceId);
    const target = await prisma.productEntity.findUnique({ where: { id: input.targetId } });
    if (
      !target ||
      target.projectId !== source.projectId ||
      target.workspaceId !== source.workspaceId
    ) {
      throw new NotFoundException("Target entity not found in this project");
    }
    if (source.id === target.id) {
      throw new BadRequestException("An entity cannot link to itself.");
    }
    if (target.status === "ARCHIVED" || source.status === "ARCHIVED") {
      throw new BadRequestException("Archived entities cannot take new relationships.");
    }
    const rule = RULES[source.type];
    if (!rule || !rule.types.includes(input.type) || !rule.targets.includes(target.type)) {
      throw new BadRequestException(
        `Link ${source.type} ${input.type} ${target.type} is not allowed.`,
      );
    }
    const duplicate = await prisma.relationship.findFirst({
      where: {
        OR: [
          { sourceId: source.id, targetId: target.id, type: input.type },
          ...(SYMMETRIC_TYPES.has(input.type)
            ? [{ sourceId: target.id, targetId: source.id, type: input.type }]
            : []),
        ],
      },
    });
    if (duplicate) {
      throw new ConflictException("This relationship already exists.");
    }
    if (await this.createsCycle(source.id, target.id, input.type)) {
      throw new ConflictException(
        "This link would create a cycle. Cyclic dependencies are prohibited.",
      );
    }
    const row = await prisma.relationship.create({
      data: {
        sourceId: source.id,
        targetId: target.id,
        type: input.type,
        verificationStatus: input.verificationStatus,
        explanation: input.explanation ?? null,
        createdBy: userId,
      },
    });
    await this.changes.record({
      subject: "RELATIONSHIP",
      subjectId: row.id,
      projectId: source.projectId,
      versionFrom: null,
      versionTo: null,
      fields: [
        { path: "sourceId", before: null, after: source.id },
        { path: "targetId", before: null, after: target.id },
        { path: "type", before: null, after: input.type },
      ],
      actorId: userId,
      reason: input.reason ?? null,
    });
    await writeAudit(userId, "relationship.created", row.id, {
      sourceId: source.id,
      targetId: target.id,
      type: input.type,
    });
    return toDto(row, source.type, target.type);
  }

  async removeRelationship(userId: string, relationshipId: string): Promise<{ removed: true }> {
    const row = await prisma.relationship.findUnique({ where: { id: relationshipId } });
    if (!row) throw new NotFoundException("Relationship not found");
    const source = await this.loadForWrite(userId, row.sourceId);
    void source;
    await prisma.relationship.delete({ where: { id: relationshipId } });
    await this.changes.record({
      subject: "RELATIONSHIP",
      subjectId: relationshipId,
      projectId: source.projectId,
      versionFrom: null,
      versionTo: null,
      fields: [
        { path: "sourceId", before: row.sourceId, after: null },
        { path: "targetId", before: row.targetId, after: null },
        { path: "type", before: row.type, after: null },
      ],
      actorId: userId,
    });
    await writeAudit(userId, "relationship.removed", relationshipId, { type: row.type });
    return { removed: true };
  }

  private async withTypes(rows: EdgeRow[]): Promise<RelationshipDto[]> {
    if (rows.length === 0) return [];
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.sourceId);
      ids.add(row.targetId);
    }
    const entities = await prisma.productEntity.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, type: true },
    });
    const typeById = new Map(entities.map((e) => [e.id, e.type]));
    return rows.map((row) =>
      toDto(
        row,
        typeById.get(row.sourceId) ?? "REQUIREMENT",
        typeById.get(row.targetId) ?? "SOURCE",
      ),
    );
  }

  async listOutgoing(userId: string, entityId: string): Promise<RelationshipDto[]> {
    await this.loadEntity(userId, entityId);
    const rows = await prisma.relationship.findMany({
      where: { sourceId: entityId },
      orderBy: { createdAt: "asc" },
    });
    return this.withTypes(rows);
  }

  async listIncoming(userId: string, entityId: string): Promise<RelationshipDto[]> {
    await this.loadEntity(userId, entityId);
    const rows = await prisma.relationship.findMany({
      where: { targetId: entityId },
      orderBy: { createdAt: "asc" },
    });
    return this.withTypes(rows);
  }

  private async walk(
    startId: string,
    direction: "upstream" | "downstream",
    typeFilter?: string[],
  ): Promise<TraceNode[]> {
    const nodes: TraceNode[] = [];
    const seen = new Set<string>([startId]);
    let frontier: { id: string; depth: number; via: RelationshipType | null }[] = [
      { id: startId, depth: 0, via: null },
    ];
    while (frontier.length > 0 && (frontier[0]?.depth ?? 0) <= MAX_DEPTH) {
      const next: typeof frontier = [];
      for (const node of frontier) {
        if (node.depth >= MAX_DEPTH) continue;
        const typeWhere = typeFilter ? { type: { in: typeFilter } } : {};
        const picked: {
          otherId: string;
          otherType: string;
          otherTitle: string;
          otherStatus: string;
          edgeType: string;
        }[] =
          direction === "upstream"
            ? await prisma.relationship
                .findMany({
                  where: { targetId: node.id, ...typeWhere },
                  include: {
                    source: { select: { id: true, type: true, title: true, status: true } },
                  },
                })
                .then((edges) =>
                  edges.map((e) => ({
                    otherId: e.source.id,
                    otherType: e.source.type,
                    otherTitle: e.source.title,
                    otherStatus: e.source.status,
                    edgeType: e.type,
                  })),
                )
            : await prisma.relationship
                .findMany({
                  where: { sourceId: node.id, ...typeWhere },
                  include: {
                    target: { select: { id: true, type: true, title: true, status: true } },
                  },
                })
                .then((edges) =>
                  edges.map((e) => ({
                    otherId: e.target.id,
                    otherType: e.target.type,
                    otherTitle: e.target.title,
                    otherStatus: e.target.status,
                    edgeType: e.type,
                  })),
                );
        for (const edge of picked) {
          if (edge.otherStatus === "ARCHIVED") continue;
          if (seen.has(edge.otherId)) continue;
          seen.add(edge.otherId);
          nodes.push({
            entityId: edge.otherId,
            entityType: edge.otherType as ProductEntityType,
            title: edge.otherTitle,
            depth: node.depth + 1,
            via: edge.edgeType as RelationshipType,
          });
          next.push({
            id: edge.otherId,
            depth: node.depth + 1,
            via: edge.edgeType as RelationshipType,
          });
        }
      }
      frontier = next;
    }
    return nodes.sort((a, b) => a.depth - b.depth);
  }

  async trace(userId: string, entityId: string): Promise<EntityTrace> {
    await this.loadEntity(userId, entityId);
    const [upstream, downstream] = await Promise.all([
      this.walk(entityId, "downstream"),
      this.walk(entityId, "upstream"),
    ]);
    const upstreamIds = new Set(upstream.map((n) => n.entityId));
    const hasCycle = downstream.some((n) => upstreamIds.has(n.entityId));
    return { entityId, upstream, downstream, hasCycle };
  }

  async dependencies(userId: string, entityId: string): Promise<TraceNode[]> {
    await this.loadEntity(userId, entityId);
    return this.walk(entityId, "downstream", ["DEPENDS_ON"]);
  }

  async dependents(userId: string, entityId: string): Promise<TraceNode[]> {
    await this.loadEntity(userId, entityId);
    return this.walk(entityId, "upstream", ["DEPENDS_ON"]);
  }
}
