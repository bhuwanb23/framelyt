import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type EventEnvelope,
  type EventType,
  type OutboxEventDto,
  type OutboxState,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Phase 2.8 product event system.
 * Domain writes call emit() inside their own transaction, so the event
 * commits or rolls back with the write. A dispatcher then delivers.
 * Delivery is at-least-once. Consumers record success in consumed_events,
 * which makes re-delivery a no-op: exactly-once in effect.
 */

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Handler = (envelope: EventEnvelope) => Promise<void>;

const MAX_ATTEMPTS = 3;

function toDto(row: {
  id: string;
  type: string;
  workspaceId: string | null;
  projectId: string | null;
  actorId: string | null;
  entityId: string | null;
  entityVersion: number | null;
  correlationId: string;
  state: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  deliveredAt: Date | null;
}): OutboxEventDto {
  return {
    id: row.id,
    type: row.type as EventType,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    actorId: row.actorId,
    entityId: row.entityId,
    entityVersion: row.entityVersion,
    correlationId: row.correlationId,
    state: row.state as OutboxState,
    attempts: row.attempts,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  };
}

@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly handlers = new Map<string, Map<string, Handler>>();
  private timer: NodeJS.Timeout | null = null;
  processedCount = 0;

  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  onModuleInit(): void {
    this.registerHandler("audit-projection", "artifact.created", async () => {
      this.processedCount += 1;
    });
    this.registerHandler("audit-projection", "artifact.updated", async () => {
      this.processedCount += 1;
    });
    this.timer = setInterval(() => {
      void this.dispatchPending(20).catch(() => undefined);
    }, 5000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  registerHandler(consumer: string, type: EventType | "*", handler: Handler): void {
    const byType = this.handlers.get(consumer) ?? new Map<string, Handler>();
    byType.set(type, handler);
    this.handlers.set(consumer, byType);
  }

  /** Write the outbox row inside the caller's transaction. */
  async emit(
    tx: Tx,
    envelope: {
      type: EventType;
      workspaceId?: string | null;
      projectId?: string | null;
      actorId?: string | null;
      entityId?: string | null;
      entityVersion?: number | null;
      correlationId?: string;
      payload?: Record<string, unknown>;
    },
  ): Promise<string> {
    const row = await tx.outboxEvent.create({
      data: {
        type: envelope.type,
        workspaceId: envelope.workspaceId ?? null,
        projectId: envelope.projectId ?? null,
        actorId: envelope.actorId ?? null,
        entityId: envelope.entityId ?? null,
        entityVersion: envelope.entityVersion ?? null,
        correlationId: envelope.correlationId ?? `evt-${Date.now()}`,
        payloadSchemaVersion: 1,
        payloadJson: JSON.stringify(envelope.payload ?? {}),
        state: "PENDING",
      },
    });
    return row.id;
  }

  private toEnvelope(row: {
    id: string;
    type: string;
    workspaceId: string | null;
    projectId: string | null;
    actorId: string | null;
    entityId: string | null;
    entityVersion: number | null;
    correlationId: string;
    payloadJson: string;
    createdAt: Date;
  }): EventEnvelope {
    return {
      eventId: row.id,
      type: row.type as EventType,
      workspaceId: row.workspaceId,
      projectId: row.projectId,
      actorId: row.actorId,
      timestamp: row.createdAt.toISOString(),
      entityId: row.entityId,
      entityVersion: row.entityVersion,
      correlationId: row.correlationId,
      payloadSchemaVersion: 1,
      payload: parseJsonSafe<Record<string, unknown>>(row.payloadJson, {}),
    };
  }

  /** Deliver one event to all matching consumers. Idempotent per consumer. */
  async deliver(entityId: string): Promise<{ delivered: boolean; attempts: number }> {
    const row = await prisma.outboxEvent.findUnique({ where: { id: entityId } });
    if (!row) return { delivered: false, attempts: 0 };
    if (row.state === "DELIVERED") return { delivered: true, attempts: row.attempts };
    const envelope = this.toEnvelope(row);
    const matching: { consumer: string; handler: Handler }[] = [];
    for (const [consumer, byType] of this.handlers) {
      const handler = byType.get(envelope.type) ?? byType.get("*");
      if (handler) matching.push({ consumer, handler });
    }
    try {
      for (const { consumer, handler } of matching) {
        const done = await prisma.consumedEvent.findUnique({
          where: { consumer_eventId: { consumer, eventId: row.id } },
        });
        if (done) continue;
        await handler(envelope);
        await prisma.consumedEvent.create({ data: { consumer, eventId: row.id } });
      }
      await prisma.outboxEvent.update({
        where: { id: row.id },
        data: { state: "DELIVERED", deliveredAt: new Date(), attempts: row.attempts + 1 },
      });
      return { delivered: true, attempts: row.attempts + 1 };
    } catch (err) {
      const attempts = row.attempts + 1;
      const message = err instanceof Error ? err.message : "Delivery failed";
      await prisma.outboxEvent.update({
        where: { id: row.id },
        data: {
          attempts,
          lastError: message,
          state: attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING",
        },
      });
      this.logger.warn(`Event ${row.id} delivery failed (attempt ${attempts}): ${message}`);
      return { delivered: attempts >= MAX_ATTEMPTS ? false : false, attempts };
    }
  }

  /** Deliver pending events in creation order. */
  async dispatchPending(limit = 20): Promise<{ attempted: number; delivered: number }> {
    const rows = await prisma.outboxEvent.findMany({
      where: { state: "PENDING" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: Math.min(Math.max(limit, 1), 100),
    });
    let delivered = 0;
    for (const row of rows) {
      const result = await this.deliver(row.id);
      if (result.delivered) delivered += 1;
    }
    return { attempted: rows.length, delivered };
  }

  async listForProject(userId: string, projectId: string): Promise<OutboxEventDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.outboxEvent.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toDto);
  }

  async listFailed(userId: string, workspaceId: string): Promise<OutboxEventDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const rows = await prisma.outboxEvent.findMany({
      where: { workspaceId, state: "FAILED" },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toDto);
  }

  async diagnostics(userId: string, workspaceId: string) {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const [pending, failed, delivered] = await Promise.all([
      prisma.outboxEvent.count({ where: { workspaceId, state: "PENDING" } }),
      prisma.outboxEvent.count({ where: { workspaceId, state: "FAILED" } }),
      prisma.outboxEvent.count({ where: { workspaceId, state: "DELIVERED" } }),
    ]);
    const consumed = await prisma.consumedEvent.count();
    return { pending, failed, delivered, consumed, processedCount: this.processedCount };
  }
}
