import {
  ForbiddenException,
  Inject,
  Injectable,
  MessageEvent,
  HttpException,
  HttpStatus,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { getLogger } from "@onesource/observability";
import { Observable } from "rxjs";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type AgentEventDto,
  type AgentMode,
  type AgentRunDto,
  type AgentRunState,
  type AgentRunSummaryDto,
  type CreateAgentRunInput,
  type ToolName,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { AiGatewayService } from "../ai/ai.service.js";
import { ToolsService, WRITE_TOOL_NAMES } from "./tools.service.js";

/**
 * Phase 2.6 agent runtime.
 * Runs execute synchronously. Each step is recorded as events.
 * Limits: 10 steps, 10 s per step, no auto-retry. One failure ends the run.
 * Cancel is checked before each step.
 */

const MAX_STEPS = 10;
const STEP_TIMEOUT_MS = 10000;

// 3.2.14: nonterminal execution states. WAITING_FOR_APPROVAL is deliberately
// excluded from orphan recovery (it legitimately waits on a human).
const RUNNING_STATES = ["CREATED", "QUEUED", "RUNNING"];

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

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
export class AgentService implements OnModuleInit {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ToolsService) private readonly tools: ToolsService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  /** 3.2.13: explicit provider/model selections on runs are capability-
   *  validated (mode-aware) before any run row exists. Caller-steps runs
   *  without a selection keep the historical no-model behavior. */
  private async assertRunModelSelection(input: CreateAgentRunInput): Promise<void> {
    if (!input.provider && !input.model) return;
    await this.ai.assertCompatible({
      provider: input.provider,
      model: input.model,
      mode: input.mode,
    });
  }

  /** 3.2.14: per-user / per-project concurrent active-run limits. Env:
   *  AGENT_MAX_ACTIVE_RUNS_PER_USER (default 3),
   *  AGENT_MAX_ACTIVE_RUNS_PER_PROJECT (default 10); 0 disables a limit. */
  private async assertRunCapacity(userId: string, projectId: string): Promise<void> {
    const perUser = intEnv("AGENT_MAX_ACTIVE_RUNS_PER_USER", 3);
    const perProject = intEnv("AGENT_MAX_ACTIVE_RUNS_PER_PROJECT", 10);
    if (perUser > 0) {
      const count = await prisma.agentRun.count({
        where: { createdBy: userId, state: { in: [...RUNNING_STATES] } },
      });
      if (count >= perUser) {
        throw new HttpException(
          {
            code: "RATE_LIMITED",
            message: `Too many active agent runs for this user (limit ${perUser}). Wait for a run to finish.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    if (perProject > 0) {
      const count = await prisma.agentRun.count({
        where: { projectId, state: { in: [...RUNNING_STATES] } },
      });
      if (count >= perProject) {
        throw new HttpException(
          {
            code: "RATE_LIMITED",
            message: `Too many active agent runs in this project (limit ${perProject}). Wait for a run to finish.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  /**
   * 3.2.14: startup recovery. In-process async runs die with the process;
   * any run still in an execution state with no progress for longer than
   * AGENT_ORPHAN_AFTER_SECONDS (default 600) is marked FAILED with a clear
   * recoverable error + terminal event + audit, instead of staying stuck.
   * WAITING_FOR_APPROVAL runs are never touched (they wait on humans).
   */
  async recoverOrphanedRuns(): Promise<number> {
    const afterSeconds = intEnv("AGENT_ORPHAN_AFTER_SECONDS", 600);
    const cutoff = new Date(Date.now() - afterSeconds * 1000);
    const stuck = await prisma.agentRun.findMany({
      where: { state: { in: [...RUNNING_STATES] }, updatedAt: { lt: cutoff } },
      select: { id: true, createdBy: true },
    });
    let recovered = 0;
    for (const run of stuck) {
      const updated = await prisma.agentRun.updateMany({
        where: { id: run.id, state: { in: [...RUNNING_STATES] } },
        data: {
          state: "FAILED",
          error: `Recovered after restart: run was orphaned (no progress for ${afterSeconds}s). Safe to retry.`,
        },
      });
      if (updated.count > 0) {
        recovered += 1;
        await this.ensureTerminalEvent(run.id, "FAILED").catch(() => undefined);
        await writeAudit(run.createdBy, "run.failed", run.id, {
          error: "orphaned_run_recovered_at_startup",
        }).catch(() => undefined);
      }
    }
    return recovered;
  }

  onModuleInit(): void {
    void this.recoverOrphanedRuns()
      .then((count) => {
        if (count > 0) {
          getLogger("framelyt-api").warn({ count }, "agent.orphaned_runs_recovered");
        }
      })
      .catch(() => undefined);
  }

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
    const { role } = await this.authz.assertProjectAccess(userId, run.projectId);
    this.authz.assertRole(role, "member", "read agent runs");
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
      provider: run.provider,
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

  private toSummaryDto(run: {
    id: string;
    projectId: string;
    workspaceId: string;
    mode: string;
    state: string;
    prompt: string;
    provider: string | null;
    model: string;
    toolCallCount: number;
    error: string | null;
    resultJson: string | null;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
  }): AgentRunSummaryDto {
    return {
      id: run.id,
      projectId: run.projectId,
      workspaceId: run.workspaceId,
      mode: run.mode as AgentMode,
      state: run.state as AgentRunState,
      prompt: run.prompt,
      provider: run.provider,
      model: run.model,
      toolCallCount: run.toolCallCount,
      error: run.error,
      result: parseJsonSafe<unknown>(run.resultJson, null),
      createdBy: run.createdBy,
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    };
  }

  /** 3.1.10: newest runs first for the status center. Summaries only. */
  async listRunsForProject(
    userId: string,
    projectId: string,
    limit?: number,
  ): Promise<AgentRunSummaryDto[]> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "read agent runs");
    const take = Math.min(50, Math.max(1, Math.trunc(limit ?? 20) || 20));
    const rows = await prisma.agentRun.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take,
    });
    return rows.map((row) => this.toSummaryDto(row));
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
    await prisma.agentRun.updateMany({
      where: {
        id: runId,
        cancelRequested: false,
        state: { notIn: ["COMPLETED", "FAILED", "CANCELLED"] },
      },
      data: { cancelRequested: true },
    });
    await writeAudit(userId, "run.cancel.requested", runId, { toolCallCount: run.toolCallCount });
    return this.getRun(userId, runId);
  }

  private async ensureTerminalEvent(
    runId: string,
    state: "COMPLETED" | "FAILED" | "CANCELLED",
  ): Promise<AgentEventDto> {
    const existing = await prisma.agentEvent.findFirst({
      where: { runId, type: "STATE", message: state },
      orderBy: { seq: "desc" },
    });
    if (existing) return this.toEventDto(existing);

    const last = await prisma.agentEvent.findFirst({
      where: { runId },
      orderBy: { seq: "desc" },
    });
    try {
      const created = await prisma.agentEvent.create({
        data: {
          runId,
          seq: (last?.seq ?? 0) + 1,
          type: "STATE",
          status: "ok",
          message: state,
        },
      });
      return this.toEventDto(created);
    } catch {
      const raced = await prisma.agentEvent.findFirst({
        where: { runId, type: "STATE", message: state },
        orderBy: { seq: "desc" },
      });
      if (!raced) throw new Error(`Could not persist terminal event for ${runId}`);
      return this.toEventDto(raced);
    }
  }

  async streamEvents(userId: string, runId: string): Promise<Observable<MessageEvent>> {
    await this.loadRun(userId, runId);
    return new Observable<MessageEvent>((subscriber) => {
      let lastSeq = 0;
      const timer = setInterval(() => void poll(), 200);
      let stopped = false;
      let polling = false;
      let terminalEventSeen = false;

      const poll = async (): Promise<void> => {
        if (stopped || polling) return;
        polling = true;
        try {
          const run = await this.loadRun(userId, runId);
          const rows = await prisma.agentEvent.findMany({
            where: { runId, seq: { gt: lastSeq } },
            orderBy: { seq: "asc" },
          });
          for (const row of rows) {
            lastSeq = row.seq;
            if (
              row.type === "STATE" &&
              ["COMPLETED", "FAILED", "CANCELLED"].includes(row.message)
            ) {
              terminalEventSeen = true;
            }
            subscriber.next({ data: this.toEventDto(row) });
          }
          if (["COMPLETED", "FAILED", "CANCELLED"].includes(run.state)) {
            if (!terminalEventSeen) {
              const terminalEvent = await this.ensureTerminalEvent(
                runId,
                run.state as "COMPLETED" | "FAILED" | "CANCELLED",
              );
              if (terminalEvent.seq > lastSeq) {
                lastSeq = terminalEvent.seq;
                subscriber.next({ data: terminalEvent });
              }
              terminalEventSeen = true;
            }
            stopped = true;
            clearInterval(timer);
            subscriber.complete();
          }
        } catch (error) {
          stopped = true;
          clearInterval(timer);
          subscriber.error(error);
        } finally {
          polling = false;
        }
      };

      void poll();
      return () => {
        stopped = true;
        if (timer) clearInterval(timer);
      };
    });
  }

  async createAsyncRun(
    userId: string,
    projectId: string,
    input: CreateAgentRunInput,
  ): Promise<AgentRunDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "run the agent");
    if (project.status === "ARCHIVED") {
      throw new ForbiddenException("This project is archived. Agent runs are blocked.");
    }
    await this.assertRunModelSelection(input);
    // 3.2.14: idempotent async creation. A repeated key returns the
    // original run instead of starting a second execution.
    if (input.idempotencyKey) {
      const existing = await prisma.agentRun.findFirst({
        where: { projectId: project.id, idempotencyKey: input.idempotencyKey },
      });
      if (existing) return this.getRun(userId, existing.id);
    }
    await this.assertRunCapacity(userId, project.id);
    let run: Awaited<ReturnType<typeof prisma.agentRun.create>>;
    try {
      run = await prisma.agentRun.create({
        data: {
          projectId: project.id,
          workspaceId: project.workspaceId,
          mode: input.mode,
          prompt: input.prompt,
          provider: input.provider ?? null,
          model: input.model ?? "caller-steps",
          state: "CREATED",
          idempotencyKey: input.idempotencyKey ?? null,
          createdBy: userId,
        },
      });
    } catch (error) {
      // Lost the concurrent same-key race: return the winner's run.
      if ((error as { code?: unknown }).code === "P2002" && input.idempotencyKey) {
        const winner = await prisma.agentRun.findFirst({
          where: { projectId: project.id, idempotencyKey: input.idempotencyKey },
        });
        if (winner) return this.getRun(userId, winner.id);
      }
      throw error;
    }
    await writeAudit(userId, "run.created", run.id, { mode: input.mode, async: true });
    void this.createRun(userId, projectId, input, run.id).catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : "Async run failed";
      const current = await prisma.agentRun.findUnique({ where: { id: run.id } }).catch(() => null);
      if (current && !["COMPLETED", "FAILED", "CANCELLED"].includes(current.state)) {
        const recoveryState = current.cancelRequested ? "CANCELLED" : "FAILED";
        const updated = await prisma.agentRun
          .updateMany({
            where: { id: run.id, state: { notIn: ["COMPLETED", "FAILED", "CANCELLED"] } },
            data: { state: recoveryState, error: message },
          })
          .catch(() => ({ count: 0 }));
        if (updated.count > 0) {
          await this.ensureTerminalEvent(run.id, recoveryState).catch(() => undefined);
          await writeAudit(
            userId,
            recoveryState === "CANCELLED" ? "run.cancelled" : "run.failed",
            run.id,
            { error: message },
          ).catch(() => undefined);
        }
      }
    });
    return this.getRun(userId, run.id);
  }

  async createRun(
    userId: string,
    projectId: string,
    input: CreateAgentRunInput,
    existingRunId?: string,
  ): Promise<AgentRunDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "run the agent");
    if (project.status === "ARCHIVED") {
      throw new ForbiddenException("This project is archived. Agent runs are blocked.");
    }
    await this.assertRunModelSelection(input);
    // 3.2.14: synchronous creation counts against the same active-run
    // limits. The async path already checked capacity before creating its
    // row, so existingRunId resumes skip the (already-counted) check.
    if (!existingRunId) await this.assertRunCapacity(userId, project.id);

    const run = existingRunId
      ? await prisma.agentRun.findUnique({ where: { id: existingRunId } })
      : await prisma.agentRun.create({
          data: {
            projectId: project.id,
            workspaceId: project.workspaceId,
            mode: input.mode,
            prompt: input.prompt,
            provider: input.provider ?? null,
            model: input.model ?? "caller-steps",
            state: "CREATED",
            createdBy: userId,
          },
        });
    if (!run) throw new NotFoundException("Agent run not found");
    if (!existingRunId) {
      await writeAudit(userId, "run.created", run.id, { mode: input.mode });
    }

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

    const flush = async (): Promise<void> => {
      await flushEvents(run.id, events);
      events.length = 0;
    };

    const setState = async (state: AgentRunState): Promise<void> => {
      await prisma.agentRun.update({ where: { id: run.id }, data: { state } });
      record("STATE", "ok", state);
      await flush();
    };

    const finishRun = async (
      state: AgentRunState,
      data: { toolCallCount: number; resultJson: string; error?: string },
    ): Promise<AgentRunState> => {
      return prisma.$transaction(async (tx) => {
        const current = await tx.agentRun.findUnique({ where: { id: run.id } });
        if (!current) return "FAILED";
        const currentIsTerminal = ["COMPLETED", "FAILED", "CANCELLED"].includes(current.state);
        const finalState: AgentRunState = currentIsTerminal
          ? (current.state as AgentRunState)
          : current.cancelRequested && state !== "CANCELLED"
            ? "CANCELLED"
            : state;
        if (!currentIsTerminal) {
          await tx.agentRun.update({
            where: { id: run.id },
            data: { ...data, state: finalState },
          });
        }
        const existing = await tx.agentEvent.findFirst({
          where: {
            runId: run.id,
            type: "STATE",
            message: finalState,
          },
        });
        if (!existing) {
          const last = await tx.agentEvent.findFirst({
            where: { runId: run.id },
            orderBy: { seq: "desc" },
          });
          await tx.agentEvent.create({
            data: {
              runId: run.id,
              seq: (last?.seq ?? 0) + 1,
              type: "STATE",
              status: "ok",
              message: finalState,
            },
          });
        }
        return finalState;
      });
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
        await flush();
        const started = Date.now();
        try {
          const output = await this.tools.execute(
            {
              userId,
              projectId: project.id,
              workspaceId: project.workspaceId,
              mode: input.mode,
              runId: run.id,
            },
            step.tool,
            step.input,
          );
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
          await flush();
        } catch (err) {
          const message = err instanceof Error ? err.message : "Tool failed";
          const isForbidden = WRITE_TOOL_NAMES.has(step.tool) && input.mode !== "AGENT";
          failure = isForbidden ? `Forbidden: ${message}` : message;
          record("ERROR", "error", failure, { tool: step.tool });
          toolResults.push({ tool: step.tool, ok: false, error: failure });
          await flush();
          break;
        }
      }

      const latest = await prisma.agentRun.findUnique({ where: { id: run.id } });
      if (latest?.cancelRequested || latest?.state === "CANCELLED") {
        cancelled = true;
      }

      if (cancelled) {
        await finishRun("CANCELLED", {
          toolCallCount: toolResults.length,
          resultJson: JSON.stringify({ steps: toolResults }),
        });
        await writeAudit(userId, "run.cancelled", run.id, { toolCallCount: toolResults.length });
      } else if (failure) {
        const finalState = await finishRun("FAILED", {
          error: failure,
          toolCallCount: toolResults.length,
          resultJson: JSON.stringify({ steps: toolResults }),
        });
        await writeAudit(
          userId,
          finalState === "CANCELLED" ? "run.cancelled" : "run.failed",
          run.id,
          {
            toolCallCount: toolResults.length,
            error: failure,
          },
        );
      } else {
        const finalState = await finishRun("COMPLETED", {
          toolCallCount: toolResults.length,
          resultJson: JSON.stringify({ steps: toolResults }),
        });
        await writeAudit(
          userId,
          finalState === "CANCELLED" ? "run.cancelled" : "run.completed",
          run.id,
          { toolCallCount: toolResults.length },
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Run failed";
      await flush().catch(() => undefined);
      const current = await prisma.agentRun.findUnique({ where: { id: run.id } });
      if (!current || !["COMPLETED", "FAILED", "CANCELLED"].includes(current.state)) {
        await prisma.agentRun.updateMany({
          where: { id: run.id, state: { notIn: ["COMPLETED", "FAILED", "CANCELLED"] } },
          data: { state: "FAILED", error: message },
        });
        await this.ensureTerminalEvent(run.id, "FAILED").catch(() => undefined);
        await writeAudit(userId, "run.failed", run.id, { error: message });
      }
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
