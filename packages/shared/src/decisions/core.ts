import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11 Decision Intelligence contracts (frozen in 3.11.1, Wave A).
 * Decisions stay canonical ProductEntity rows (type DECISION); the
 * payload is extended additively in 3.11.2. Legacy payload status
 * values (PROPOSED|ACCEPTED|REJECTED|SUPERSEDED) remain readable and
 * normalize onto the lifecycle below (ACCEPTED -> APPROVED).
 */

export const decisionLifecycleStatusSchema = z.enum([
  "DRAFT",
  "PROPOSED",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "SUPERSEDED",
  "ARCHIVED",
]);
export type DecisionLifecycleStatus = z.infer<typeof decisionLifecycleStatusSchema>;

/** Legacy payload enum (product-brain decisionPayloadSchema). */
export const legacyDecisionStatusSchema = z.enum([
  "PROPOSED",
  "ACCEPTED",
  "REJECTED",
  "SUPERSEDED",
]);
export type LegacyDecisionStatus = z.infer<typeof legacyDecisionStatusSchema>;

export function toDecisionLifecycleStatus(
  value: string | null | undefined,
): DecisionLifecycleStatus {
  switch (value) {
    case "ACCEPTED":
    case "APPROVED":
      return "APPROVED";
    case "PROPOSED":
    case "IN_REVIEW":
    case "REJECTED":
    case "SUPERSEDED":
    case "ARCHIVED":
      return value;
    default:
      return "DRAFT";
  }
}

/** Allowed lifecycle transitions (enforced in 3.11.11; frozen here). */
export const DECISION_LIFECYCLE_TRANSITIONS: Record<
  DecisionLifecycleStatus,
  DecisionLifecycleStatus[]
> = {
  DRAFT: ["PROPOSED", "ARCHIVED"],
  PROPOSED: ["IN_REVIEW", "DRAFT", "ARCHIVED"],
  IN_REVIEW: ["APPROVED", "REJECTED", "PROPOSED", "ARCHIVED"],
  APPROVED: ["SUPERSEDED", "ARCHIVED"],
  REJECTED: ["PROPOSED", "ARCHIVED"],
  SUPERSEDED: ["ARCHIVED"],
  ARCHIVED: [],
};

export const decisionCategorySchema = z.enum([
  "PRODUCT_STRATEGY",
  "FEATURE_SCOPE",
  "USER_EXPERIENCE",
  "TECHNICAL_ARCHITECTURE",
  "PRICING",
  "PRIORITIZATION",
  "RELEASE_PLANNING",
  "CUSTOMER_SEGMENT",
  "BUSINESS_MODEL",
  "OPERATIONAL_POLICY",
]);
export type DecisionCategory = z.infer<typeof decisionCategorySchema>;

/** Human-stable identifier shape: DEC-001, DEC-002, ... (UUID stays primary). */
export const decisionKeySchema = z.string().regex(/^DEC-\d{1,6}$/);

export const alternativeDimensionSchema = z.enum([
  "CUSTOMER_VALUE",
  "STRATEGIC_ALIGNMENT",
  "IMPLEMENTATION_EFFORT",
  "DELIVERY_RISK",
  "COST",
  "DEPENDENCIES",
  "EVIDENCE_STRENGTH",
  "OPERATIONAL_COMPLEXITY",
  "REVERSIBILITY",
]);
export type AlternativeDimension = z.infer<typeof alternativeDimensionSchema>;

/** Provenance of a criterion score — AI scores are never objective truth (§11). */
export const scoreSourceSchema = z.enum(["MEASURED", "USER_ESTIMATE", "AI_ASSUMPTION"]);
export type ScoreSource = z.infer<typeof scoreSourceSchema>;

export const alternativeCriterionSchema = z
  .object({
    dimension: alternativeDimensionSchema,
    /** 0..10 scale; higher is better for value-like dimensions, worse for effort/risk/cost (engine normalizes in 3.11.7). */
    value: z.number().min(0).max(10),
    source: scoreSourceSchema.optional(),
  })
  .strict();
export type AlternativeCriterion = z.infer<typeof alternativeCriterionSchema>;

export const decisionAlternativeSchema = z
  .object({
    id: idSchema,
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(4000).optional(),
    criteria: z.array(alternativeCriterionSchema).max(9).optional(),
    pros: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    cons: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  })
  .strict();
export type DecisionAlternative = z.infer<typeof decisionAlternativeSchema>;

/** Structured rationale (3.11.8); the legacy free-text `rationale` stays the summary. */
export const decisionRationaleSectionsSchema = z
  .object({
    problem: z.string().trim().max(4000).optional(),
    whySelected: z.string().trim().max(4000).optional(),
    uncertainty: z.string().trim().max(4000).optional(),
    reconsiderationTriggers: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  })
  .strict();
export type DecisionRationaleSections = z.infer<typeof decisionRationaleSectionsSchema>;

export interface DecisionDto {
  id: string;
  /** DEC-001 style key; null for legacy rows not yet sequenced. */
  decisionKey: string | null;
  projectId: string;
  workspaceId: string;
  title: string;
  question: string;
  choice: string;
  description: string | null;
  category: DecisionCategory | null;
  /** Normalized lifecycle (legacy ACCEPTED reads as APPROVED). */
  status: DecisionLifecycleStatus;
  selectedAlternativeId: string | null;
  rationale: string;
  rationaleSections: DecisionRationaleSections | null;
  assumptions: string[];
  alternatives: DecisionAlternative[];
  ownerId: string | null;
  reviewerId: string | null;
  approvedBy: string | null;
  reviewConditions: string[];
  reviewDueAt: string | null;
  /** Decision whose SUPERSEDES edge points at this one (3.11.5 repository). */
  supersededByDecisionId: string | null;
  /** Decisions this one supersedes via outgoing SUPERSEDES edges. */
  supersedesDecisionIds: string[];
  /** Capture provenance when the decision originated from extraction (3.11.4). */
  capture: DecisionCaptureProvenance | null;
  evidenceCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const longText = z.string().trim().max(8000);
const shortIdList = z.array(z.string().trim().min(1).max(500)).max(50);

export const decisionCaptureSourceSchema = z.enum([
  "MEETING_NOTES",
  "AI_CONVERSATION",
  "PRD",
  "RESEARCH_REPORT",
  "REQUIREMENT_REVIEW",
  "ROADMAP_PLANNING",
  "SPRINT_REVIEW",
  "CANVAS_DISCUSSION",
  "MANUAL_INPUT",
]);
export type DecisionCaptureSource = z.infer<typeof decisionCaptureSourceSchema>;

/** AI must never promote RECOMMENDATION/ASSUMPTION/UNRESOLVED into approved choices (§8). */
export const decisionCaptureClassificationSchema = z.enum([
  "EXPLICIT_DECISION",
  "PROPOSED_DECISION",
  "RECOMMENDATION",
  "ASSUMPTION",
  "UNRESOLVED_DISCUSSION",
]);
export type DecisionCaptureClassification = z.infer<typeof decisionCaptureClassificationSchema>;

export const decisionCaptureProvenanceSchema = z
  .object({
    source: decisionCaptureSourceSchema,
    classification: decisionCaptureClassificationSchema,
    sourceRef: z.string().nullable(),
  })
  .strict();
export type DecisionCaptureProvenance = z.infer<typeof decisionCaptureProvenanceSchema>;

export const createDecisionRecordInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    question: longText.optional(),
    choice: longText.optional(),
    description: z.string().trim().max(8000).optional(),
    category: decisionCategorySchema.optional(),
    rationale: longText.optional(),
    rationaleSections: decisionRationaleSectionsSchema.optional(),
    assumptions: shortIdList.optional(),
    alternatives: z.array(decisionAlternativeSchema).max(20).optional(),
    selectedAlternativeId: idSchema.nullable().optional(),
    ownerId: idSchema.nullable().optional(),
    reviewerId: idSchema.nullable().optional(),
    reviewConditions: shortIdList.optional(),
    reviewDueAt: timestampSchema.optional(),
    captureSource: decisionCaptureSourceSchema.optional(),
    captureClassification: decisionCaptureClassificationSchema.optional(),
    captureSourceRef: z.string().trim().max(500).optional(),
  })
  .strict();
export type CreateDecisionRecordInput = z.infer<typeof createDecisionRecordInputSchema>;

export const updateDecisionRecordInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    question: longText.nullable().optional(),
    choice: longText.nullable().optional(),
    description: z.string().trim().max(8000).nullable().optional(),
    category: decisionCategorySchema.nullable().optional(),
    rationale: longText.nullable().optional(),
    rationaleSections: decisionRationaleSectionsSchema.nullable().optional(),
    assumptions: shortIdList.optional(),
    alternatives: z.array(decisionAlternativeSchema).max(20).optional(),
    selectedAlternativeId: idSchema.nullable().optional(),
    ownerId: idSchema.nullable().optional(),
    reviewerId: idSchema.nullable().optional(),
    reviewConditions: shortIdList.optional(),
    reviewDueAt: timestampSchema.nullable().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateDecisionRecordInput = z.infer<typeof updateDecisionRecordInputSchema>;

export const decisionLifecycleTransitionInputSchema = z
  .object({
    action: decisionLifecycleStatusSchema,
    expectedVersion: z.number().int().min(1),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type DecisionLifecycleTransitionInput = z.infer<
  typeof decisionLifecycleTransitionInputSchema
>;

export const decisionListQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(200).optional(),
    status: decisionLifecycleStatusSchema.optional(),
    category: decisionCategorySchema.optional(),
    ownerId: idSchema.optional(),
    /** Chronology direction over createdAt (default asc). */
    order: z.enum(["asc", "desc"]).optional(),
    /** "true" keeps only APPROVED decisions not superseded by another. */
    authoritativeOnly: z.enum(["true", "false"]).optional(),
  })
  .strict();
export type DecisionListQuery = z.infer<typeof decisionListQuerySchema>;

export const decisionRevisionDtoSchema = z
  .object({
    id: idSchema,
    decisionId: idSchema,
    version: z.number(),
    snapshot: z.record(z.unknown()),
    changeReason: z.string().nullable(),
    actorId: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type DecisionRevisionDto = z.infer<typeof decisionRevisionDtoSchema>;

export const decisionReviewStatusSchema = z.enum([
  "PENDING",
  "APPROVED",
  "CHANGES_REQUESTED",
  "REJECTED",
]);
export type DecisionReviewStatus = z.infer<typeof decisionReviewStatusSchema>;

export const decisionReviewDtoSchema = z
  .object({
    id: idSchema,
    decisionId: idSchema,
    reviewerId: idSchema,
    status: decisionReviewStatusSchema,
    note: z.string().nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type DecisionReviewDto = z.infer<typeof decisionReviewDtoSchema>;

export const createDecisionReviewInputSchema = z
  .object({
    reviewerId: idSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type CreateDecisionReviewInput = z.infer<typeof createDecisionReviewInputSchema>;

/** Stage 3.11.11: reviewer decision on a pending review. */
export const decideDecisionReviewInputSchema = z
  .object({
    status: z.enum(["APPROVED", "CHANGES_REQUESTED", "REJECTED"]),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type DecideDecisionReviewInput = z.infer<typeof decideDecisionReviewInputSchema>;

export const decisionEvidenceKindSchema = z.enum([
  "RESEARCH",
  "CUSTOMER_FEEDBACK",
  "TECHNICAL_FINDING",
  "PRODUCT_METRIC",
  "ASSUMPTION",
  "OTHER",
]);
export type DecisionEvidenceKind = z.infer<typeof decisionEvidenceKindSchema>;

export const decisionEvidenceStanceSchema = z.enum(["SUPPORTING", "OPPOSING", "CONTEXT"]);
export type DecisionEvidenceStance = z.infer<typeof decisionEvidenceStanceSchema>;

export const decisionEvidenceDtoSchema = z
  .object({
    id: idSchema,
    decisionId: idSchema,
    kind: decisionEvidenceKindSchema,
    stance: decisionEvidenceStanceSchema,
    title: z.string().trim().min(1).max(300),
    summary: z.string().nullable(),
    sourceUrl: z.string().nullable(),
    /** Optional linked ProductEntity provenance (research/requirement/metric/...). */
    entityId: idSchema.nullable(),
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type DecisionEvidenceDto = z.infer<typeof decisionEvidenceDtoSchema>;

export const createDecisionEvidenceInputSchema = z
  .object({
    kind: decisionEvidenceKindSchema,
    stance: decisionEvidenceStanceSchema.optional(),
    title: z.string().trim().min(1).max(300),
    summary: z.string().trim().max(4000).optional(),
    sourceUrl: z.string().trim().max(2000).optional(),
    entityId: idSchema.nullable().optional(),
  })
  .strict();
export type CreateDecisionEvidenceInput = z.infer<typeof createDecisionEvidenceInputSchema>;

export const updateDecisionEvidenceInputSchema = z
  .object({
    kind: decisionEvidenceKindSchema.optional(),
    stance: decisionEvidenceStanceSchema.optional(),
    title: z.string().trim().min(1).max(300).optional(),
    summary: z.string().trim().max(4000).nullable().optional(),
    sourceUrl: z.string().trim().max(2000).nullable().optional(),
    entityId: idSchema.nullable().optional(),
  })
  .strict()
  .refine((o) => Object.keys(o).length > 0, { message: "at least one field is required" });
export type UpdateDecisionEvidenceInput = z.infer<typeof updateDecisionEvidenceInputSchema>;

/**
 * Stage 3.11.8 rationale completeness: which of the six questions a
 * decision record answers (problem, alternatives, why-selected,
 * evidence, uncertainty, reconsideration triggers).
 */
export const rationaleCompletenessSchema = z
  .object({
    sections: z.object({
      problem: z.boolean(),
      alternativesConsidered: z.boolean(),
      whySelected: z.boolean(),
      evidence: z.boolean(),
      uncertainty: z.boolean(),
      reconsiderationTriggers: z.boolean(),
    }),
    completeCount: z.number().int().min(0).max(6),
    totalSections: z.literal(6),
    missingSections: z.array(z.string()),
  })
  .strict();
export type RationaleCompleteness = z.infer<typeof rationaleCompletenessSchema>;

export const decisionLinkedEntitySchema = z
  .object({
    id: idSchema,
    title: z.string(),
    type: z.string(),
  })
  .strict();
export type DecisionLinkedEntity = z.infer<typeof decisionLinkedEntitySchema>;

/** Full provenance trace: decision → rationale, evidence, history, links. */
export interface DecisionProvenance {
  decision: DecisionDto;
  rationaleCompleteness: RationaleCompleteness;
  evidence: DecisionEvidenceDto[];
  revisions: DecisionRevisionDto[];
  linkedEntities: DecisionLinkedEntity[];
}
