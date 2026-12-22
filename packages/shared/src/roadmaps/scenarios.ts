import { z } from "zod";
import { idSchema } from "../schemas.js";
import { isoDateStringSchema, roadmapScheduleSchema } from "./scheduling.js";
import { roadmapScenarioAssumptionsSchema } from "./core.js";

/**
 * Stage 3.9.13 simulation contracts. Simulate is a pure what-if over an
 * in-memory clone of the baseline; deltas compare baseline vs scenario
 * schedules from the same 3.9.12 engine. Explain output is AI narration
 * over computed deltas only (server appends the conditional-results
 * disclaimer) — the model never originates dates.
 */
export const simulateRoadmapScenarioInputSchema = z
  .object({
    assumptions: roadmapScenarioAssumptionsSchema.default({}),
    startDate: isoDateStringSchema.optional(),
    hoursPerDay: z.number().min(1).max(24).optional(),
    holidays: z.array(isoDateStringSchema).max(366).optional(),
  })
  .strict();
export type SimulateRoadmapScenarioInput = z.infer<typeof simulateRoadmapScenarioInputSchema>;

export const roadmapScenarioDelayedMilestoneSchema = z
  .object({
    itemId: idSchema,
    title: z.string(),
    baselineFinish: isoDateStringSchema.nullable(),
    scenarioFinish: isoDateStringSchema.nullable(),
    shiftWorkingDays: z.number().int(),
  })
  .strict();

export const roadmapScenarioDeltasSchema = z
  .object({
    baselineFinish: isoDateStringSchema.nullable(),
    scenarioFinish: isoDateStringSchema.nullable(),
    finishShiftWorkingDays: z.number().int(),
    delayedMilestones: z.array(roadmapScenarioDelayedMilestoneSchema),
    delayedItemIds: z.array(idSchema),
    affectedDependencyCount: z.number().int().min(0),
    criticalPathChanged: z.boolean(),
  })
  .strict();
export type RoadmapScenarioDeltas = z.infer<typeof roadmapScenarioDeltasSchema>;

export const simulateRoadmapScenarioOutputSchema = z
  .object({
    baseline: roadmapScheduleSchema,
    scenario: roadmapScheduleSchema,
    deltas: roadmapScenarioDeltasSchema,
  })
  .strict();
export type SimulateRoadmapScenarioOutput = z.infer<typeof simulateRoadmapScenarioOutputSchema>;

export const updateRoadmapScenarioInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
    assumptions: roadmapScenarioAssumptionsSchema.optional(),
  })
  .strict();
export type UpdateRoadmapScenarioInput = z.infer<typeof updateRoadmapScenarioInputSchema>;

export const adoptRoadmapScenarioInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type AdoptRoadmapScenarioInput = z.infer<typeof adoptRoadmapScenarioInputSchema>;

export const roadmapScenarioExplanationSchema = z
  .object({
    summary: z.string().trim().min(1).max(2000),
    tradeoffs: z.array(z.string().trim().min(1).max(500)).max(10),
    risks: z.array(z.string().trim().min(1).max(500)).max(10),
  })
  .strict();
export type RoadmapScenarioExplanation = z.infer<typeof roadmapScenarioExplanationSchema>;
