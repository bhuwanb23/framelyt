import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  createResearchBranchRequestSchema,
  type ResearchBranchSummary,
  type ResearchSessionDto,
} from "@onesource/shared";
import { AuthorizationService } from "../../common/authorization.service.js";

/**
 * 3.5.20 lean research branches.
 *
 * A branch is a duplicate-backed clone: same project, question, capability,
 * scopes and limits, plus a copy of the latest plan (as a fresh DRAFT plan
 * version). Runs, sources, claims and findings are NOT copied — the branch
 * investigates independently. There is no merge in this stage (the 3.4.18
 * document-branch precedent); cross-branch comparison uses the existing
 * investigation comparison endpoints.
 */
@Injectable()
export class ResearchBranchCloneService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadSession(userId: string, sessionId: string, write: boolean) {
    const session = await prisma.researchSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException("Research session not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, session.projectId);
    if (project.workspaceId !== session.workspaceId) {
      throw new NotFoundException("Research session not found");
    }
    if (write) this.authz.assertRole(role, "member", "branch research sessions");
    return session;
  }

  async createBranch(
    userId: string,
    sessionId: string,
    input: unknown,
  ): Promise<ResearchSessionDto> {
    const parsed = createResearchBranchRequestSchema.safeParse(input ?? {});
    if (!parsed.success) {
      throw new BadRequestException(
        `Invalid branch request: ${parsed.error.issues[0]?.message ?? "validation failed"}`,
      );
    }
    const source = await this.loadSession(userId, sessionId, true);
    const title = parsed.data.title ?? `${source.title} (branch)`;

    const branch = await prisma.$transaction(async (tx) => {
      const created = await tx.researchSession.create({
        data: {
          workspaceId: source.workspaceId,
          projectId: source.projectId,
          parentSessionId: source.id,
          title,
          question: source.question,
          capability: source.capability,
          depth: source.depth,
          scope: source.scope,
          geographicScope: source.geographicScope,
          industryScope: source.industryScope,
          timeScope: source.timeScope,
          status: "DRAFT",
          limitsJson: source.limitsJson,
          createdBy: userId,
        },
      });
      const latestPlan = await tx.researchPlan.findFirst({
        where: { sessionId: source.id },
        orderBy: { version: "desc" },
      });
      if (latestPlan) {
        await tx.researchPlan.create({
          data: {
            sessionId: created.id,
            version: 1,
            summary: latestPlan.summary,
            planJson: latestPlan.planJson,
            createdBy: userId,
          },
        });
      }
      await tx.auditEvent.create({
        data: {
          action: "research.branch.created",
          entity: "research_session",
          entityId: created.id,
          workspaceId: source.workspaceId,
          actorId: userId,
          metadata: JSON.stringify({ parentSessionId: source.id, planCopied: latestPlan !== null }),
        },
      });
      return created;
    });

    return {
      id: branch.id,
      workspaceId: branch.workspaceId,
      projectId: branch.projectId,
      parentSessionId: branch.parentSessionId,
      title: branch.title,
      question: branch.question,
      capability: branch.capability as ResearchSessionDto["capability"],
      depth: branch.depth as ResearchSessionDto["depth"],
      scope: branch.scope,
      geographicScope: branch.geographicScope,
      industryScope: branch.industryScope,
      timeScope: branch.timeScope,
      status: branch.status as ResearchSessionDto["status"],
      limits: JSON.parse(branch.limitsJson) as ResearchSessionDto["limits"],
      createdBy: branch.createdBy,
      createdAt: branch.createdAt.toISOString(),
      updatedAt: branch.updatedAt.toISOString(),
    };
  }

  async listBranches(userId: string, sessionId: string): Promise<ResearchBranchSummary[]> {
    await this.loadSession(userId, sessionId, false);
    const rows = await prisma.researchSession.findMany({
      where: { parentSessionId: sessionId },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => ({
      id: row.id,
      parentSessionId: row.parentSessionId,
      title: row.title,
      capability: row.capability as ResearchBranchSummary["capability"],
      status: row.status as ResearchBranchSummary["status"],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }
}
