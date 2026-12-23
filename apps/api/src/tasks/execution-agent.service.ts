import { BadRequestException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  agentInvokeRequestSchema,
  canAgentToolRun,
  EXECUTION_AGENT_SUMMARY_MARKER,
  selectSprintCandidates,
  TASK_PRIORITY_VALUES,
  type AgentInvokeRequest,
  type AgentInvokeResult,
  type ExecutionAgentCallDto,
  type SprintProposal,
  type TaskPriority,
  type TaskStatus,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { AiGatewayService } from "../ai/ai.service.js";
import { TasksService } from "./tasks.service.js";

/**
 * Stage 3.10.15: AI execution agent operations.
 * Tools run under explicit modes — ASK (read-only), PLAN (proposals only,
 * nothing persisted beyond the invocation log), AGENT (drafts allowed;
 * updates apply only with explicit approval and never to protected fields).
 * Every invocation, including rejected ones, is recorded and audited.
 */

async function writeAgentAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "execution_agent",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function strInput(input: Record<string, unknown>, key: string): string | undefined {
  const v = input[key];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

type DispatchResult = {
  applied: boolean;
  summary: string;
  data: unknown;
  proposal: SprintProposal | null;
};

@Injectable()
export class ExecutionAgentService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  private async record(
    userId: string,
    projectId: string,
    workspaceId: string,
    input: AgentInvokeRequest,
    status: string,
    output: Record<string, unknown>,
    proposal: SprintProposal | null,
  ) {
    return prisma.executionAgentCall.create({
      data: {
        projectId,
        workspaceId,
        actorId: userId,
        mode: input.mode,
        tool: input.tool,
        inputJson: JSON.stringify(input.input),
        outputJson: JSON.stringify(output),
        proposalJson: proposal ? JSON.stringify(proposal) : null,
        status,
      },
    });
  }

  async invoke(
    userId: string,
    projectId: string,
    rawInput: AgentInvokeRequest,
  ): Promise<AgentInvokeResult> {
    const input = agentInvokeRequestSchema.parse(rawInput);
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    if (input.mode !== "ASK") {
      this.authz.assertRole(role, "member", "run the execution agent");
    }
    if (!canAgentToolRun(input.mode, input.tool)) {
      await this.record(
        userId,
        projectId,
        project.workspaceId,
        input,
        "REJECTED",
        {
          error: `Tool ${input.tool} is not available in ${input.mode} mode`,
        },
        null,
      );
      await writeAgentAudit(userId, "agent.tool_rejected", projectId, project.workspaceId, {
        tool: input.tool,
        mode: input.mode,
      });
      throw new ForbiddenException(`Tool ${input.tool} is not available in ${input.mode} mode`);
    }
    try {
      const partial = await this.dispatch(userId, projectId, input);
      const call = await this.record(
        userId,
        projectId,
        project.workspaceId,
        input,
        "COMPLETED",
        { applied: partial.applied, summary: partial.summary, data: partial.data },
        partial.proposal,
      );
      await writeAgentAudit(userId, "agent.tool_called", call.id, project.workspaceId, {
        tool: input.tool,
        mode: input.mode,
        applied: partial.applied,
      });
      // 3.10.20: receipt notification to the actor for applied writes only.
      if (partial.applied) {
        await this.tasks.notifyUsers(
          project.workspaceId,
          projectId,
          [userId],
          "agent.completed",
          `Agent applied: ${input.tool}`,
          partial.summary,
          "execution_agent",
          call.id,
        );
      }
      return {
        invocationId: call.id,
        tool: input.tool,
        mode: input.mode,
        applied: partial.applied,
        summary: partial.summary,
        data: partial.data,
        proposal: partial.proposal,
      };
    } catch (err) {
      await this.record(
        userId,
        projectId,
        project.workspaceId,
        input,
        "REJECTED",
        { error: err instanceof Error ? err.message : "agent tool failed" },
        null,
      ).catch(() => undefined);
      throw err;
    }
  }

  async listCalls(userId: string, projectId: string): Promise<ExecutionAgentCallDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.executionAgentCall.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      projectId: r.projectId,
      actorId: r.actorId,
      mode: r.mode as ExecutionAgentCallDto["mode"],
      tool: r.tool as ExecutionAgentCallDto["tool"],
      input: safeRecord(r.inputJson),
      output: safeRecord(r.outputJson),
      proposal: r.proposalJson ? (JSON.parse(r.proposalJson) as SprintProposal) : null,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  private async dispatch(
    userId: string,
    projectId: string,
    input: AgentInvokeRequest,
  ): Promise<DispatchResult> {
    const { tool, mode } = input;
    const bag = input.input;
    switch (tool) {
      case "task.search": {
        const query = (strInput(bag, "query") ?? "").toLowerCase();
        const status = strInput(bag, "status");
        const assigneeId = strInput(bag, "assigneeId");
        const rows = await prisma.task.findMany({
          where: {
            projectId,
            archivedAt: null,
            ...(status ? { status } : {}),
            ...(assigneeId ? { assigneeId } : {}),
          },
          select: { id: true, key: true, title: true, status: true, priority: true },
          orderBy: [{ priorityRank: "asc" }, { createdAt: "asc" }],
          take: 100,
        });
        const tasks = query ? rows.filter((t) => t.title.toLowerCase().includes(query)) : rows;
        return {
          applied: false,
          summary: `Found ${tasks.length} matching task(s).`,
          data: { tasks },
          proposal: null,
        };
      }
      case "task.read": {
        const taskId = strInput(bag, "taskId");
        if (!taskId) throw new BadRequestException("task.read requires input.taskId");
        const task = await this.tasks.getTask(userId, taskId);
        return {
          applied: false,
          summary: `${task.key}: ${task.title} (${task.status})`,
          data: { task },
          proposal: null,
        };
      }
      case "task.create_draft": {
        const title = strInput(bag, "title");
        if (!title) throw new BadRequestException("task.create_draft requires input.title");
        const priorityRaw = strInput(bag, "priority") ?? "MEDIUM";
        if (!(TASK_PRIORITY_VALUES as readonly string[]).includes(priorityRaw)) {
          throw new BadRequestException("input.priority is not a valid priority");
        }
        const task = await this.tasks.createTask(userId, projectId, {
          title,
          description: strInput(bag, "description") ?? undefined,
          kind: "TASK",
          type: "FEATURE_IMPLEMENTATION",
          priority: priorityRaw as TaskPriority,
        });
        return {
          applied: true,
          summary: `Created draft task ${task.key}: ${task.title}`,
          data: { task },
          proposal: null,
        };
      }
      case "task.propose_update": {
        const taskId = strInput(bag, "taskId");
        if (!taskId) throw new BadRequestException("task.propose_update requires input.taskId");
        const patchRaw = bag.patch;
        const patch: Record<string, unknown> =
          patchRaw != null && typeof patchRaw === "object" && !Array.isArray(patchRaw)
            ? (patchRaw as Record<string, unknown>)
            : {};
        const task = await this.tasks.getTask(userId, taskId);
        const protectedReasons: string[] = [];
        if (patch.status !== undefined) {
          protectedReasons.push("status changes are protected");
        }
        if (task.sprintId) {
          const sprint = await prisma.sprint.findUnique({
            where: { id: task.sprintId },
            select: { status: true },
          });
          if (sprint?.status === "ACTIVE") {
            protectedReasons.push("task belongs to an ACTIVE sprint commitment");
          }
        }
        const allowed = [
          "title",
          "description",
          "priority",
          "type",
          "assigneeId",
          "parentId",
          "sprintId",
          "startDate",
          "dueDate",
          "clearDueDate",
          "clearStartDate",
          "acceptanceCriteria",
        ] as const;
        const patchObj: Record<string, unknown> = {};
        for (const k of allowed) {
          if (patch[k] !== undefined) patchObj[k] = patch[k];
        }
        const approved = bag.approved === true;
        const apply =
          mode === "AGENT" &&
          approved &&
          protectedReasons.length === 0 &&
          Object.keys(patchObj).length > 0;
        if (apply) {
          const updated = await this.tasks.updateTask(userId, taskId, {
            ...patchObj,
            version: task.version,
          } as Parameters<TasksService["updateTask"]>[2]);
          return {
            applied: true,
            summary: `Updated ${task.key} with approved changes.`,
            data: { task: updated, patch: patchObj },
            proposal: null,
          };
        }
        const why =
          protectedReasons.length > 0
            ? `protected: ${protectedReasons.join("; ")}`
            : mode !== "AGENT"
              ? `${mode} mode produces proposals only`
              : "approval required (input.approved must be true)";
        return {
          applied: false,
          summary: `Proposal for ${task.key} not applied (${why}).`,
          data: { taskId, patch: patchObj, protectedReasons },
          proposal: null,
        };
      }
      case "task.generate_subtasks": {
        const preview = await this.tasks.decomposePreview(userId, projectId, {
          requirementText: strInput(bag, "requirementText"),
          sourceId: strInput(bag, "sourceId"),
          sourceKind: strInput(bag, "sourceKind") as
            | "REQUIREMENT"
            | "PRD"
            | "RESEARCH_FINDING"
            | "DOCUMENT"
            | "CANVAS_ELEMENT"
            | "CONVERSATION"
            | "PRODUCT_ENTITY"
            | "DECISION"
            | "MILESTONE"
            | "ROADMAP_ITEM"
            | undefined,
          title: strInput(bag, "title"),
        });
        return {
          applied: false,
          summary: `Preview produced ${preview.proposals.length} subtask proposal(s); nothing persisted.`,
          data: preview,
          proposal: null,
        };
      }
      case "task.analyze_dependencies": {
        const graph = await this.tasks.getDependencyGraph(userId, projectId);
        const only = strInput(bag, "taskId");
        const data = only
          ? {
              edges: graph.edges.filter((e) => e.fromTaskId === only || e.toTaskId === only),
              advisoryBlocked: graph.advisoryBlocked.filter((a) => a.taskId === only),
            }
          : graph;
        return {
          applied: false,
          summary: `${graph.edges.length} dependency edge(s), ${graph.advisoryBlocked.length} advisory-blocked task(s).`,
          data,
          proposal: null,
        };
      }
      case "task.analyze_blockers": {
        const graph = await this.tasks.getDependencyGraph(userId, projectId);
        const blockedRows = await prisma.task.findMany({
          where: { projectId, status: "BLOCKED", archivedAt: null },
          select: { id: true, key: true, title: true },
        });
        return {
          applied: false,
          summary: `${blockedRows.length} blocked task(s); ${graph.advisoryBlocked.length} task(s) advisory-blocked downstream.`,
          data: { blocked: blockedRows, advisoryBlocked: graph.advisoryBlocked },
          proposal: null,
        };
      }
      case "task.suggest_assignment": {
        const taskId = strInput(bag, "taskId");
        if (!taskId) throw new BadRequestException("task.suggest_assignment requires input.taskId");
        const skillsRaw = bag.skills;
        const skills = Array.isArray(skillsRaw)
          ? skillsRaw.filter((s): s is string => typeof s === "string")
          : undefined;
        const suggestions = await this.tasks.getAssignmentSuggestions(userId, taskId, skills);
        const top = suggestions[0];
        return {
          applied: false,
          summary: top
            ? `Top suggestion: ${top.userId} (score ${top.score}).`
            : "No assignment suggestion available.",
          data: { suggestions },
          proposal: null,
        };
      }
      case "task.prepare_sprint": {
        return this.prepareSprint(userId, projectId, bag);
      }
      case "task.generate_summary": {
        const sprintId = strInput(bag, "sprintId") ?? undefined;
        const counts = await prisma.task.groupBy({
          by: ["status"],
          where: { projectId, archivedAt: null, ...(sprintId ? { sprintId } : {}) },
          _count: { _all: true },
        });
        const byStatus = new Map(counts.map((c) => [c.status, c._count._all]));
        const total = [...byStatus.values()].reduce((a, b) => a + b, 0);
        const done = byStatus.get("DONE") ?? 0;
        const blocked = byStatus.get("BLOCKED") ?? 0;
        const ready = byStatus.get("READY") ?? 0;
        const result = await this.ai.generateStructured({
          maxTokens: 1000,
          messages: [
            {
              role: "user" as const,
              content: [
                EXECUTION_AGENT_SUMMARY_MARKER,
                `Stats: total=${total} done=${done} blocked=${blocked} ready=${ready}`,
                `Required JSON shape: {"summary":"string","bullets":["string"]}`,
              ].join("\n"),
            },
          ],
        });
        const payload =
          result.data != null && typeof result.data === "object"
            ? (result.data as Record<string, unknown>)
            : {};
        const summary =
          typeof payload.summary === "string"
            ? payload.summary
            : `Execution summary: ${done} of ${total} tasks complete.`;
        return { applied: false, summary, data: payload, proposal: null };
      }
      case "task.request_review": {
        const taskId = strInput(bag, "taskId");
        if (!taskId) throw new BadRequestException("task.request_review requires input.taskId");
        const task = await this.tasks.getTask(userId, taskId);
        const reviewerId = strInput(bag, "reviewerId") ?? task.assigneeId ?? userId;
        const note = strInput(bag, "note");
        const verification = await prisma.taskVerification.create({
          data: {
            taskId,
            method: "MANUAL_REVIEW",
            evidence: note ?? "Review requested by execution agent",
            reviewerId,
            result: "PENDING",
            criteriaSnapshotJson: JSON.stringify(task.acceptanceCriteria),
            createdById: userId,
          },
        });
        return {
          applied: true,
          summary: `Review requested for ${task.key} from ${reviewerId}.`,
          data: { verificationId: verification.id, taskKey: task.key },
          proposal: null,
        };
      }
      default:
        throw new BadRequestException(`Unknown agent tool: ${String(tool)}`);
    }
  }

  private async prepareSprint(
    userId: string,
    projectId: string,
    bag: Record<string, unknown>,
  ): Promise<DispatchResult> {
    const rows = await prisma.task.findMany({
      where: { projectId, archivedAt: null },
      select: {
        id: true,
        key: true,
        status: true,
        priority: true,
        priorityRank: true,
        estimateValue: true,
        estimateUnit: true,
      },
    });
    const graph = await this.tasks.getDependencyGraph(userId, projectId);
    const blockedIds = new Set(graph.advisoryBlocked.map((a) => a.taskId));
    const capacityRaw = bag.capacityHours;
    const capacityHours = typeof capacityRaw === "number" && capacityRaw > 0 ? capacityRaw : null;
    const { selected, skippedBlocked, committedHours } = selectSprintCandidates(
      rows.map((r) => ({
        id: r.id,
        key: r.key,
        status: r.status as TaskStatus,
        priority: r.priority as TaskPriority,
        priorityRank: r.priorityRank,
        estimateValue: r.estimateValue,
        estimateUnit: r.estimateUnit as "HOURS" | "DAYS" | "POINTS",
      })),
      blockedIds,
      capacityHours,
    );
    const risks: string[] = [];
    if (skippedBlocked.length > 0) {
      risks.push(
        `${skippedBlocked.length} READY task(s) skipped because blockers are BLOCKED: ${skippedBlocked.map((t) => t.key).join(", ")}`,
      );
    }
    if (selected.length === 0) risks.push("No READY tasks available for sprint planning.");
    const proposal: SprintProposal = {
      name: strInput(bag, "name") ?? "Agent sprint proposal",
      goal: strInput(bag, "goal") ?? null,
      candidateTaskIds: selected.map((t) => t.id),
      candidateKeys: selected.map((t) => t.key),
      skippedBlockedKeys: skippedBlocked.map((t) => t.key),
      committedHours,
      capacityHours,
      overCapacity: false,
      rationale: [
        `Selected ${selected.length} READY task(s) by priority, then backlog rank.`,
        capacityHours != null
          ? `Committed ${committedHours}h against ${capacityHours}h capacity.`
          : `Committed ${committedHours}h (no capacity limit supplied).`,
      ],
      risks,
    };
    return {
      applied: false,
      summary: `Sprint proposal prepared: ${selected.length} candidate(s), ${committedHours}h committed. Nothing persisted — approve by creating the sprint.`,
      data: { proposal },
      proposal,
    };
  }
}

function safeRecord(json: string): Record<string, unknown> {
  try {
    const v = JSON.parse(json) as unknown;
    return v != null && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
