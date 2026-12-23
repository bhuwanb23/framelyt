import { z } from "zod";
import { idSchema } from "../schemas.js";
import {
  estimateUnitSchema,
  nowNextLaterSchema,
  roadmapItemStatusSchema,
  roadmapItemTypeSchema,
} from "./core.js";
import { isoDateStringSchema } from "./scheduling.js";
import { roadmapScenarioAssumptionsSchema } from "./core.js";

/**
 * Stage 3.9.15: roadmap agent operations contracts. Agents act through
 * a fixed tool registry over the existing roadmap services (caller
 * userId, same permission checks). `roadmap.propose_update` is the
 * safety gate: it computes a field-level diff and writes NOTHING —
 * applying a proposal is always an explicit human/tool action.
 */

export const roadmapAgentToolSchema = z.enum([
  "roadmap.read",
  "roadmap.create_draft",
  "roadmap.add_item",
  "roadmap.propose_update",
  "roadmap.analyze_dependencies",
  "roadmap.calculate_schedule",
  "roadmap.simulate",
  "roadmap.compare_scenarios",
  "roadmap.analyze_risks",
  "roadmap.request_review",
]);
export type RoadmapAgentTool = z.infer<typeof roadmapAgentToolSchema>;

export const roadmapAgentReadInputSchema = z
  .object({ includeItems: z.boolean().optional() })
  .strict();
export type RoadmapAgentReadInput = z.infer<typeof roadmapAgentReadInputSchema>;

export const roadmapAgentCreateDraftInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).optional(),
  })
  .strict();
export type RoadmapAgentCreateDraftInput = z.infer<typeof roadmapAgentCreateDraftInputSchema>;

export const roadmapAgentAddItemInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    itemType: roadmapItemTypeSchema,
    parentId: idSchema.nullable().optional(),
    estimateValue: z.number().min(0).max(100000).optional(),
    estimateUnit: estimateUnitSchema.optional(),
    startDate: isoDateStringSchema.optional(),
    endDate: isoDateStringSchema.optional(),
    nowNextLater: nowNextLaterSchema.optional(),
  })
  .strict();
export type RoadmapAgentAddItemInput = z.infer<typeof roadmapAgentAddItemInputSchema>;

export const roadmapAgentProposeUpdateInputSchema = z
  .object({
    updates: z
      .array(
        z
          .object({
            itemId: idSchema,
            fields: z
              .object({
                title: z.string().trim().min(1).max(300).optional(),
                planningStatus: roadmapItemStatusSchema.optional(),
                priority: z.number().min(0).max(10000).optional(),
                estimateValue: z.number().min(0).max(100000).optional(),
                estimateUnit: estimateUnitSchema.optional(),
                ownerId: idSchema.nullable().optional(),
                nowNextLater: nowNextLaterSchema.optional(),
                startDate: isoDateStringSchema.optional(),
                endDate: isoDateStringSchema.optional(),
              })
              .strict(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();
export type RoadmapAgentProposeUpdateInput = z.infer<typeof roadmapAgentProposeUpdateInputSchema>;

export const roadmapAgentFieldChangeSchema = z
  .object({
    from: z.unknown(),
    to: z.unknown(),
  })
  .strict();
export type RoadmapAgentFieldChange = z.infer<typeof roadmapAgentFieldChangeSchema>;

export const roadmapAgentProposedItemSchema = z
  .object({
    itemId: idSchema,
    changes: z.record(roadmapAgentFieldChangeSchema),
  })
  .strict();
export type RoadmapAgentProposedItem = z.infer<typeof roadmapAgentProposedItemSchema>;

export const roadmapAgentProposeUpdateOutputSchema = z
  .object({
    roadmapId: idSchema,
    proposed: z.array(roadmapAgentProposedItemSchema),
    applied: z.literal(false),
  })
  .strict();
export type RoadmapAgentProposeUpdateOutput = z.infer<typeof roadmapAgentProposeUpdateOutputSchema>;

export const roadmapAgentAnalyzeDependenciesInputSchema = z.object({}).strict();

export const roadmapAgentCalculateScheduleInputSchema = z
  .object({
    startDate: isoDateStringSchema.optional(),
    hoursPerDay: z.number().min(1).max(24).optional(),
    holidays: z.array(isoDateStringSchema).max(366).optional(),
    capacityPlanId: idSchema.optional(),
  })
  .strict();
export type RoadmapAgentCalculateScheduleInput = z.infer<
  typeof roadmapAgentCalculateScheduleInputSchema
>;

export const roadmapAgentSimulateInputSchema = z
  .object({
    assumptions: roadmapScenarioAssumptionsSchema.optional(),
  })
  .strict();
export type RoadmapAgentSimulateInput = z.infer<typeof roadmapAgentSimulateInputSchema>;

export const roadmapAgentCompareScenariosInputSchema = z
  .object({
    scenarioAId: idSchema,
    scenarioBId: idSchema,
  })
  .strict();
export type RoadmapAgentCompareScenariosInput = z.infer<
  typeof roadmapAgentCompareScenariosInputSchema
>;

export const roadmapAgentCompareScenariosOutputSchema = z.object({
  roadmapId: idSchema,
  a: z.object({
    id: idSchema,
    name: z.string(),
    finishDate: z.string().nullable(),
    itemCount: z.number().nullable(),
    delayedMilestoneCount: z.number().nullable(),
  }),
  b: z.object({
    id: idSchema,
    name: z.string(),
    finishDate: z.string().nullable(),
    itemCount: z.number().nullable(),
    delayedMilestoneCount: z.number().nullable(),
  }),
  /** Working days from A's finish to B's finish (negative = B earlier). */
  finishShiftWorkingDays: z.number().nullable(),
});
export type RoadmapAgentCompareScenariosOutput = z.infer<
  typeof roadmapAgentCompareScenariosOutputSchema
>;

export const roadmapAgentAnalyzeRisksInputSchema = z
  .object({ capacityPlanId: idSchema.optional() })
  .strict();
export type RoadmapAgentAnalyzeRisksInput = z.infer<typeof roadmapAgentAnalyzeRisksInputSchema>;

export const roadmapAgentRequestReviewInputSchema = z
  .object({ note: z.string().trim().max(1000).optional() })
  .strict();
export type RoadmapAgentRequestReviewInput = z.infer<typeof roadmapAgentRequestReviewInputSchema>;

export const roadmapAgentRequestReviewOutputSchema = z
  .object({
    roadmapId: idSchema,
    status: z.literal("REQUESTED"),
    requestedBy: idSchema,
    note: z.string().nullable(),
  })
  .strict();
export type RoadmapAgentRequestReviewOutput = z.infer<typeof roadmapAgentRequestReviewOutputSchema>;

export const roadmapAgentRunInputSchema = z
  .object({
    tool: roadmapAgentToolSchema,
    input: z.record(z.unknown()).default({}),
  })
  .strict();
export type RoadmapAgentRunInput = z.infer<typeof roadmapAgentRunInputSchema>;

export const roadmapAgentRunOutputSchema = z
  .object({
    tool: roadmapAgentToolSchema,
    result: z.unknown(),
  })
  .strict();
export type RoadmapAgentRunOutput = z.infer<typeof roadmapAgentRunOutputSchema>;

export const roadmapAgentPlanInputSchema = z
  .object({
    prompt: z.string().trim().min(1).max(2000),
  })
  .strict();
export type RoadmapAgentPlanInput = z.infer<typeof roadmapAgentPlanInputSchema>;

export const roadmapAgentPlannedCallSchema = z
  .object({
    tool: roadmapAgentToolSchema,
    input: z.record(z.unknown()),
    rationale: z.string().max(500).optional(),
  })
  .strict();
export type RoadmapAgentPlannedCall = z.infer<typeof roadmapAgentPlannedCallSchema>;

export const roadmapAgentPlanOutputSchema = z
  .object({
    roadmapId: idSchema,
    calls: z.array(roadmapAgentPlannedCallSchema).max(10),
    executed: z.literal(false),
  })
  .strict();
export type RoadmapAgentPlanOutput = z.infer<typeof roadmapAgentPlanOutputSchema>;
