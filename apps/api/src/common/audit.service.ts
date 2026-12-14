import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import { parseJsonSafe, type AuditEventDto } from "@onesource/shared";
import { AuthorizationService } from "./authorization.service.js";

/**
 * Stage 2 final check: audit history read.
 * Rows are written by services during writes. This service only reads.
 * Access rule: caller must be a workspace member. Outsider gets 404.
 * Old rows have no workspace link. They are linked by their entity:
 * workspace, project, product entity, artifact, approval, run, relationship.
 */
@Injectable()
export class AuditService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async listForWorkspace(
    userId: string,
    workspaceId: string,
    opts: { entityId?: string; limit?: number } = {},
  ): Promise<AuditEventDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);

    const [projectIds, entityIds, artifactIds, approvalIds, runIds, relIds] = await Promise.all([
      prisma.project.findMany({ where: { workspaceId }, select: { id: true } }),
      prisma.productEntity.findMany({ where: { workspaceId }, select: { id: true } }),
      prisma.artifact.findMany({
        where: { project: { workspaceId } },
        select: { id: true },
      }),
      prisma.approvalRequest.findMany({
        where: { project: { workspaceId } },
        select: { id: true },
      }),
      prisma.agentRun.findMany({ where: { workspaceId }, select: { id: true } }),
      prisma.relationship.findMany({
        where: { source: { workspaceId } },
        select: { id: true },
      }),
    ]);

    const ids = new Set<string>([
      workspaceId,
      ...projectIds.map((r) => r.id),
      ...entityIds.map((r) => r.id),
      ...artifactIds.map((r) => r.id),
      ...approvalIds.map((r) => r.id),
      ...runIds.map((r) => r.id),
      ...relIds.map((r) => r.id),
    ]);

    const rows = await prisma.auditEvent.findMany({
      where: {
        AND: [
          opts.entityId ? { entityId: opts.entityId } : {},
          {
            OR: [{ workspaceId }, { entityId: { in: [...ids] } }],
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      actorId: r.actorId,
      metadata: parseJsonSafe<Record<string, unknown>>(r.metadata ?? "null", {}),
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
