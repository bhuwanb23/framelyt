import { NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import { AuthorizationService } from "../../common/authorization.service.js";

/**
 * 3.5.21: shared helpers for the per-engine services (extracted from the
 * 2,182-line research-engines.service.ts). Session loading keeps the exact
 * authz pattern: 404 unknown session, outsider 404, viewer 403 on writes.
 */

export type SessionRow = {
  id: string;
  workspaceId: string;
  projectId: string;
  question: string;
  capability: string;
};

export type AnalysisRow = {
  id: string;
  sessionId: string;
  kind: string;
  runId: string | null;
  reportJson: string;
  createdBy: string;
  createdAt: Date;
};

export async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity,
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

export function appendNote(note: string | null, extra: string): string {
  const clean = extra.trim();
  if (!note) return clean.slice(0, 500);
  return `${note} ${clean}`.slice(0, 500);
}

export function validId(id: string | null, set: ReadonlySet<string>): boolean {
  return id !== null && set.has(id);
}

export async function loadEngineSession(
  authz: AuthorizationService,
  userId: string,
  sessionId: string,
  write: boolean,
) {
  const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new NotFoundException("Research session not found");
  const { project, role } = await authz.assertProjectAccess(userId, session.projectId);
  if (project.workspaceId !== session.workspaceId) {
    throw new NotFoundException("Research session not found");
  }
  if (write) authz.assertRole(role, "member", "generate engine analyses");
  return { session: session as SessionRow, project };
}

export type ClaimContext = { id: string; text: string; quote: string | null; sourceId: string };
export type SourceContext = { id: string; retrievedAt: Date };
