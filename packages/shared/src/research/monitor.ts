import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { researchCapabilitySchema } from "./core.js";

/**
 * 3.5.19: continuous research monitoring contracts.
 *
 * A monitor is an explicit, bounded watch on a session's sources: fixed
 * frequency, fixed source budget, pausable at any time. A check can only
 * produce a reviewable UNVERIFIED finding — it never modifies approved
 * product decisions or Brain entities.
 */

export const researchMonitorBudgetSchema = z
  .object({
    maxSources: z.number().int().min(1).max(50).default(10),
    maxToolCalls: z.number().int().min(0).max(100).default(10),
    tokenBudget: z.number().int().min(0).max(200000).default(20000),
  })
  .strict();
export type ResearchMonitorBudget = z.infer<typeof researchMonitorBudgetSchema>;

export const createResearchMonitorRequestSchema = z
  .object({
    topic: z.string().trim().min(1).max(300),
    capability: researchCapabilitySchema.optional(),
    /** Session source ids to watch; empty = all session sources (budget-capped). */
    sourceIds: z.array(idSchema).max(50).default([]),
    frequencyMinutes: z.number().int().min(15).max(10080).default(1440),
    budget: researchMonitorBudgetSchema.optional(),
    enabled: z.boolean().default(true),
  })
  .strict();
export type CreateResearchMonitorRequestInput = z.infer<typeof createResearchMonitorRequestSchema>;

export const updateResearchMonitorRequestSchema = z
  .object({
    topic: z.string().trim().min(1).max(300).optional(),
    sourceIds: z.array(idSchema).max(50).optional(),
    frequencyMinutes: z.number().int().min(15).max(10080).optional(),
    budget: researchMonitorBudgetSchema.optional(),
    /** Pause/resume switch. Disabled monitors never run. */
    enabled: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required." });
export type UpdateResearchMonitorRequestInput = z.infer<typeof updateResearchMonitorRequestSchema>;

export const researchMonitorStatusSchema = z.enum([
  "NEVER_CHECKED",
  "UNCHANGED",
  "CHANGED",
  "SKIPPED_BUDGET",
  "ERROR",
]);
export type ResearchMonitorStatus = z.infer<typeof researchMonitorStatusSchema>;

export const researchMonitorDtoSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  projectId: idSchema,
  topic: z.string(),
  capability: researchCapabilitySchema.nullable(),
  sourceIds: z.array(idSchema),
  frequencyMinutes: z.number().int(),
  budget: researchMonitorBudgetSchema,
  enabled: z.boolean(),
  lastCheckedAt: timestampSchema.nullable(),
  lastStatus: researchMonitorStatusSchema,
  lastError: z.string().nullable(),
  consecutiveFailures: z.number().int(),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchMonitorDto = z.infer<typeof researchMonitorDtoSchema>;

export const checkResearchMonitorResponseSchema = z.object({
  monitor: researchMonitorDtoSchema,
  status: researchMonitorStatusSchema,
  reason: z.string().nullable(),
  /** Reviewable finding created when a change was detected. */
  updateFindingId: idSchema.nullable(),
  checkedSources: z.number().int(),
});
export type CheckResearchMonitorResponse = z.infer<typeof checkResearchMonitorResponseSchema>;
