import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import { z } from "zod";
import type { SharedAgentRunDetail, SharedAgentRunDto } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ReviewsService } from "./reviews.service.js";

// Stage 3.15.18: shared AI agent workflows over the canonical AgentRun
// model. Attribution is dual: `provider`/`modelName` identify the
// executing agent, `createdBy` (authorizingUserId) is the human who
// authorized the run. Humans can take over (cancelRequested + takeover
// stamp + timeline event); agents may *prepare* review requests via
// ReviewsService.createReview with preparedByAgentRunId — approval
// always requires an assigned human reviewer session (3.15.13–14).

const prepareApprovalSchema = z.object({
  targetType: z.enum([
    "DOCUMENT",
    "CANVAS_ELEMENT",
    "REQUIREMENT",
    "DECISION",
    "ROADMAP_ITEM",
    "TASK",
    "RESEARCH_FINDING",
    "PRESENTATION",
    "ANALYTICS_REPORT",
    "ARTIFACT",
    "PROJECT",
  ]),
  targetId: z.string().min(1),
  title: z.string().min(1).max(200),
  reviewerIds: z.array(z.string().min(1)).min(1).max(25),
  summary: z.string().max(5000).optional(),
});

type RunRow = {
  id: string;
  projectId: string;
  workspaceId: string;
  mode: string;
  state: string;
  prompt: string;
  provider: string | null;
  model: string;
  createdBy: string;
  takenOverById: string | null;
  takenOverAt: Date | null;
  toolCallCount: number;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
};

async function writeAgentAudit(
  actorId: string,
  action: string,
  runId: string,
  workspaceId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "agent_run",
      entityId: runId,
      workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class AgentWorkflowsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}

  private async toDto(row: RunRow, names: Map<string, string>): Promise<SharedAgentRunDto> {
    return {
      id: row.id,
      projectId: row.projectId,
      workspaceId: row.workspaceId,
      mode: row.mode,
      state: row.state,
      prompt: row.prompt,
      provider: row.provider,
      modelName: row.model,
      authorizingUserId: row.createdBy,
      authorizingUserName: names.get(row.createdBy) ?? null,
      takenOverById: row.takenOverById,
      takenOverAt: row.takenOverAt ? row.takenOverAt.toISOString() : null,
      toolCallCount: row.toolCallCount,
      error: row.error,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async loadRun(workspaceId: string, runId: string): Promise<RunRow> {
    const row = await prisma.agentRun.findUnique({ where: { id: runId } });
    if (!row || row.workspaceId !== workspaceId) {
      throw new NotFoundException("Agent run not found");
    }
    return row;
  }

  private async namesFor(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const users = await prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, name: true },
    });
    return new Map(users.map((u) => [u.id, u.name]));
  }

  async listRuns(userId: string, workspaceId: string, limit = 50): Promise<SharedAgentRunDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const rows = await prisma.agentRun.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 100),
    });
    const names = await this.namesFor(rows.map((r) => r.createdBy));
    return Promise.all(rows.map((r) => this.toDto(r, names)));
  }

  async getRun(userId: string, workspaceId: string, runId: string): Promise<SharedAgentRunDetail> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await this.loadRun(workspaceId, runId);
    const names = await this.namesFor([row.createdBy]);
    const events = await prisma.agentEvent.findMany({
      where: { runId: row.id },
      orderBy: { seq: "asc" },
      take: 500,
    });
    const dto = await this.toDto(row, names);
    return {
      ...dto,
      events: events.map((e) => ({
        seq: e.seq,
        type: e.type,
        tool: e.tool,
        status: e.status,
        message: e.message,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  async takeover(userId: string, workspaceId: string, runId: string): Promise<SharedAgentRunDto> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const effective = await this.authz.effectiveCollaborationRole(userId, workspaceId);
    if (effective === "viewer" || effective === "guest") {
      throw new ForbiddenException("Your role cannot take over agent runs");
    }
    const row = await this.loadRun(workspaceId, runId);
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(row.state)) {
      throw new BadRequestException(`Cannot take over a run in state ${row.state}`);
    }
    const updated = await prisma.agentRun.update({
      where: { id: row.id },
      data: { takenOverById: userId, takenOverAt: new Date(), cancelRequested: true },
    });
    const last = await prisma.agentEvent.findFirst({
      where: { runId: row.id },
      orderBy: { seq: "desc" },
      select: { seq: true },
    });
    await prisma.agentEvent.create({
      data: {
        runId: row.id,
        seq: (last?.seq ?? 0) + 1,
        type: "TAKEOVER",
        status: "ok",
        message: `Human takeover by ${userId}`,
      },
    });
    await writeAgentAudit(userId, "agent.taken_over", row.id, workspaceId, {
      projectId: row.projectId,
      authorizingUserId: row.createdBy,
    });
    const names = await this.namesFor([updated.createdBy]);
    return this.toDto(updated, names);
  }

  async cancel(userId: string, workspaceId: string, runId: string): Promise<SharedAgentRunDto> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await this.loadRun(workspaceId, runId);
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(row.state)) {
      throw new BadRequestException(`Run is already ${row.state.toLowerCase()}`);
    }
    const updated = await prisma.agentRun.update({
      where: { id: row.id },
      data: { cancelRequested: true },
    });
    await writeAgentAudit(userId, "agent.cancel_requested", row.id, workspaceId, {
      projectId: row.projectId,
    });
    const names = await this.namesFor([updated.createdBy]);
    return this.toDto(updated, names);
  }

  /**
   * Agent prepares a review request for human decision. The session
   * user must be a workspace member; the run's authorizing human is
   * recorded on the review (preparedByAgentRunId) and can never be the
   * approving identity unless also an assigned reviewer — and even
   * then 3.15.14 self-approval rules apply.
   */
  async prepareApproval(
    userId: string,
    workspaceId: string,
    runId: string,
    rawInput: unknown,
  ): Promise<{ reviewId: string }> {
    const input = prepareApprovalSchema.parse(rawInput);
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const row = await this.loadRun(workspaceId, runId);
    const review = await this.reviews.createReview(userId, workspaceId, {
      targetType: input.targetType as never,
      targetId: input.targetId,
      title: input.title,
      summary: input.summary,
      reviewerIds: input.reviewerIds,
      preparedByAgentRunId: row.id,
    });
    await writeAgentAudit(userId, "agent.review_prepared", row.id, workspaceId, {
      reviewId: review.id,
      authorizingUserId: row.createdBy,
    });
    return { reviewId: review.id };
  }
}
