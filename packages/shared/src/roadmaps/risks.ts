import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { isoDateStringSchema } from "./scheduling.js";

/**
 * Stage 3.9.14 risk intelligence contracts. Detection is deterministic
 * (pure engine over items/edges/links/schedule/capacity signals);
 * review status + ownership persist on RoadmapRisk rows keyed by a
 * stable riskKey so re-detection is idempotent and history survives.
 */
export const roadmapRiskCategorySchema = z.enum([
  "DEPENDENCY_BOTTLENECK",
  "CAPACITY_OVERLOAD",
  "UNESTIMATED_WORK",
  "UNCLEAR_REQUIREMENT",
  "UNJUSTIFIED_SCOPE",
  "SCHEDULE_CONFLICT",
  "MISSING_OWNERSHIP",
  "EXTERNAL_BLOCKER",
  "UNVALIDATED_ASSUMPTION",
  // Stage 3.9.17: link predates the requirement's latest change.
  "STALE_LINK",
]);
export type RoadmapRiskCategory = z.infer<typeof roadmapRiskCategorySchema>;

export const roadmapRiskSeveritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);
export type RoadmapRiskSeverity = z.infer<typeof roadmapRiskSeveritySchema>;

export const roadmapRiskStatusSchema = z.enum(["OPEN", "ACKNOWLEDGED", "MITIGATED", "ACCEPTED"]);
export type RoadmapRiskStatus = z.infer<typeof roadmapRiskStatusSchema>;

export const roadmapRiskDtoSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    riskKey: z.string(),
    category: roadmapRiskCategorySchema,
    severity: roadmapRiskSeveritySchema,
    title: z.string(),
    message: z.string(),
    evidenceItemIds: z.array(idSchema),
    evidenceRequirementIds: z.array(idSchema),
    mitigation: z.string().nullable(),
    ownerId: idSchema.nullable(),
    status: roadmapRiskStatusSchema,
    occurrenceCount: z.number().int().min(1),
    firstSeenAt: timestampSchema,
    lastSeenAt: timestampSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapRiskDto = z.infer<typeof roadmapRiskDtoSchema>;

export const detectRoadmapRisksInputSchema = z
  .object({
    startDate: isoDateStringSchema.optional(),
    capacityPlanId: idSchema.optional(),
  })
  .strict();
export type DetectRoadmapRisksInput = z.infer<typeof detectRoadmapRisksInputSchema>;

export const updateRoadmapRiskInputSchema = z
  .object({
    status: roadmapRiskStatusSchema.optional(),
    ownerId: idSchema.nullable().optional(),
    mitigation: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();
export type UpdateRoadmapRiskInput = z.infer<typeof updateRoadmapRiskInputSchema>;
