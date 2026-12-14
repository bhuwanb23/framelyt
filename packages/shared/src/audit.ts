import { z } from "zod";

// Stage 2 final check: audit history contracts.
// Audit rows are written by services. This DTO is the read shape.

export const auditEventDtoSchema = z.object({
  id: z.string(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string().nullable(),
  actorId: z.string().nullable(),
  metadata: z.record(z.unknown()),
  createdAt: z.string().datetime({ offset: true }),
});
export type AuditEventDto = z.infer<typeof auditEventDtoSchema>;
