import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  REQUIREMENT_EVENT,
  type CreateDependencyInput,
  type RequirementDependencies,
  type RequirementDependency,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { toRequirementDto, type RequirementEntityRow } from "./requirements.mappers.js";
import { RequirementsService } from "./requirements.service.js";

function toDependencyDto(row: {
  id: string;
  sourceId: string;
  targetId: string;
  type: string;
  explanation: string | null;
  createdBy: string;
  createdAt: Date;
}): RequirementDependency {
  return {
    id: row.id,
    sourceId: row.sourceId,
    targetId: row.targetId,
    type: row.type as RequirementDependency["type"],
    explanation: row.explanation,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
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
      entity: "requirement",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/** Stage 3.8.11 dependency management on the Product Brain Relationship engine. */
@Injectable()
export class DependenciesService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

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

  async addDependency(
    userId: string,
    entityId: string,
    input: CreateDependencyInput,
  ): Promise<RequirementDependency> {
    const source = await this.requirements.getRequirement(userId, entityId);
    const { project, role } = await this.authz.assertProjectAccess(userId, source.projectId);
    this.authz.assertRole(role, "member", "manage requirement dependencies");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before editing dependencies.",
      );
    }
    if (input.targetId === entityId) {
      throw new BadRequestException("A requirement cannot depend on itself.");
    }
    const target = await prisma.productEntity.findUnique({ where: { id: input.targetId } });
    if (!target || target.type !== "REQUIREMENT" || target.projectId !== source.projectId) {
      throw new NotFoundException("Target requirement not found in this project");
    }
    if (input.type === "DEPENDS_ON") {
      const cycle = await this.dependsReachable(input.targetId, entityId);
      if (cycle) {
        throw new BadRequestException(
          "DEPENDS_ON cycle detected: the target already depends on this requirement.",
        );
      }
    }
    let row;
    try {
      row = await prisma.relationship.create({
        data: {
          sourceId: entityId,
          targetId: input.targetId,
          type: input.type,
          explanation: input.explanation ?? null,
          createdBy: userId,
        },
      });
    } catch (error) {
      if (
        error !== null &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: unknown }).code === "P2002"
      ) {
        throw new BadRequestException("This dependency already exists.");
      }
      throw error;
    }
    await writeAudit(userId, REQUIREMENT_EVENT.dependencyChanged, entityId, source.workspaceId, {
      dependencyId: row.id,
      type: input.type,
      targetId: input.targetId,
      direction: "add",
    });
    return toDependencyDto(row);
  }

  async listDependencies(userId: string, entityId: string): Promise<RequirementDependencies> {
    const self = await this.requirements.getRequirement(userId, entityId);
    const [outgoingRows, incomingRows] = await Promise.all([
      prisma.relationship.findMany({
        where: { sourceId: entityId },
        orderBy: { createdAt: "asc" },
      }),
      prisma.relationship.findMany({
        where: { targetId: entityId },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const counterpartIds = [
      ...new Set([...outgoingRows.map((r) => r.targetId), ...incomingRows.map((r) => r.sourceId)]),
    ];
    const counterparts = await prisma.productEntity.findMany({
      where: { id: { in: counterpartIds } },
    });
    const byId = new Map(
      (counterparts as unknown as RequirementEntityRow[]).map((r) => [r.id, toRequirementDto(r)]),
    );
    const view = (rows: typeof outgoingRows, pick: (r: (typeof outgoingRows)[number]) => string) =>
      rows
        .map((r) => {
          const requirement = byId.get(pick(r));
          return requirement ? { dependency: toDependencyDto(r), requirement } : null;
        })
        .filter((v) => v !== null);
    void self;
    return {
      outgoing: view(outgoingRows, (r) => r.targetId),
      incoming: view(incomingRows, (r) => r.sourceId),
    };
  }

  async removeDependency(userId: string, dependencyId: string): Promise<RequirementDependency> {
    const row = await prisma.relationship.findUnique({ where: { id: dependencyId } });
    if (!row) throw new NotFoundException("Dependency not found");
    const source = await this.requirements.getRequirement(userId, row.sourceId);
    const { role } = await this.authz.assertProjectAccess(userId, source.projectId);
    this.authz.assertRole(role, "member", "manage requirement dependencies");
    const deleted = await prisma.relationship.delete({ where: { id: dependencyId } });
    await writeAudit(
      userId,
      REQUIREMENT_EVENT.dependencyChanged,
      row.sourceId,
      source.workspaceId,
      {
        dependencyId,
        direction: "remove",
      },
    );
    return toDependencyDto(deleted);
  }
}
