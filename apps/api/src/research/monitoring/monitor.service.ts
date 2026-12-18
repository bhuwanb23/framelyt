import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  researchMonitorBudgetSchema,
  type CheckResearchMonitorResponse,
  type CreateResearchMonitorRequestInput,
  type ResearchMonitorBudget,
  type ResearchMonitorDto,
  type UpdateResearchMonitorRequestInput,
} from "@onesource/shared";
import { AuthorizationService } from "../../common/authorization.service.js";
import { ResearchAcquisitionService } from "../research-acquisition.service.js";
import { budgetExceeded, shouldAutoDisable, truncateError } from "./monitor-policy.js";

/**
 * 3.5.19 continuous monitoring service.
 *
 * Monitors are explicit and bounded: enabling is a human act, every check is
 * capped by the monitor budget, and a detected change produces only a
 * reviewable UNVERIFIED finding linked to the freshly acquired source — never
 * an edit to approved findings, Brain entities, or decisions.
 */

type MonitorRow = {
  id: string;
  sessionId: string;
  projectId: string;
  topic: string;
  capability: string | null;
  sourceIdsJson: string;
  frequencyMinutes: number;
  budgetJson: string;
  enabled: boolean;
  lastCheckedAt: Date | null;
  lastStatus: string;
  lastError: string | null;
  consecutiveFailures: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

type SessionRow = { id: string; workspaceId: string; projectId: string; capability: string };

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
      entity: "research_monitor",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function toBudget(json: string): ResearchMonitorBudget {
  return researchMonitorBudgetSchema.parse(parseJsonSafe<Record<string, unknown>>(json, {}));
}

function toDto(row: MonitorRow): ResearchMonitorDto {
  return {
    id: row.id,
    sessionId: row.sessionId,
    projectId: row.projectId,
    topic: row.topic,
    capability: (row.capability as ResearchMonitorDto["capability"]) ?? null,
    sourceIds: parseJsonSafe<string[]>(row.sourceIdsJson, []),
    frequencyMinutes: row.frequencyMinutes,
    budget: toBudget(row.budgetJson),
    enabled: row.enabled,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    lastStatus: row.lastStatus as ResearchMonitorDto["lastStatus"],
    lastError: row.lastError,
    consecutiveFailures: row.consecutiveFailures,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class ResearchMonitorService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ResearchAcquisitionService) private readonly acquisition: ResearchAcquisitionService,
  ) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "manage research monitors");
    return { session: session as SessionRow, project };
  }

  private async loadMonitor(sessionId: string, monitorId: string): Promise<MonitorRow> {
    const row = await prisma.researchMonitor.findUnique({ where: { id: monitorId } });
    if (!row || row.sessionId !== sessionId) {
      throw new NotFoundException("Research monitor not found in this session.");
    }
    return row as MonitorRow;
  }

  private async validateSourceIds(sessionId: string, sourceIds: string[]): Promise<void> {
    if (sourceIds.length === 0) return;
    const found = await prisma.researchSource.findMany({
      where: { id: { in: sourceIds }, sessionId },
      select: { id: true },
    });
    if (found.length !== new Set(sourceIds).size) {
      throw new BadRequestException("Every monitored source must belong to this session.");
    }
  }

  async createMonitor(
    userId: string,
    sessionId: string,
    input: CreateResearchMonitorRequestInput,
  ): Promise<ResearchMonitorDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    await this.validateSourceIds(session.id, input.sourceIds);
    const budget = toBudget(JSON.stringify(input.budget ?? {}));
    const row = await prisma.researchMonitor.create({
      data: {
        sessionId: session.id,
        projectId: session.projectId,
        topic: input.topic,
        capability: input.capability ?? null,
        sourceIdsJson: JSON.stringify([...new Set(input.sourceIds)]),
        frequencyMinutes: input.frequencyMinutes,
        budgetJson: JSON.stringify(budget),
        enabled: input.enabled,
        createdBy: userId,
      },
    });
    await writeAudit(userId, "research.monitor.created", row.id, project.workspaceId, {
      sessionId: session.id,
      frequencyMinutes: input.frequencyMinutes,
      sourceCount: input.sourceIds.length,
    });
    return toDto(row as MonitorRow);
  }

  async listMonitors(userId: string, sessionId: string): Promise<ResearchMonitorDto[]> {
    const { session } = await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchMonitor.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((r) => toDto(r as MonitorRow));
  }

  async updateMonitor(
    userId: string,
    sessionId: string,
    monitorId: string,
    input: UpdateResearchMonitorRequestInput,
  ): Promise<ResearchMonitorDto> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const monitor = await this.loadMonitor(session.id, monitorId);
    if (input.sourceIds) await this.validateSourceIds(session.id, input.sourceIds);
    const row = await prisma.researchMonitor.update({
      where: { id: monitor.id },
      data: {
        ...(input.topic !== undefined ? { topic: input.topic } : {}),
        ...(input.sourceIds !== undefined
          ? { sourceIdsJson: JSON.stringify([...new Set(input.sourceIds)]) }
          : {}),
        ...(input.frequencyMinutes !== undefined
          ? { frequencyMinutes: input.frequencyMinutes }
          : {}),
        ...(input.budget !== undefined
          ? { budgetJson: JSON.stringify(toBudget(JSON.stringify(input.budget))) }
          : {}),
        ...(input.enabled !== undefined
          ? {
              enabled: input.enabled,
              ...(input.enabled && monitor.consecutiveFailures >= 3
                ? { consecutiveFailures: 0, lastError: null }
                : {}),
            }
          : {}),
      },
    });
    await writeAudit(userId, "research.monitor.updated", row.id, project.workspaceId, {
      sessionId: session.id,
      enabled: row.enabled,
    });
    return toDto(row as MonitorRow);
  }

  async deleteMonitor(userId: string, sessionId: string, monitorId: string): Promise<void> {
    const { session, project } = await this.loadSession(userId, sessionId, true);
    const monitor = await this.loadMonitor(session.id, monitorId);
    await prisma.researchMonitor.delete({ where: { id: monitor.id } });
    await writeAudit(userId, "research.monitor.deleted", monitor.id, project.workspaceId, {
      sessionId: session.id,
    });
  }

  /**
   * Core check, shared by the HTTP route and the scheduler. Runs as the
   * monitor creator (the scheduler has no request user); authorization was
   * enforced when the monitor was created and by the acquisition pipeline.
   */
  async runCheck(monitorId: string): Promise<CheckResearchMonitorResponse> {
    const monitor = (await prisma.researchMonitor.findUnique({
      where: { id: monitorId },
    })) as MonitorRow | null;
    if (!monitor) throw new NotFoundException("Research monitor not found");
    const session = (await prisma.researchSession.findUnique({
      where: { id: monitor.sessionId },
    })) as SessionRow | null;
    if (!session) throw new NotFoundException("Research session not found");
    const budget = toBudget(monitor.budgetJson);
    const watchedIds = parseJsonSafe<string[]>(monitor.sourceIdsJson, []);
    const now = new Date();

    const persist = async (data: Partial<MonitorRow>): Promise<ResearchMonitorDto> => {
      const row = await prisma.researchMonitor.update({
        where: { id: monitor.id },
        data: { ...data, lastCheckedAt: now },
      });
      return toDto(row as MonitorRow);
    };

    if (!monitor.enabled) {
      const dto = await persist({
        lastStatus: "SKIPPED_BUDGET",
        lastError: "Monitor is disabled.",
      });
      return {
        monitor: dto,
        status: "SKIPPED_BUDGET",
        reason: "Monitor is disabled.",
        updateFindingId: null,
        checkedSources: 0,
      };
    }

    const sources =
      watchedIds.length > 0
        ? await prisma.researchSource.findMany({
            where: { id: { in: watchedIds }, sessionId: session.id },
            orderBy: { createdAt: "asc" },
          })
        : await prisma.researchSource.findMany({
            where: { sessionId: session.id },
            orderBy: { createdAt: "asc" },
            take: budget.maxSources,
          });

    if (budgetExceeded(sources.length, budget)) {
      const dto = await persist({
        lastStatus: "SKIPPED_BUDGET",
        lastError: `Watched sources (${sources.length}) exceed monitor budget (${budget.maxSources}).`,
      });
      return {
        monitor: dto,
        status: "SKIPPED_BUDGET",
        reason:
          "Watched source count exceeds the monitor budget; narrowed the watch list or raise the budget.",
        updateFindingId: null,
        checkedSources: 0,
      };
    }

    const actorId = monitor.createdBy;
    let checked = 0;
    const changed: {
      title: string;
      url: string;
      oldHash: string;
      newHash: string;
      newSourceId: string;
    }[] = [];
    try {
      for (const source of sources) {
        const url = source.canonicalUrl ?? source.url ?? source.originalUrl;
        if (!url) continue;
        const result = await this.acquisition.acquireUrl(actorId, session.id, {
          url,
          trust: (source.trust as "PRIMARY" | "SECONDARY" | "UNVERIFIED") ?? "UNVERIFIED",
        });
        checked++;
        if (!result.deduplicated && result.source.contentHash !== source.contentHash) {
          changed.push({
            title: source.title,
            url,
            oldHash: source.contentHash,
            newHash: result.source.contentHash,
            newSourceId: result.source.id,
          });
        }
      }
    } catch (err) {
      const failures = monitor.consecutiveFailures + 1;
      const dto = await persist({
        lastStatus: "ERROR",
        lastError: truncateError(err instanceof Error ? err.message : "Monitor check failed."),
        consecutiveFailures: failures,
        ...(shouldAutoDisable(failures) ? { enabled: false } : {}),
      });
      return {
        monitor: dto,
        status: "ERROR",
        reason: "Monitor check failed; see lastError. Auto-disabled after 3 consecutive failures.",
        updateFindingId: null,
        checkedSources: checked,
      };
    }

    if (changed.length === 0) {
      const dto = await persist({
        lastStatus: "UNCHANGED",
        lastError: null,
        consecutiveFailures: 0,
      });
      return {
        monitor: dto,
        status: "UNCHANGED",
        reason: null,
        updateFindingId: null,
        checkedSources: checked,
      };
    }

    const first = changed[0]!;
    const finding = await prisma.researchFinding.create({
      data: {
        sessionId: session.id,
        capability: monitor.capability ?? session.capability,
        statement: `Monitored source changed: ${first.title} (${first.url})`,
        status: "UNVERIFIED",
        notes: truncateError(
          `Detected by monitor "${monitor.topic}". ${changed.length} source(s) changed. ` +
            changed
              .map((c) => `${c.url}: ${c.oldHash.slice(0, 12)}… -> ${c.newHash.slice(0, 12)}…`)
              .join("; ") +
            " Review the new evidence before updating any product knowledge.",
        ),
        createdBy: actorId,
        evidence: {
          create: changed.map((c) => ({ sourceId: c.newSourceId, claimId: null, excerpt: null })),
        },
      },
    });
    const dto = await persist({ lastStatus: "CHANGED", lastError: null, consecutiveFailures: 0 });
    await writeAudit(actorId, "research.monitor.change_detected", monitor.id, session.workspaceId, {
      sessionId: session.id,
      findingId: finding.id,
      changedCount: changed.length,
    });
    return {
      monitor: dto,
      status: "CHANGED",
      reason: null,
      updateFindingId: finding.id,
      checkedSources: checked,
    };
  }

  async checkNow(
    userId: string,
    sessionId: string,
    monitorId: string,
  ): Promise<CheckResearchMonitorResponse> {
    const { session } = await this.loadSession(userId, sessionId, true);
    await this.loadMonitor(session.id, monitorId);
    return this.runCheck(monitorId);
  }
}
