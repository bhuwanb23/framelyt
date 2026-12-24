import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  ChangeSimulationDto,
  SimulateChangeInput,
  SimulateRoadmapScenarioOutput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RoadmapsScenariosService } from "../roadmaps/roadmaps-scenarios.service.js";

/**
 * Stage 3.11.15 change simulation: replays hypothetical adjustments
 * for a change request over an in-memory roadmap clone via the
 * 3.9.13 scenarios service (pure read + CPM recompute). Canonical
 * state is fingerprinted before/after; any drift flips
 * `canonicalUnchanged` to false on the persisted row.
 */

type SimulationRow = {
  id: string;
  changeRequestId: string;
  projectId: string;
  roadmapId: string;
  kind: string;
  label: string | null;
  assumptionsJson: string;
  outputJson: string;
  canonicalUnchanged: boolean;
  createdBy: string | null;
  createdAt: Date;
};

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

@Injectable()
export class DecisionsSimulationService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RoadmapsScenariosService) private readonly scenarios: RoadmapsScenariosService,
  ) {}

  private mapSimulation(row: SimulationRow): ChangeSimulationDto {
    return {
      id: row.id,
      changeRequestId: row.changeRequestId,
      projectId: row.projectId,
      roadmapId: row.roadmapId,
      kind: row.kind as ChangeSimulationDto["kind"],
      label: row.label,
      assumptions: parseJsonObject(
        row.assumptionsJson,
      ) as unknown as ChangeSimulationDto["assumptions"],
      output: parseJsonObject(row.outputJson) as unknown as SimulateRoadmapScenarioOutput,
      canonicalUnchanged: row.canonicalUnchanged,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async loadChangeRow(crId: string, userId: string, write: boolean) {
    const row = await prisma.changeRequest.findUnique({ where: { id: crId } });
    if (!row) throw new NotFoundException("Change request not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "simulate changes");
    return row;
  }

  /** Fingerprint of canonical state simulation must not disturb. */
  private async canonicalFingerprint(projectId: string, crId: string): Promise<string> {
    const [cr, items] = await Promise.all([
      prisma.changeRequest.findUnique({ where: { id: crId }, select: { version: true } }),
      prisma.productEntity.findMany({
        where: { projectId, type: "ROADMAP_ITEM" },
        select: { version: true, updatedAt: true },
        take: 5000,
      }),
    ]);
    const versionSum = items.reduce((acc, i) => acc + i.version, 0);
    const maxUpdated = items.reduce((acc, i) => Math.max(acc, i.updatedAt.getTime()), 0);
    return `${cr?.version ?? -1}|${items.length}|${versionSum}|${maxUpdated}`;
  }

  async simulate(
    userId: string,
    crId: string,
    input: SimulateChangeInput,
  ): Promise<ChangeSimulationDto> {
    const cr = await this.loadChangeRow(crId, userId, true);
    const roadmap = await prisma.productEntity.findUnique({
      where: { id: input.roadmapId },
      select: { id: true, projectId: true, type: true },
    });
    if (!roadmap || roadmap.type !== "ROADMAP") {
      throw new NotFoundException("Roadmap not found");
    }
    if (roadmap.projectId !== cr.projectId) {
      throw new BadRequestException(
        "Roadmap belongs to a different project than the change request",
      );
    }

    const before = await this.canonicalFingerprint(cr.projectId, crId);
    const output = await this.scenarios.simulate(userId, input.roadmapId, {
      assumptions: input.assumptions,
      ...(input.startDate ? { startDate: input.startDate } : {}),
      ...(input.hoursPerDay ? { hoursPerDay: input.hoursPerDay } : {}),
    });
    const after = await this.canonicalFingerprint(cr.projectId, crId);

    const row = await prisma.changeSimulation.create({
      data: {
        changeRequestId: crId,
        projectId: cr.projectId,
        roadmapId: input.roadmapId,
        kind: input.kind,
        label: input.label ?? null,
        assumptionsJson: JSON.stringify(input.assumptions),
        outputJson: JSON.stringify(output),
        canonicalUnchanged: before === after,
        createdBy: userId,
      },
    });
    return this.mapSimulation(row as unknown as SimulationRow);
  }

  async list(userId: string, crId: string): Promise<ChangeSimulationDto[]> {
    await this.loadChangeRow(crId, userId, false);
    const rows = await prisma.changeSimulation.findMany({
      where: { changeRequestId: crId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((r) => this.mapSimulation(r as unknown as SimulationRow));
  }

  async get(userId: string, simulationId: string): Promise<ChangeSimulationDto> {
    const row = await prisma.changeSimulation.findUnique({ where: { id: simulationId } });
    if (!row) throw new NotFoundException("Change simulation not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    return this.mapSimulation(row as unknown as SimulationRow);
  }
}
