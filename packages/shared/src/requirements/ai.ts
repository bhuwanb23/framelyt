import { z } from "zod";
import { idSchema } from "../schemas.js";
import {
  acceptanceCriterionSchema,
  requirementOriginSchema,
  requirementPrioritySchema,
  requirementScopeSchema,
  requirementTypeSchema,
  verificationMethodSchema,
  requirementRiskLevelSchema,
  type RequirementDto,
} from "./core.js";

// Stage 3.8.4/3.8.5/3.8.7/3.8.8: structured AI outputs. All are previews:
// nothing persists until the user confirms through the apply endpoints.

const shortText = z.string().trim().min(1).max(300);
const longText = z.string().trim().min(1).max(4000);
const questionList = z.array(z.string().trim().min(1).max(500)).max(12);

// ---- 3.8.4 capture/import ----

export const extractedCandidateSchema = z
  .object({
    title: shortText,
    description: longText,
    reqType: requirementTypeSchema,
    priority: requirementPrioritySchema.optional(),
    origin: requirementOriginSchema,
    rationale: z.string().trim().max(4000).optional(),
    sourceExcerpt: z.string().trim().max(1000).optional(),
    openQuestions: questionList.optional(),
    /** Server-computed on preview: key of an existing requirement with the same title. */
    duplicateOfKey: z.string().optional(),
  })
  .strict();
export type ExtractedCandidate = z.infer<typeof extractedCandidateSchema>;

export const extractRequirementsOutputSchema = z
  .object({
    candidates: z.array(extractedCandidateSchema).max(30),
    questions: questionList,
  })
  .strict();
export type ExtractRequirementsOutput = z.infer<typeof extractRequirementsOutputSchema>;

export const requirementSourceKindSchema = z.enum([
  "DOCUMENT",
  "CONCEPT",
  "RESEARCH_SESSION",
  "CANVAS",
  "NOTES",
]);
export type RequirementSourceKind = z.infer<typeof requirementSourceKindSchema>;

export const extractPreviewInputSchema = z
  .object({
    sourceKind: requirementSourceKindSchema,
    sourceId: z.string().trim().min(1).max(200).optional(),
    text: z.string().trim().min(1).max(20000).optional(),
  })
  .strict()
  .refine((v) => v.sourceKind === "NOTES" || Boolean(v.sourceId), {
    message: "sourceId is required unless sourceKind is NOTES",
    path: ["sourceId"],
  })
  .refine((v) => v.sourceKind !== "NOTES" || Boolean(v.text), {
    message: "text is required when sourceKind is NOTES",
    path: ["text"],
  });
export type ExtractPreviewInput = z.infer<typeof extractPreviewInputSchema>;

// ---- 3.8.5 generation ----

export const criterionDraftSchema = z
  .object({
    format: z.enum(["GIVEN_WHEN_THEN", "CHECKLIST"]),
    text: z.string().trim().min(1).max(2000),
  })
  .strict();
export type CriterionDraft = z.infer<typeof criterionDraftSchema>;

export const generatedRequirementSchema = z
  .object({
    title: shortText,
    description: longText,
    reqType: requirementTypeSchema,
    priority: requirementPrioritySchema.optional(),
    rationale: z.string().trim().max(4000).optional(),
    acceptanceCriteria: z.array(criterionDraftSchema).max(10).optional(),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(12).optional(),
  })
  .strict();
export type GeneratedRequirement = z.infer<typeof generatedRequirementSchema>;

export const generateRequirementsOutputSchema = z
  .object({
    requirements: z.array(generatedRequirementSchema).max(20),
    openQuestions: questionList,
  })
  .strict();
export type GenerateRequirementsOutput = z.infer<typeof generateRequirementsOutputSchema>;

export const generateModeSchema = z.enum([
  "IDEA",
  "CONCEPT",
  "RESEARCH",
  "PRD",
  "DIAGRAM",
  "FEATURE_TEXT",
]);
export type GenerateMode = z.infer<typeof generateModeSchema>;

export const generatePreviewInputSchema = z
  .object({
    mode: generateModeSchema,
    sourceId: z.string().trim().min(1).max(200).optional(),
    focus: z.string().trim().min(1).max(2000),
  })
  .strict()
  .refine((v) => v.mode === "FEATURE_TEXT" || Boolean(v.sourceId), {
    message: "sourceId is required unless mode is FEATURE_TEXT",
    path: ["sourceId"],
  });
export type GeneratePreviewInput = z.infer<typeof generatePreviewInputSchema>;

// ---- 3.8.7 editor AI actions + 3.8.8 criteria generation ----

export const requirementReviseActionSchema = z.enum([
  "CLARIFY",
  "MAKE_TESTABLE",
  "GENERATE_CRITERIA",
  "EDGE_CASES",
  "IDENTIFY_ASSUMPTIONS",
  "SPLIT",
  "REWRITE_STORY",
]);
export type RequirementReviseAction = z.infer<typeof requirementReviseActionSchema>;

export const revisePreviewInputSchema = z
  .object({ action: requirementReviseActionSchema })
  .strict();
export type RevisePreviewInput = z.infer<typeof revisePreviewInputSchema>;

export const splitCandidateSchema = z
  .object({
    title: shortText,
    description: longText,
    rationale: z.string().trim().max(1000).optional(),
  })
  .strict();
export type SplitCandidate = z.infer<typeof splitCandidateSchema>;

export const reviseRequirementOutputSchema = z
  .object({
    revisedTitle: shortText.optional(),
    revisedDescription: longText.optional(),
    criteria: z.array(criterionDraftSchema).max(12).optional(),
    splitCandidates: z.array(splitCandidateSchema).max(6).optional(),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(12).optional(),
    notes: z.array(z.string().trim().min(1).max(500)).max(12),
  })
  .strict();
export type ReviseRequirementOutput = z.infer<typeof reviseRequirementOutputSchema>;

// ---- Bulk apply (shared by extract/generate/split flows) ----

export const bulkRequirementItemSchema = z
  .object({
    title: shortText,
    description: longText,
    reqType: requirementTypeSchema.optional(),
    priority: requirementPrioritySchema.optional(),
    scope: requirementScopeSchema.optional(),
    parentId: idSchema.nullable().optional(),
    rationale: z.string().trim().max(4000).optional(),
    businessObjective: z.string().trim().max(4000).optional(),
    targetUser: z.string().trim().max(300).optional(),
    riskLevel: requirementRiskLevelSchema.optional(),
    verificationMethod: verificationMethodSchema.optional(),
    openQuestions: questionList.optional(),
    origin: requirementOriginSchema.optional(),
    criteriaException: z.boolean().optional(),
    acceptanceCriteria: z
      .array(acceptanceCriterionSchema.omit({ id: true }).extend({ id: idSchema.optional() }))
      .max(50)
      .optional(),
    /** Evidence excerpt/location stamped onto a SourceReference row on create. */
    sourceExcerpt: z.string().trim().max(1000).optional(),
    sourceLocation: z.string().trim().max(300).optional(),
  })
  .strict();
export type BulkRequirementItem = z.infer<typeof bulkRequirementItemSchema>;

export const bulkCreateRequirementsInputSchema = z
  .object({
    requirements: z.array(bulkRequirementItemSchema).min(1).max(30),
  })
  .strict();
export type BulkCreateRequirementsInput = z.infer<typeof bulkCreateRequirementsInputSchema>;

export interface BulkCreateRequirementsResult {
  created: RequirementDto[];
  skippedTitles: string[];
}

// ---- 3.8.6 hierarchy ----

export interface RequirementHierarchyNode {
  requirement: RequirementDto;
  children: RequirementHierarchyNode[];
}
