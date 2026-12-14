import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 2.8: product event contracts.
// Every event carries the full envelope. Delivery is at-least-once;
// consumers are idempotent, so the effect happens exactly once.

export const eventTypeSchema = z.enum([
  "workspace.created",
  "project.created",
  "product_entity.created",
  "product_entity.updated",
  "artifact.created",
  "artifact.updated",
  "decision.approved",
  "agent.run.completed",
]);
export type EventType = z.infer<typeof eventTypeSchema>;

export const EVENT_TYPES = eventTypeSchema.options;

export const eventEnvelopeSchema = z.object({
  eventId: idSchema,
  type: eventTypeSchema,
  workspaceId: idSchema.nullable(),
  projectId: idSchema.nullable(),
  actorId: idSchema.nullable(),
  timestamp: timestampSchema,
  entityId: idSchema.nullable(),
  entityVersion: z.number().int().min(0).nullable(),
  correlationId: z.string().min(1),
  payloadSchemaVersion: z.literal(1),
  payload: z.record(z.string(), z.unknown()),
});
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;

export const outboxStateSchema = z.enum(["PENDING", "DELIVERING", "DELIVERED", "FAILED"]);
export type OutboxState = z.infer<typeof outboxStateSchema>;

export const outboxEventDtoSchema = z.object({
  id: idSchema,
  type: eventTypeSchema,
  workspaceId: idSchema.nullable(),
  projectId: idSchema.nullable(),
  actorId: idSchema.nullable(),
  entityId: idSchema.nullable(),
  entityVersion: z.number().int().min(0).nullable(),
  correlationId: z.string(),
  state: outboxStateSchema,
  attempts: z.number().int().min(0),
  lastError: z.string().nullable(),
  createdAt: timestampSchema,
  deliveredAt: timestampSchema.nullable(),
});
export type OutboxEventDto = z.infer<typeof outboxEventDtoSchema>;
