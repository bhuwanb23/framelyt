import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type AgentEventDto,
  type AgentMode,
  type AgentRunDto,
  type AgentRunState,
  type CreateAgentRunInput,
  type ToolName,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ToolsService, WRITE_TOOL_NAMES } from "./tools.service.js";

/**
 * Phase 2.6 agent runtime.
 * Runs execute synchronously. Each step is recorded as events.
 * Limits: 10 steps, 10 s per step, no auto-retry. One failure ends the run.
 * Cancel is checked before each step.
 */

const MAX_STEPS = 10;
const STEP_TIMEOUT_MS = 10000;

type EventType = "STATE" | "TOOL_CALL" | "TOOL_RESULT" | "ERROR";
type EventStatus = "ok" | "error" | "skipped";

async function writeAudit(
  actorId: string,
  action: string,
  runId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  // Stage 2 final check: link audit rows to the workspace for the read route.
  const input = await prisma.agentRun.findUnique({
    where: { id: runId },
    select: { workspaceId: true },
  });
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "agent_run",
      entityId: runId,
      workspaceId: input?.workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class AgentService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ToolsService) private readonly tools: ToolsService,
  ) {}

  private toEventDto(row: {
    id: string;
    runId: string;
    seq: number;
    type: string;
    tool: string | null;
    status: string;
    message: string;
    inputJson: string | null;
    outputJson: string | null;
    createdAt: Date;
  }): AgentEventDto {
    return {
      id: row.id,
      runId: row.runId,
      seq: row.seq,
      type: row.type as AgentEventDto["type"],
      tool: row.tool as ToolName | null,
      status: row.status as AgentEventDto["status"],
      message: row.message,
      input: row.inputJson ? parseJsonSafe<unknown>(row.inputJson, null) : undefined,
      output: row.outputJson ? parseJsonSafe<unknown>(row.outputJson, null) : undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async loadRun(userId: string, runId: string) {
    const run = await prisma.agentRun.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException("Agent run not found");
    await this.authz.assertProjectAccess(userId, run.projectId);
    return run;
  }

  async getRun(userId: string, runId: string): Promise<AgentRunDto> {
    const run = await this.loadRun(userId, runId);
    const events = await prisma.agentEvent.findMany({
      where: { runId },
      orderBy: { seq: "asc" },
    });
    return {
      id: run.id,
      projectId: run.projectId,
      workspaceId: run.workspaceId,
      mode: run.mode as AgentMode,
      state: run.state as AgentRunState,
      prompt: run.prompt,
      model: run.model,
      toolCallCount: run.toolCallCount,
      error: run.error,
      result: parseJsonSafe<unknown>(run.resultJson, null),
      events: events.map((event) => this.toEventDto(event)),
      createdBy: run.createdBy,
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    };
  }

  async listEvents(userId: string, runId: string): Promise<AgentEventDto[]> {
    await this.loadRun(userId, runId);
    const events = await prisma.agentEvent.findMany({
      where: { runId },
      orderBy: { seq: "asc" },
    });
    return events.map((event) => this.toEventDto(event));
  }

  async cancelRun(userId: string, runId: string): Promise<AgentRunDto> {
    const run = await this.loadRun(userId, runId);
    if (["COMPLETED", "FAILED", "CANCELLED"].includes(run.state)) {
      return this.getRun(userId, runId);
    }
    await prisma.agentRun.update({
      where: { id: runId },
      data: { cancelRequested: true, state: "CANCELLED" },
    });
    await writeAudit(userId, "run.cancelled", runId, { toolCallCount: run.toolCallCount });
    return this.getRun(userId, runId);
  }

  async createRun(
    userId: string,
    projectId: string,
    input: CreateAgentRunInput,
  ): Promise<AgentRunDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "run the agent");
    if (project.status === "ARCHIVED") {
      throw new ForbiddenException("This project is archived. Agent runs are blocked.");
    }

    const run = await prisma.agentRun.create({
      data: {
        projectId: project.id,
        workspaceId: project.workspaceId,
        mode: input.mode,
        prompt: input.prompt,
        model: input.model ?? "caller-steps",
        state: "CREATED",
        createdBy: userId,
      },
    });
    await writeAudit(userId, "run.created", run.id, { mode: input.mode });

    let seq = 0;
    const events: {
      seq: number;
      type: EventType;
      tool?: string;
      status: EventStatus;
      message: string;
      inputJson?: string;
      outputJson?: string;
    }[] = [];
    const record = (
      type: EventType,
      status: EventStatus,
      message: string,
      extra: { tool?: string; input?: unknown; output?: unknown } = {},
    ): void => {
      seq += 1;
      events.push({
        seq,
        type,
        tool: extra.tool,
        status,
        message,
        inputJson: extra.input !== undefined ? JSON.stringify(extra.input) : undefined,
        outputJson: extra.output !== undefined ? JSON.stringify(extra.output) : undefined,
      });
    };

    const setState = async (state: AgentRunState): Promise<void> => {
      await prisma.agentRun.update({ where: { id: run.id }, data: { state } });
      record("STATE", "ok", state);
    };

    try {
      await setState("QUEUED");
      await setState("RUNNING");

      const toolResults: { tool: string; ok: boolean; output?: unknown; error?: string }[] = [];
      let failure: string | null = null;
      let cancelled = false;

      for (const step of input.steps.slice(0, MAX_STEPS)) {
        const fresh = await prisma.agentRun.findUnique({ where: { id: run.id } });
        if (fresh?.cancelRequested || fresh?.state === "CANCELLED") {
          cancelled = true;
          break;
        }
        record("TOOL_CALL", "ok", `Calling ${step.tool}`, {
          tool: step.tool,
          input: step.input,
        });
        const started = Date.now();
        try {
          const output = await Promise.race([
            this.tools.execute(
              {
                userId,
                projectId: project.id,
                workspaceId: project.workspaceId,
                mode: input.mode,
              },
              step.tool,
              step.input,
            ),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error(`Tool ${step.tool} timed out after ${STEP_TIMEOUT_MS}ms`)),
                STEP_TIMEOUT_MS,
              ),
            ),
          ]);
          if (Date.now() - started > STEP_TIMEOUT_MS) {
            throw new Error(`Tool ${step.tool} timed out after ${STEP_TIMEOUT_MS}ms`);
          }
          // Output validation: the result must be JSON-value shaped.
          const json = JSON.stringify(output ?? null);
          if (json === undefined) throw new Error(`Tool ${step.tool} returned invalid output`);
          record("TOOL_RESULT", "ok", `${step.tool} finished`, {
            tool: step.tool,
            output: parseJsonSafe<unknown>(json, null),
          });
          toolResults.push({
            tool: step.tool,
            ok: true,
            output: parseJsonSafe<unknown>(json, null),
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Tool failed";
          const isForbidden = WRITE_TOOL_NAMES.has(step.tool) && input.mode !== "AGENT";
          failure = isForbidden ? `Forbidden: ${message}` : message;
          record("ERROR", "error", failure, { tool: step.tool });
          toolResults.push({ tool: step.tool, ok: false, error: failure });
          break;
        }
      }

      await flushEvents(run.id, events);
      events.length = 0;

      if (cancelled) {
        await prisma.agentRun.update({
          where: { id: run.id },
          data: {
            state: "CANCELLED",
            toolCallCount: toolResults.length,
            resultJson: JSON.stringify({ steps: toolResults }),
          },
        });
        await writeAudit(userId, "run.cancelled", run.id, { toolCallCount: toolResults.length });
      } else if (failure) {
        await prisma.agentRun.update({
          where: { id: run.id },
          data: {
            state: "FAILED",
            error: failure,
            toolCallCount: toolResults.length,
            resultJson: JSON.stringify({ steps: toolResults }),
          },
        });
        await writeAudit(userId, "run.failed", run.id, {
          toolCallCount: toolResults.length,
          error: failure,
        });
      } else {
        await prisma.agentRun.update({
          where: { id: run.id },
          data: {
            state: "COMPLETED",
            toolCallCount: toolResults.length,
            resultJson: JSON.stringify({ steps: toolResults }),
          },
        });
        await writeAudit(userId, "run.completed", run.id, { toolCallCount: toolResults.length });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Run failed";
      await flushEvents(run.id, events).catch(() => undefined);
      await prisma.agentRun.update({
        where: { id: run.id },
        data: { state: "FAILED", error: message },
      });
      await writeAudit(userId, "run.failed", run.id, { error: message });
    }

    return this.getRun(userId, run.id);
  }
}

async function flushEvents(
  runId: string,
  events: {
    seq: number;
    type: EventType;
    tool?: string;
    status: EventStatus;
    message: string;
    inputJson?: string;
    outputJson?: string;
  }[],
): Promise<void> {
  for (const event of events) {
    await prisma.agentEvent.create({
      data: {
        runId,
        seq: event.seq,
        type: event.type,
        tool: event.tool ?? null,
        status: event.status,
        message: event.message,
        inputJson: event.inputJson ?? null,
        outputJson: event.outputJson ?? null,
      },
    });
  }
}
