import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import {
  estimateUnitSchema,
  nowNextLaterSchema,
  roadmapItemTypeSchema,
  roadmapPlanningHorizonSchema,
} from "./core.js";

// Stage 3.9.4: roadmap creation — templates, from-requirements, import.
// Stage 3.9.5: AI roadmap generation preview (missing-input honesty rules
// are enforced server-side in the API service, not trusted to the model).

export const roadmapTemplateKeySchema = z.enum([
  "NOW_NEXT_LATER",
  "QUARTERLY",
  "MVP",
  "RELEASE",
  "GOAL_BASED",
  "FEATURE",
  "TECHNOLOGY",
  "EXPERIMENT",
  "PRODUCT_LAUNCH",
]);
export type RoadmapTemplateKey = z.infer<typeof roadmapTemplateKeySchema>;

export const roadmapTemplateItemSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    itemType: roadmapItemTypeSchema,
    description: z.string().trim().max(1000).optional(),
    nowNextLater: nowNextLaterSchema.optional(),
    /** Index into the definition items array; null/absent = top level. */
    parentIndex: z.number().int().min(0).max(49).nullable().optional(),
  })
  .strict();
export type RoadmapTemplateItem = z.infer<typeof roadmapTemplateItemSchema>;

export const roadmapTemplateDefinitionSchema = z
  .object({
    planningHorizon: roadmapPlanningHorizonSchema.optional(),
    items: z.array(roadmapTemplateItemSchema).min(1).max(50),
  })
  .strict();
export type RoadmapTemplateDefinition = z.infer<typeof roadmapTemplateDefinitionSchema>;

export const applyRoadmapTemplateInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    templateKey: roadmapTemplateKeySchema.optional(),
    templateId: idSchema.optional(),
    description: z.string().trim().max(4000).optional(),
  })
  .strict()
  .refine((v) => (v.templateKey ? 1 : 0) + (v.templateId ? 1 : 0) === 1, {
    message: "Provide exactly one of templateKey or templateId",
  });
export type ApplyRoadmapTemplateInput = z.infer<typeof applyRoadmapTemplateInputSchema>;

export const createRoadmapTemplateInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    definition: roadmapTemplateDefinitionSchema,
  })
  .strict();
export type CreateRoadmapTemplateInput = z.infer<typeof createRoadmapTemplateInputSchema>;

export const roadmapTemplateDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    workspaceId: idSchema,
    name: z.string().trim().min(1).max(200),
    definition: roadmapTemplateDefinitionSchema,
    createdById: idSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapTemplateDto = z.infer<typeof roadmapTemplateDtoSchema>;

export const createRoadmapFromRequirementsInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    requirementIds: z.array(idSchema).max(200).optional(),
    groupBy: z.enum(["SINGLE", "REQTYPE"]).optional(),
  })
  .strict();
export type CreateRoadmapFromRequirementsInput = z.infer<
  typeof createRoadmapFromRequirementsInputSchema
>;

export const duplicateRoadmapInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type DuplicateRoadmapInput = z.infer<typeof duplicateRoadmapInputSchema>;

export const importRoadmapItemsInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(300),
            itemType: roadmapItemTypeSchema.optional(),
            parentTitle: z.string().trim().max(300).optional(),
            description: z.string().trim().max(4000).optional(),
            estimateValue: z.number().min(0).max(100000).optional(),
            estimateUnit: estimateUnitSchema.optional(),
            nowNextLater: nowNextLaterSchema.optional(),
            startDate: timestampSchema.optional(),
            endDate: timestampSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
export type ImportRoadmapItemsInput = z.infer<typeof importRoadmapItemsInputSchema>;

// ---- AI generation (3.9.5) ----

export const generateRoadmapPreviewInputSchema = z
  .object({
    prompt: z.string().trim().min(1).max(2000),
    title: z.string().trim().min(1).max(300).optional(),
    horizonWeeks: z.number().int().min(1).max(52).optional(),
  })
  .strict();
export type GenerateRoadmapPreviewInput = z.infer<typeof generateRoadmapPreviewInputSchema>;

export const roadmapGeneratedItemSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    itemType: roadmapItemTypeSchema,
    description: z.string().trim().max(4000).optional(),
    parentTitle: z.string().trim().max(300).nullable().optional(),
    estimateValue: z.number().min(0).max(100000).nullable().optional(),
    estimateUnit: estimateUnitSchema.nullable().optional(),
    nowNextLater: nowNextLaterSchema.nullable().optional(),
    requirementKeys: z.array(z.string().trim().max(24)).max(10).optional(),
  })
  .strict();
export type RoadmapGeneratedItem = z.infer<typeof roadmapGeneratedItemSchema>;

export const roadmapGeneratedMilestoneSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    targetDate: timestampSchema.nullable().optional(),
  })
  .strict();
export type RoadmapGeneratedMilestone = z.infer<typeof roadmapGeneratedMilestoneSchema>;

export const roadmapGenerateOutputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    hypothetical: z.boolean(),
    scheduled: z.boolean(),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(20),
    risks: z.array(z.string().trim().min(1).max(500)).max(20),
    missingInputs: z.array(z.string().trim().min(1).max(500)).max(20),
    items: z.array(roadmapGeneratedItemSchema).min(1).max(60),
    milestones: z.array(roadmapGeneratedMilestoneSchema).max(20),
  })
  .strict();
export type RoadmapGenerateOutput = z.infer<typeof roadmapGenerateOutputSchema>;

export const applyRoadmapPreviewInputSchema = z
  .object({
    preview: roadmapGenerateOutputSchema,
  })
  .strict();
export type ApplyRoadmapPreviewInput = z.infer<typeof applyRoadmapPreviewInputSchema>;
