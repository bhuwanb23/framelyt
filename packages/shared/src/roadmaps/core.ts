import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { roadmapPrioritizationSchema } from "./prioritization.js";
import { isoDateStringSchema } from "./scheduling.js";

// Stage 3.9.1/3.9.2: Roadmap domain contracts. Canonical identity lives on
// ProductEntity rows (types ROADMAP / ROADMAP_ITEM); payload extensions in
// product-brain.ts carry these fields. The Roadmap domain owns planning
// structures/items/milestones/releases/capacity assumptions; the Product
// Brain owns cross-domain identity and relationships.

export const roadmapPlanningHorizonSchema = z.enum(["QUARTER", "HALF_YEAR", "YEAR", "CUSTOM"]);
export type RoadmapPlanningHorizon = z.infer<typeof roadmapPlanningHorizonSchema>;

/** Stage 3.9.18 roadmap lifecycle (payload-carried; legacy rows read ACTIVE). */
export const roadmapLifecycleStatusSchema = z.enum([
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "ACTIVE",
  "SUPERSEDED",
  "ARCHIVED",
]);
export type RoadmapLifecycleStatus = z.infer<typeof roadmapLifecycleStatusSchema>;

/** Stage 3.9.20 branch lineage: where a roadmap copy came from. */
export const roadmapLineageSchema = z
  .object({
    sourceRoadmapId: idSchema,
    sourceScenarioId: idSchema.nullable().optional(),
    branchName: z.string().trim().min(1).max(200),
  })
  .strict();
export type RoadmapLineage = z.infer<typeof roadmapLineageSchema>;

export const roadmapItemTypeSchema = z.enum([
  "INITIATIVE",
  "FEATURE",
  "MILESTONE",
  "RELEASE",
  "DELIVERABLE",
]);
export type RoadmapItemType = z.infer<typeof roadmapItemTypeSchema>;

/** Blueprint §6 planning states (item lifecycle, payload-carried). */
export const roadmapItemStatusSchema = z.enum([
  "PROPOSED",
  "PLANNED",
  "IN_PROGRESS",
  "BLOCKED",
  "COMPLETED",
  "CANCELLED",
]);
export type RoadmapItemStatus = z.infer<typeof roadmapItemStatusSchema>;

/** Validated estimate units (§6/§15): never mix points with time implicitly. */
export const estimateUnitSchema = z.enum(["HOURS", "PERSON_DAYS", "DAYS"]);
export type EstimateUnit = z.infer<typeof estimateUnitSchema>;

/** Confidence in a milestone/release date (§12: target ≠ committed). */
export const dateConfidenceSchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type DateConfidence = z.infer<typeof dateConfidenceSchema>;

export const nowNextLaterSchema = z.enum(["NOW", "NEXT", "LATER"]);
export type NowNextLater = z.infer<typeof nowNextLaterSchema>;

export const readinessCriterionSchema = z
  .object({
    id: idSchema,
    text: z.string().trim().min(1).max(500),
    done: z.boolean(),
  })
  .strict();
export type ReadinessCriterion = z.infer<typeof readinessCriterionSchema>;

// ---- DTOs ----

const dtoBase = {
  workspaceId: idSchema,
  projectId: idSchema,
  entityStatus: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
  version: z.number().int().min(1),
  createdBy: idSchema,
  updatedBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
};

export const roadmapDtoSchema = z
  .object({
    id: idSchema,
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(4000).nullable(),
    planningHorizon: roadmapPlanningHorizonSchema.nullable(),
    lifecycleStatus: roadmapLifecycleStatusSchema,
    lineage: roadmapLineageSchema.nullable(),
    ownerId: idSchema.nullable(),
    templateKey: z.string().trim().max(80).nullable(),
    ...dtoBase,
  })
  .strict();
export type RoadmapDto = z.infer<typeof roadmapDtoSchema>;

/**
 * Stage 3.9.16: roadmap item → task reference contract. Task
 * Management is its own (future) feature; 3.9 only freezes the stable
 * reference shape so items can point at internal/external tasks
 * without a duplicated execution system.
 */
export const roadmapTaskRefSchema = z
  .object({
    provider: z.enum(["internal", "external"]),
    externalId: z.string().trim().min(1).max(200),
    title: z.string().trim().max(300).optional(),
    url: z.string().trim().max(1000).optional(),
  })
  .strict();
export type RoadmapTaskRef = z.infer<typeof roadmapTaskRefSchema>;

export const roadmapItemDtoSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    parentId: idSchema.nullable(),
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(4000).nullable(),
    itemType: roadmapItemTypeSchema,
    planningStatus: roadmapItemStatusSchema,
    priority: z.number().min(0).max(10000).nullable(),
    startDate: timestampSchema.nullable(),
    endDate: timestampSchema.nullable(),
    estimateValue: z.number().min(0).max(100000).nullable(),
    estimateUnit: estimateUnitSchema.nullable(),
    ownerId: idSchema.nullable(),
    nowNextLater: nowNextLaterSchema.nullable(),
    targetDate: timestampSchema.nullable(),
    committedDate: timestampSchema.nullable(),
    dateConfidence: dateConfidenceSchema.nullable(),
    dateApproved: z.boolean(),
    readinessCriteria: z.array(readinessCriterionSchema).max(50),
    prioritization: roadmapPrioritizationSchema.nullable(),
    /** Task references (3.9.16 contract; empty when none recorded). */
    taskRefs: z.array(roadmapTaskRefSchema).max(50),
    /** Derived from Relationship rows (Wave D writes; read view from Wave A is []). */
    dependencyIds: z.array(idSchema).max(500),
    /** Derived requirement links (Wave C); empty until linked. */
    requirementIds: z.array(idSchema).max(500),
    /** Derived goal links (CONTRIBUTES_TO relationships, Wave C). */
    goalIds: z.array(idSchema).max(500),
    ...dtoBase,
  })
  .strict();
export type RoadmapItemDto = z.infer<typeof roadmapItemDtoSchema>;

export const roadmapHierarchyNodeSchema: z.ZodType<unknown> = z.lazy(() =>
  z
    .object({
      item: roadmapItemDtoSchema,
      children: z.array(roadmapHierarchyNodeSchema),
    })
    .strict(),
);
export type RoadmapHierarchyNode = {
  item: RoadmapItemDto;
  children: RoadmapHierarchyNode[];
};

// ---- Inputs ----

export const createRoadmapInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(4000).optional(),
    planningHorizon: roadmapPlanningHorizonSchema.optional(),
    ownerId: idSchema.nullable().optional(),
    // Generation provenance (3.9.5 apply path); absent for manual creation.
    assumptions: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    risks: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    missingInputs: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    hypothetical: z.boolean().optional(),
    lineage: roadmapLineageSchema.optional(),
  })
  .strict();
export type CreateRoadmapInput = z.infer<typeof createRoadmapInputSchema>;

export const updateRoadmapInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    planningHorizon: roadmapPlanningHorizonSchema.nullable().optional(),
    ownerId: idSchema.nullable().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateRoadmapInput = z.infer<typeof updateRoadmapInputSchema>;

export const createRoadmapItemInputSchema = z
  .object({
    roadmapId: idSchema,
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(4000).optional(),
    itemType: roadmapItemTypeSchema,
    parentId: idSchema.nullable().optional(),
    priority: z.number().min(0).max(10000).optional(),
    startDate: timestampSchema.optional(),
    endDate: timestampSchema.optional(),
    estimateValue: z.number().min(0).max(100000).optional(),
    estimateUnit: estimateUnitSchema.optional(),
    ownerId: idSchema.nullable().optional(),
    nowNextLater: nowNextLaterSchema.optional(),
    targetDate: timestampSchema.optional(),
    committedDate: timestampSchema.optional(),
    dateConfidence: dateConfidenceSchema.optional(),
    prioritization: roadmapPrioritizationSchema.optional(),
    taskRefs: z.array(roadmapTaskRefSchema).max(50).optional(),
  })
  .strict();
export type CreateRoadmapItemInput = z.infer<typeof createRoadmapItemInputSchema>;

export const updateRoadmapItemInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    parentId: idSchema.nullable().optional(),
    planningStatus: roadmapItemStatusSchema.optional(),
    priority: z.number().min(0).max(10000).nullable().optional(),
    startDate: timestampSchema.nullable().optional(),
    endDate: timestampSchema.nullable().optional(),
    estimateValue: z.number().min(0).max(100000).nullable().optional(),
    estimateUnit: estimateUnitSchema.nullable().optional(),
    ownerId: idSchema.nullable().optional(),
    nowNextLater: nowNextLaterSchema.nullable().optional(),
    targetDate: timestampSchema.nullable().optional(),
    committedDate: timestampSchema.nullable().optional(),
    dateConfidence: dateConfidenceSchema.nullable().optional(),
    dateApproved: z.boolean().optional(),
    readinessCriteria: z.array(readinessCriterionSchema).max(50).optional(),
    prioritization: roadmapPrioritizationSchema.nullable().optional(),
    taskRefs: z.array(roadmapTaskRefSchema).max(50).nullable().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateRoadmapItemInput = z.infer<typeof updateRoadmapItemInputSchema>;

export const roadmapListQuerySchema = z
  .object({
    search: z.string().trim().max(200).optional(),
  })
  .strict();
export type RoadmapListQuery = z.infer<typeof roadmapListQuerySchema>;

// ---- Scenario contracts (stub defined in 3.9.1; implemented in 3.9.13) ----
// A scenario clones baseline assumptions + a computed snapshot and
// recalculates through the 3.9.12 engine on an in-memory clone. The
// canonical roadmap is never mutated by simulation; adoption copies
// into a NEW roadmap. Results are conditional on assumptions.

export const roadmapScenarioAssumptionsSchema = z
  .object({
    startDate: isoDateStringSchema.optional(),
    hoursPerDay: z.number().min(1).max(24).optional(),
    holidays: z.array(isoDateStringSchema).max(366).optional(),
    capacityPlanId: idSchema.optional(),
    capacityChangePercent: z.number().min(-90).max(200).optional(),
    excludeItemIds: z.array(idSchema).max(500).default([]),
    delays: z
      .array(
        z
          .object({
            itemId: idSchema,
            extraWorkingDays: z.number().int().min(0).max(10000),
          })
          .strict(),
      )
      .max(500)
      .default([]),
    milestoneTargetOverrides: z
      .array(
        z
          .object({
            itemId: idSchema,
            targetDate: isoDateStringSchema,
          })
          .strict(),
      )
      .max(200)
      .default([]),
    addedItems: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(300),
            itemType: roadmapItemTypeSchema,
            estimateValue: z.number().min(0).max(100000).optional(),
            estimateUnit: estimateUnitSchema.optional(),
            parentTitle: z.string().trim().min(1).max(300).optional(),
          })
          .strict(),
      )
      .max(20)
      .default([]),
  })
  .strict();
export type RoadmapScenarioAssumptions = z.infer<typeof roadmapScenarioAssumptionsSchema>;

export const roadmapScenarioSummarySchema = z
  .object({
    /** Scenario-schedule finish date after applying assumptions. */
    finishDate: isoDateStringSchema.nullable(),
    itemCount: z.number().int().min(0),
    delayedMilestoneCount: z.number().int().min(0),
  })
  .strict();
export type RoadmapScenarioSummary = z.infer<typeof roadmapScenarioSummarySchema>;

export const roadmapScenarioDtoSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).nullable(),
    status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
    assumptions: roadmapScenarioAssumptionsSchema,
    summary: roadmapScenarioSummarySchema.nullable(),
    createdBy: idSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapScenarioDto = z.infer<typeof roadmapScenarioDtoSchema>;

export const createRoadmapScenarioInputSchema = z
  .object({
    // roadmapId comes from the route (roadmaps/:id/scenarios), not the body.
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).optional(),
    assumptions: roadmapScenarioAssumptionsSchema.optional(),
  })
  .strict();
export type CreateRoadmapScenarioInput = z.infer<typeof createRoadmapScenarioInputSchema>;
