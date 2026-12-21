import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.7 uncertainty + evaluation contracts: assumptions, hypotheses,
 * experiments, evaluations, decisions (3.7.9–3.7.13, 3.7.17).
 * AI suggestions are candidates; humans own status transitions and learning.
 */

export const assumptionStatusSchema = z.enum(["OPEN", "TESTING", "VALIDATED", "INVALIDATED"]);
export type AssumptionStatus = z.infer<typeof assumptionStatusSchema>;

export const hypothesisStatusSchema = z.enum(["OPEN", "TESTING", "VALIDATED", "INVALIDATED"]);
export type HypothesisStatus = z.infer<typeof hypothesisStatusSchema>;

export const experimentStatusSchema = z.enum(["PROPOSED", "RUNNING", "COMPLETED", "ABANDONED"]);
export type ExperimentStatus = z.infer<typeof experimentStatusSchema>;

export const evaluationKindSchema = z.enum(["CHALLENGE", "COMPARISON"]);
export type EvaluationKind = z.infer<typeof evaluationKindSchema>;

export const decisionOutcomeSchema = z.enum(["SELECTED", "REJECTED", "DEFERRED"]);
export type DecisionOutcome = z.infer<typeof decisionOutcomeSchema>;

export const assumptionSchema = z
  .object({
    id: idSchema,
    conceptId: idSchema.nullable(),
    ideaId: idSchema.nullable(),
    statement: z.string().min(1).max(1000),
    category: z.string().max(120).nullable(),
    status: assumptionStatusSchema,
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type Assumption = z.infer<typeof assumptionSchema>;

export const createAssumptionInputSchema = z
  .object({
    conceptId: idSchema.optional(),
    ideaId: idSchema.optional(),
    statement: z.string().trim().min(1).max(1000),
    category: z.string().trim().max(120).optional(),
  })
  .strict();
export type CreateAssumptionInput = z.infer<typeof createAssumptionInputSchema>;

export const updateAssumptionInputSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000).optional(),
    category: z.string().trim().max(120).nullable().optional(),
    status: assumptionStatusSchema.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateAssumptionInput = z.infer<typeof updateAssumptionInputSchema>;

/** Apply step for AI assumption extraction (3.7.12): create several assumptions at once. */
export const bulkCreateAssumptionsInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            statement: z.string().trim().min(1).max(1000),
            category: z.string().trim().max(120).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(10),
  })
  .strict();
export type BulkCreateAssumptionsInput = z.infer<typeof bulkCreateAssumptionsInputSchema>;

export const hypothesisSchema = z
  .object({
    id: idSchema,
    conceptId: idSchema,
    statement: z.string().min(1).max(1000),
    successMetric: z.string().max(480).nullable(),
    status: hypothesisStatusSchema,
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type Hypothesis = z.infer<typeof hypothesisSchema>;

export const createHypothesisInputSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    successMetric: z.string().trim().max(480).optional(),
  })
  .strict();
export type CreateHypothesisInput = z.infer<typeof createHypothesisInputSchema>;

export const updateHypothesisInputSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000).optional(),
    successMetric: z.string().trim().max(480).nullable().optional(),
    status: hypothesisStatusSchema.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateHypothesisInput = z.infer<typeof updateHypothesisInputSchema>;

export const experimentSchema = z
  .object({
    id: idSchema,
    conceptId: idSchema,
    hypothesisId: idSchema.nullable(),
    title: z.string().min(1).max(240),
    method: z.string().max(4000),
    successMetric: z.string().max(1000),
    effort: z.string().max(480),
    risk: z.string().max(1000),
    status: experimentStatusSchema,
    learning: z.string().max(8000).nullable(),
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type Experiment = z.infer<typeof experimentSchema>;

export const createExperimentInputSchema = z
  .object({
    hypothesisId: idSchema.optional(),
    title: z.string().trim().min(1).max(240),
    method: z.string().trim().min(1).max(4000),
    successMetric: z.string().trim().min(1).max(1000),
    effort: z.string().trim().max(480).default(""),
    risk: z.string().trim().max(1000).default(""),
  })
  .strict();
export type CreateExperimentInput = z.infer<typeof createExperimentInputSchema>;

/** Apply step for the validation planner (3.7.13): create planned experiments at once. */
export const bulkCreateExperimentsInputSchema = z
  .object({
    hypothesisId: idSchema.optional(),
    items: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(240),
            method: z.string().trim().min(1).max(4000),
            successMetric: z.string().trim().min(1).max(1000),
            effort: z.string().trim().max(480).default(""),
            risk: z.string().trim().max(1000).default(""),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();
export type BulkCreateExperimentsInput = z.infer<typeof bulkCreateExperimentsInputSchema>;

/** 3.7.13 validation plan preview request: optionally scoped to one hypothesis. */
export const validationPreviewInputSchema = z
  .object({
    hypothesisId: idSchema.optional(),
  })
  .strict();
export type ValidationPreviewInput = z.infer<typeof validationPreviewInputSchema>;

export const updateExperimentInputSchema = z
  .object({
    title: z.string().trim().min(1).max(240).optional(),
    method: z.string().trim().min(1).max(4000).optional(),
    successMetric: z.string().trim().min(1).max(1000).optional(),
    effort: z.string().trim().max(480).optional(),
    risk: z.string().trim().max(1000).optional(),
    status: experimentStatusSchema.optional(),
    /** Learning captured on completion (3.7.13); user-authored. */
    learning: z.string().trim().max(8000).nullable().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateExperimentInput = z.infer<typeof updateExperimentInputSchema>;

/** One challenge-mode finding. Findings are candidates for review, never verdicts (3.7.9). */
export const evaluationFindingSchema = z
  .object({
    title: z.string().min(1).max(240),
    detail: z.string().max(2000),
    severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
    source: z.enum(["AI", "DETERMINISTIC"]),
  })
  .strict();
export type EvaluationFinding = z.infer<typeof evaluationFindingSchema>;

export const evaluationScoreSchema = z
  .object({
    criterion: z.string().min(1).max(120),
    /** AI score 0–10 with the evidence behind it; human override replaces it in the UI. */
    aiScore: z.number().min(0).max(10).nullable(),
    humanScore: z.number().min(0).max(10).nullable(),
    rationale: z.string().max(2000),
  })
  .strict();
export type EvaluationScore = z.infer<typeof evaluationScoreSchema>;

export const evaluationSchema = z
  .object({
    id: idSchema,
    conceptId: idSchema,
    kind: evaluationKindSchema,
    /** Shared comparison criteria (3.7.10); empty for challenge runs. */
    criteria: z.array(z.string().trim().min(1).max(120)).max(12),
    findings: z.array(evaluationFindingSchema).max(40),
    scores: z.array(evaluationScoreSchema).max(12),
    summary: z.string().max(4000),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type Evaluation = z.infer<typeof evaluationSchema>;

/** Human override of an AI score (3.7.10). Appended as a new evaluation row patch via score id = criterion key. */
export const overrideScoreInputSchema = z
  .object({
    criterion: z.string().trim().min(1).max(120),
    humanScore: z.number().min(0).max(10).nullable(),
    rationale: z.string().trim().max(2000).default(""),
  })
  .strict();
export type OverrideScoreInput = z.infer<typeof overrideScoreInputSchema>;

export const conceptDecisionSchema = z
  .object({
    id: idSchema,
    conceptId: idSchema,
    ideaId: idSchema,
    outcome: decisionOutcomeSchema,
    rationale: z.string().max(4000),
    decidedById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type ConceptDecision = z.infer<typeof conceptDecisionSchema>;

export const createDecisionInputSchema = z
  .object({
    outcome: decisionOutcomeSchema,
    rationale: z.string().trim().min(1).max(4000),
  })
  .strict();
export type CreateDecisionInput = z.infer<typeof createDecisionInputSchema>;

/** Immutable revision snapshot (3.7.17): full DTO JSON at a version, for diff + copy-forward restore. */
export const revisionSummarySchema = z
  .object({
    id: idSchema,
    subjectKind: z.enum(["IDEA", "CONCEPT"]),
    subjectId: idSchema,
    version: z.number().int().min(1),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type RevisionSummary = z.infer<typeof revisionSummarySchema>;

/** One field-level diff entry between two revision snapshots (3.7.17). */
export const revisionDiffItemSchema = z
  .object({
    field: z.string().min(1).max(80),
    from: z.string().max(2000),
    to: z.string().max(2000),
  })
  .strict();
export type RevisionDiffItem = z.infer<typeof revisionDiffItemSchema>;

/** Activity feed entry (3.7.18) projected from audit rows. */
export const activityItemSchema = z
  .object({
    id: idSchema,
    action: z.string().min(1).max(120),
    entity: z.string().min(1).max(80),
    entityId: idSchema,
    actorId: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type ActivityItem = z.infer<typeof activityItemSchema>;

/** Comments + mentions on ideas/concepts (3.7.18), mirroring the document-comments pattern. */
export const ideationCommentSchema = z
  .object({
    id: idSchema,
    ideaId: idSchema.nullable(),
    conceptId: idSchema.nullable(),
    parentId: idSchema.nullable(),
    authorId: idSchema.nullable(),
    body: z.string().min(1).max(8000),
    mentions: z.array(z.string().trim().min(1).max(120)).max(20),
    resolvedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type IdeationComment = z.infer<typeof ideationCommentSchema>;

export const createCommentInputSchema = z
  .object({
    ideaId: idSchema.optional(),
    conceptId: idSchema.optional(),
    parentId: idSchema.optional(),
    body: z.string().trim().min(1).max(8000),
    mentions: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  })
  .strict();
export type CreateCommentInput = z.infer<typeof createCommentInputSchema>;
