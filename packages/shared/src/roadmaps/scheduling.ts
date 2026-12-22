import { z } from "zod";
import { idSchema } from "../schemas.js";

/**
 * Stage 3.9.12 scheduling contracts. The engine is deterministic CPM
 * (forward/backward pass) over DEPENDS_ON edges with a working-day
 * calendar (Mon–Fri minus explicit holidays). Dates in schedule output
 * are ISO calendar dates (YYYY-MM-DD). Given fixed inputs the result
 * is fully reproducible — no AI invents dates (3.9.13 AI only explains).
 */
export const isoDateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected an ISO calendar date (YYYY-MM-DD)");

export const calculateScheduleInputSchema = z
  .object({
    startDate: isoDateStringSchema,
    hoursPerDay: z.number().min(1).max(24).default(8),
    holidays: z.array(isoDateStringSchema).max(366).default([]),
    capacityPlanId: idSchema.optional(),
  })
  .strict();
export type CalculateScheduleInput = z.infer<typeof calculateScheduleInputSchema>;

export const roadmapScheduleItemSchema = z
  .object({
    itemId: idSchema,
    title: z.string(),
    scheduledStart: isoDateStringSchema,
    scheduledFinish: isoDateStringSchema,
    durationWorkingDays: z.number().int().min(0),
    /** Negative = behind a binding milestone deadline; null when unconstrained. */
    slackWorkingDays: z.number().int().nullable(),
    onCriticalPath: z.boolean(),
    unscheduledReason: z.string().nullable(),
  })
  .strict();
export type RoadmapScheduleItem = z.infer<typeof roadmapScheduleItemSchema>;

export const roadmapScheduleConflictSchema = z
  .object({
    itemId: idSchema,
    kind: z.enum(["MILESTONE_TARGET", "COMMITTED_DATE", "DEPENDENCY_CYCLE"]),
    message: z.string(),
  })
  .strict();
export type RoadmapScheduleConflict = z.infer<typeof roadmapScheduleConflictSchema>;

export const roadmapScheduleSchema = z
  .object({
    roadmapId: idSchema,
    startDate: isoDateStringSchema,
    finishDate: isoDateStringSchema.nullable(),
    items: z.array(roadmapScheduleItemSchema),
    conflicts: z.array(roadmapScheduleConflictSchema),
    /** Driving chain to the project finish, deepest dependent first. */
    criticalPath: z.array(idSchema),
    capacityWarnings: z.array(z.string()),
    unestimatedItemIds: z.array(idSchema),
  })
  .strict();
export type RoadmapSchedule = z.infer<typeof roadmapScheduleSchema>;
