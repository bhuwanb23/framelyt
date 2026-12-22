import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { estimateUnitSchema } from "./core.js";

/**
 * Stage 3.9.11 capacity contracts. One plan = one unit for every entry
 * (mixing units inside a plan is rejected by construction). periodStart
 * is an ISO calendar date (YYYY-MM-DD) — the bucket key for workload.
 */
export const capacityUnitSchema = estimateUnitSchema;
export type CapacityUnit = z.infer<typeof capacityUnitSchema>;

export const capacityKindSchema = z.enum(["AVAILABILITY", "ALLOCATION", "HOLIDAY", "COMMITMENT"]);
export type CapacityKind = z.infer<typeof capacityKindSchema>;

export const createCapacityPlanInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    unit: capacityUnitSchema.optional(),
  })
  .strict();
export type CreateCapacityPlanInput = z.infer<typeof createCapacityPlanInputSchema>;

export const capacityPlanDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    workspaceId: idSchema,
    name: z.string(),
    unit: capacityUnitSchema,
    entryCount: z.number().int().min(0),
    createdById: idSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type CapacityPlanDto = z.infer<typeof capacityPlanDtoSchema>;

export const capacityPeriodSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "periodStart must be an ISO date (YYYY-MM-DD)");

export const createCapacityEntryInputSchema = z
  .object({
    userId: idSchema,
    role: z.string().trim().min(1).max(100).optional(),
    periodStart: capacityPeriodSchema,
    kind: capacityKindSchema,
    value: z.number().min(0).max(100_000),
    itemId: idSchema.nullable().optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type CreateCapacityEntryInput = z.infer<typeof createCapacityEntryInputSchema>;

export const capacityEntryDtoSchema = z
  .object({
    id: idSchema,
    capacityPlanId: idSchema,
    userId: idSchema,
    role: z.string().nullable(),
    periodStart: capacityPeriodSchema,
    kind: capacityKindSchema,
    value: z.number(),
    itemId: idSchema.nullable(),
    note: z.string().nullable(),
    createdById: idSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type CapacityEntryDto = z.infer<typeof capacityEntryDtoSchema>;

export const capacityItemAllocationSchema = z
  .object({
    itemId: idSchema,
    value: z.number(),
  })
  .strict();

export const capacityWorkloadRowSchema = z
  .object({
    userId: idSchema,
    periodStart: capacityPeriodSchema,
    availability: z.number(),
    allocation: z.number(),
    holiday: z.number(),
    commitment: z.number(),
    hasAvailability: z.boolean(),
    /** allocation + commitment exceeds availability (availability recorded). */
    overAllocated: z.boolean(),
    itemAllocations: z.array(capacityItemAllocationSchema),
  })
  .strict();
export type CapacityWorkloadRow = z.infer<typeof capacityWorkloadRowSchema>;

export const capacityRoleTotalSchema = z
  .object({
    role: z.string(),
    availability: z.number(),
    allocation: z.number(),
    commitment: z.number(),
    overAllocated: z.boolean(),
  })
  .strict();

export const capacityWorkloadSchema = z
  .object({
    planId: idSchema,
    unit: capacityUnitSchema,
    rows: z.array(capacityWorkloadRowSchema),
    roleTotals: z.array(capacityRoleTotalSchema),
    warnings: z.array(z.string()),
  })
  .strict();
export type CapacityWorkload = z.infer<typeof capacityWorkloadSchema>;
