import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  detectDrift,
  type DriftFinding,
  type DriftFindingDraft,
  type DriftFindingStatus,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Stage 3.11.19 drift queue. Scans assemble the recorded project
 * graph and run the pure shared detectors; findings are persisted
 * once per signature (rescans never duplicate or resurrect resolved
 * rows) and resolved through explicit acknowledge/resolve actions.
 * Detection never rewrites any artifact.
 */

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function parseJsonArray(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function signatureOf(draft: DriftFindingDraft): string {
  const entities = [...draft.entityIds].sort().join(",");
  const decisions = [...draft.decisionIds].sort().join(",");
  return `${draft.kind}|${entities}|${decisions}`;
}

interface FindingRow {
  id: string;
  projectId: string;
  kind: string;
  status: string;
  summary: string;
  entityIdsJson: string;
  decisionIdsJson: string;
  detailJson: string;
  detectedAt: Date;
  resolvedAt: Date | null;
  resolvedBy: string | null;
}

function toDto(row: FindingRow): DriftFinding {
  return {
    id: row.id,
    projectId: row.projectId,
    kind: row.kind as DriftFinding["kind"],
    status: row.status as DriftFindingStatus,
    summary: row.summary,
    entityIds: parseJsonArray(row.entityIdsJson),
    decisionIds: parseJsonArray(row.decisionIdsJson),
    detail: parseJsonObject(row.detailJson),
    detectedAt: row.detectedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    resolvedBy: row.resolvedBy,
  };
}

@Injectable()
export class DecisionsDriftService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadFinding(userId: string, findingId: string, write: boolean) {
    const row = await prisma.driftFinding.findUnique({ where: { id: findingId } });
    if (!row) throw new NotFoundException("Drift finding not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "triage drift findings");
    return row;
  }

  async scan(
    userId: string,
    projectId: string,
  ): Promise<{ created: number; findings: DriftFinding[] }> {
    await this.authz.assertProjectAccess(userId, projectId);
    const entities = await prisma.productEntity.findMany({
      where: { projectId },
      select: { id: true, type: true, title: true, status: true, payloadJson: true },
      take: 5000,
    });
    const decisions = entities
      .filter((e) => e.type === "DECISION")
      .map((e) => {
        const p = parseJsonObject(e.payloadJson);
        const status =
          typeof p.lifecycleStatus === "string"
            ? p.lifecycleStatus
            : typeof p.decisionStatus === "string"
              ? p.decisionStatus
              : "DRAFT";
        return { id: e.id, title: e.title, lifecycleStatus: status };
      });
    const requirements = entities
      .filter((e) => e.type === "REQUIREMENT")
      .map((e) => {
        const p = parseJsonObject(e.payloadJson);
        return {
          id: e.id,
          title: e.title,
          scope: typeof p.scope === "string" ? p.scope : "IN_SCOPE",
        };
      });
    const roadmapItems = entities
      .filter((e) => e.type === "ROADMAP_ITEM")
      .map((e) => {
        const p = parseJsonObject(e.payloadJson);
        return {
          id: e.id,
          title: e.title,
          planningStatus: typeof p.planningStatus === "string" ? p.planningStatus : undefined,
        };
      });
    const tasks = entities
      .filter((e) => e.type === "TASK")
      .map((e) => ({ id: e.id, title: e.title, status: e.status }));

    const projectEntityIds = new Set(entities.map((e) => e.id));
    const rels = await prisma.relationship.findMany({
      where: { source: { projectId } },
      select: { sourceId: true, targetId: true, type: true },
      take: 20000,
    });
    const edges = rels
      .filter((r) => projectEntityIds.has(r.targetId))
      .map((r) => ({ sourceId: r.sourceId, targetId: r.targetId, type: r.type }));

    const drafts = detectDrift({ decisions, requirements, roadmapItems, tasks, edges });
    let created = 0;
    for (const draft of drafts) {
      const signature = signatureOf(draft);
      const existing = await prisma.driftFinding.findUnique({
        where: { projectId_signature: { projectId, signature } },
        select: { id: true },
      });
      if (!existing) {
        await prisma.driftFinding.create({
          data: {
            projectId,
            kind: draft.kind,
            signature,
            summary: draft.summary,
            entityIdsJson: JSON.stringify(draft.entityIds),
            decisionIdsJson: JSON.stringify(draft.decisionIds),
            detailJson: JSON.stringify(draft.detail),
          },
        });
        created++;
      }
    }
    const findings = await this.list(userId, projectId);
    return { created, findings };
  }

  async list(userId: string, projectId: string, status?: string): Promise<DriftFinding[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.driftFinding.findMany({
      where: { projectId, ...(status ? { status } : {}) },
      orderBy: { detectedAt: "desc" },
      take: 500,
    });
    return rows.map(toDto);
  }

  async get(userId: string, findingId: string): Promise<DriftFinding> {
    return toDto(await this.loadFinding(userId, findingId, false));
  }

  async acknowledge(userId: string, findingId: string): Promise<DriftFinding> {
    const row = await this.loadFinding(userId, findingId, true);
    if (row.status === "RESOLVED") return toDto(row);
    const updated = await prisma.driftFinding.update({
      where: { id: findingId },
      data: { status: "ACKNOWLEDGED" },
    });
    return toDto(updated);
  }

  async resolve(userId: string, findingId: string): Promise<DriftFinding> {
    await this.loadFinding(userId, findingId, true);
    const updated = await prisma.driftFinding.update({
      where: { id: findingId },
      data: { status: "RESOLVED", resolvedAt: new Date(), resolvedBy: userId },
    });
    return toDto(updated);
  }
}
