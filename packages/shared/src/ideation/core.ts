import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.7 AI Ideation & Innovation Studio — domain core contracts.
 *
 * An idea is a first-class product entity (blueprint §3). Raw ideas are
 * captured, clarified, explored into structured concepts, challenged,
 * compared, validated, and finally converted into existing artifacts
 * (documents, requirements, roadmap candidates). The studio helps users
 * decide better; it never auto-declares an idea good or bad.
 */

/** Idea lifecycle (3.7.2): RAW → EXPLORING → STRUCTURED → UNDER_REVIEW → VALIDATING → SELECTED/REJECTED → ARCHIVED. */
export const ideaStatusSchema = z.enum([
  "RAW",
  "EXPLORING",
  "STRUCTURED",
  "UNDER_REVIEW",
  "VALIDATING",
  "SELECTED",
  "REJECTED",
  "ARCHIVED",
]);
export type IdeaStatus = z.infer<typeof ideaStatusSchema>;

/** Legal status transitions; SELECTED/REJECTED are reachable via decisions (3.7.17) or explicit updates. */
export const IDEA_STATUS_TRANSITIONS: Record<IdeaStatus, IdeaStatus[]> = {
  RAW: ["EXPLORING", "STRUCTURED", "ARCHIVED"],
  EXPLORING: ["STRUCTURED", "RAW", "ARCHIVED"],
  STRUCTURED: ["UNDER_REVIEW", "VALIDATING", "ARCHIVED"],
  UNDER_REVIEW: ["VALIDATING", "STRUCTURED", "SELECTED", "REJECTED", "ARCHIVED"],
  VALIDATING: ["UNDER_REVIEW", "SELECTED", "REJECTED", "ARCHIVED"],
  SELECTED: ["ARCHIVED"],
  REJECTED: ["ARCHIVED"],
  ARCHIVED: [],
};

export const conceptStatusSchema = z.enum([
  "DRAFT",
  "DEVELOPING",
  "UNDER_REVIEW",
  "VALIDATING",
  "SELECTED",
  "REJECTED",
  "ARCHIVED",
]);
export type ConceptStatus = z.infer<typeof conceptStatusSchema>;

/** Legal concept transitions (3.7.7); SELECTED/REJECTED also via decisions (3.7.17). */
export const CONCEPT_STATUS_TRANSITIONS: Record<ConceptStatus, ConceptStatus[]> = {
  DRAFT: ["DEVELOPING", "ARCHIVED"],
  DEVELOPING: ["UNDER_REVIEW", "ARCHIVED"],
  UNDER_REVIEW: ["VALIDATING", "DEVELOPING", "SELECTED", "REJECTED", "ARCHIVED"],
  VALIDATING: ["UNDER_REVIEW", "SELECTED", "REJECTED", "ARCHIVED"],
  SELECTED: ["ARCHIVED"],
  REJECTED: ["ARCHIVED"],
  ARCHIVED: [],
};

export const branchStatusSchema = z.enum(["ACTIVE", "MERGED", "ARCHIVED"]);
export type BranchStatus = z.infer<typeof branchStatusSchema>;

export const variantStatusSchema = z.enum(["DRAFT", "PROMOTED", "ARCHIVED"]);
export type VariantStatus = z.infer<typeof variantStatusSchema>;

/** One clarification question + the user's answer (3.7.4). Answers are user-authored, never AI-written on their behalf. */
export const ideaClarificationSchema = z
  .object({
    question: z.string().trim().min(1).max(480),
    answer: z.string().trim().max(2000).default(""),
  })
  .strict();
export type IdeaClarification = z.infer<typeof ideaClarificationSchema>;

/** Evidence reference attached to a concept (3.7.15). Deterministic links; stale targets surface, never silently drop. */
export const conceptEvidenceRefSchema = z
  .object({
    kind: z.enum(["ENTITY", "FINDING", "SOURCE", "ARTIFACT", "CANVAS"]),
    refId: idSchema,
    label: z.string().trim().min(1).max(240),
    note: z.string().trim().max(480).optional(),
    /** Server-stamped at attach time; baseline for deterministic stale detection (3.7.15). */
    attachedAt: timestampSchema.optional(),
  })
  .strict();
export type ConceptEvidenceRef = z.infer<typeof conceptEvidenceRefSchema>;

export const ideaSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    title: z.string().min(1).max(200),
    rawDescription: z.string().max(8000),
    problemArea: z.string().max(480).nullable(),
    targetAudience: z.string().max(480).nullable(),
    constraints: z.array(z.string().trim().min(1).max(240)).max(24),
    clarifications: z.array(ideaClarificationSchema).max(24),
    status: ideaStatusSchema,
    version: z.number().int().min(1),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type Idea = z.infer<typeof ideaSchema>;

export const createIdeaInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    rawDescription: z.string().trim().min(1).max(8000),
    problemArea: z.string().trim().max(480).optional(),
    targetAudience: z.string().trim().max(480).optional(),
    constraints: z.array(z.string().trim().min(1).max(240)).max(24).default([]),
  })
  .strict();
export type CreateIdeaInput = z.infer<typeof createIdeaInputSchema>;

export const updateIdeaInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    rawDescription: z.string().trim().min(1).max(8000).optional(),
    problemArea: z.string().trim().max(480).nullable().optional(),
    targetAudience: z.string().trim().max(480).nullable().optional(),
    constraints: z.array(z.string().trim().min(1).max(240)).max(24).optional(),
    clarifications: z.array(ideaClarificationSchema).max(24).optional(),
    status: ideaStatusSchema.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateIdeaInput = z.infer<typeof updateIdeaInputSchema>;

export const conceptSchema = z
  .object({
    id: idSchema,
    ideaId: idSchema,
    projectId: idSchema,
    branchId: idSchema.nullable(),
    title: z.string().min(1).max(200),
    problem: z.string().max(4000),
    targetUsers: z.string().max(2000),
    solution: z.string().max(6000),
    valueProposition: z.string().max(2000),
    capabilities: z.array(z.string().trim().min(1).max(240)).max(24),
    differentiation: z.string().max(2000),
    evidence: z.array(conceptEvidenceRefSchema).max(60),
    risks: z.array(z.string().trim().min(1).max(480)).max(24),
    openQuestions: z.array(z.string().trim().min(1).max(480)).max(24),
    status: conceptStatusSchema,
    version: z.number().int().min(1),
    /** Set when converted (3.7.16): artifact produced from this concept. */
    convertedArtifactId: idSchema.nullable(),
    canvasArtifactId: idSchema.nullable(),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type Concept = z.infer<typeof conceptSchema>;

export const conceptDraftSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    problem: z.string().trim().min(1).max(4000),
    targetUsers: z.string().trim().max(2000).default(""),
    solution: z.string().trim().min(1).max(6000),
    valueProposition: z.string().trim().max(2000).default(""),
    capabilities: z.array(z.string().trim().min(1).max(240)).max(24).default([]),
    differentiation: z.string().trim().max(2000).default(""),
    risks: z.array(z.string().trim().min(1).max(480)).max(24).default([]),
    openQuestions: z.array(z.string().trim().min(1).max(480)).max(24).default([]),
  })
  .strict();
export type ConceptDraft = z.infer<typeof conceptDraftSchema>;

export const createConceptInputSchema = z
  .object({
    branchId: idSchema.optional(),
    draft: conceptDraftSchema,
  })
  .strict();
export type CreateConceptInput = z.infer<typeof createConceptInputSchema>;

/** Apply step for brainstorm/explore selections (3.7.6): create several concepts at once; server dedupes by title. */
export const bulkCreateConceptsInputSchema = z
  .object({
    branchId: idSchema.optional(),
    drafts: z.array(conceptDraftSchema).min(1).max(6),
  })
  .strict();
export type BulkCreateConceptsInput = z.infer<typeof bulkCreateConceptsInputSchema>;

export const updateConceptInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    problem: z.string().trim().min(1).max(4000).optional(),
    targetUsers: z.string().trim().max(2000).optional(),
    solution: z.string().trim().min(1).max(6000).optional(),
    valueProposition: z.string().trim().max(2000).optional(),
    capabilities: z.array(z.string().trim().min(1).max(240)).max(24).optional(),
    differentiation: z.string().trim().max(2000).optional(),
    risks: z.array(z.string().trim().min(1).max(480)).max(24).optional(),
    openQuestions: z.array(z.string().trim().min(1).max(480)).max(24).optional(),
    status: conceptStatusSchema.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateConceptInput = z.infer<typeof updateConceptInputSchema>;

export const ideaBranchSchema = z
  .object({
    id: idSchema,
    ideaId: idSchema,
    title: z.string().min(1).max(200),
    summary: z.string().max(2000),
    status: branchStatusSchema,
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type IdeaBranch = z.infer<typeof ideaBranchSchema>;

export const createBranchInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    summary: z.string().trim().max(2000).default(""),
  })
  .strict();
export type CreateBranchInput = z.infer<typeof createBranchInputSchema>;

export const updateBranchInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().max(2000).optional(),
    status: branchStatusSchema.optional(),
  })
  .strict();
export type UpdateBranchInput = z.infer<typeof updateBranchInputSchema>;

export const conceptVariantSchema = z
  .object({
    id: idSchema,
    conceptId: idSchema,
    title: z.string().min(1).max(200),
    positioning: z.string().max(2000),
    description: z.string().max(6000),
    status: variantStatusSchema,
    promotedConceptId: idSchema.nullable(),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type ConceptVariant = z.infer<typeof conceptVariantSchema>;

export const createVariantInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    positioning: z.string().trim().max(2000).default(""),
    description: z.string().trim().min(1).max(6000),
  })
  .strict();
export type CreateVariantInput = z.infer<typeof createVariantInputSchema>;

/** Idea detail = idea + its concepts and branches (workbench payload). */
export const ideaDetailSchema = z
  .object({
    idea: ideaSchema,
    concepts: z.array(conceptSchema),
    branches: z.array(ideaBranchSchema),
  })
  .strict();
export type IdeaDetail = z.infer<typeof ideaDetailSchema>;
