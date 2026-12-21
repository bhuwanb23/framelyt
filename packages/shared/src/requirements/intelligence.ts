import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { requirementDtoSchema } from "./core.js";

// Stage 3.8 Wave C contracts: quality intelligence (3.8.9), duplicate &
// conflict detection (3.8.10), dependency management (3.8.11), evidence &
// traceability (3.8.12). Findings/pairs are candidates for human review —
// never verdicts (blueprint: preserve user control over resolution).
// Names carry a Requirement prefix: documents.js already exports
// qualityDimension/qualityFinding, ideation.js exports attachEvidence.

// ---- 3.8.9 quality ----

export const requirementQualityDimensionSchema = z.enum([
  "CLARITY",
  "COMPLETENESS",
  "TESTABILITY",
  "CONSISTENCY",
  "FEASIBILITY",
  "TRACEABILITY",
  "ATOMICITY",
  "SCOPE",
  "AMBIGUITY",
]);
export type RequirementQualityDimension = z.infer<typeof requirementQualityDimensionSchema>;

export const requirementQualitySeveritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type RequirementQualitySeverity = z.infer<typeof requirementQualitySeveritySchema>;

export const requirementQualityFindingSchema = z
  .object({
    id: idSchema,
    dimension: requirementQualityDimensionSchema,
    title: z.string().min(1).max(300),
    detail: z.string().min(1).max(2000),
    severity: requirementQualitySeveritySchema,
    source: z.enum(["DETERMINISTIC", "AI"]),
    suggestion: z.string().max(2000).nullable(),
    status: z.enum(["OPEN", "RESOLVED"]),
  })
  .strict();
export type RequirementQualityFinding = z.infer<typeof requirementQualityFindingSchema>;

export const requirementQualityAnalysisSchema = z
  .object({
    id: idSchema,
    requirementId: idSchema,
    summary: z.string(),
    findings: z.array(requirementQualityFindingSchema),
    deterministicCount: z.number().int().min(0),
    aiCount: z.number().int().min(0),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type RequirementQualityAnalysis = z.infer<typeof requirementQualityAnalysisSchema>;

export const resolveFindingInputSchema = z.object({ resolved: z.boolean().default(true) }).strict();
export type ResolveFindingInput = z.infer<typeof resolveFindingInputSchema>;

/** Raw AI critique shape (before deterministic merge + ids). */
export const requirementQualityCritiqueOutputSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            dimension: requirementQualityDimensionSchema,
            title: z.string().trim().min(1).max(300),
            detail: z.string().trim().min(1).max(2000),
            severity: requirementQualitySeveritySchema,
            suggestion: z.string().trim().max(2000).optional(),
          })
          .strict(),
      )
      .max(20),
    summary: z.string().trim().min(1).max(2000),
  })
  .strict();
export type RequirementQualityCritiqueOutput = z.infer<
  typeof requirementQualityCritiqueOutputSchema
>;

// ---- 3.8.10 duplicates & conflicts ----

export const dedupeKindSchema = z.enum(["DUPLICATE", "CONFLICT", "RELATED"]);
export type DedupeKind = z.infer<typeof dedupeKindSchema>;

export const dedupeResolutionSchema = z.enum([
  "PENDING",
  "MERGED",
  "KEEP_SEPARATE",
  "INTENTIONAL",
  "CONFLICT_RESOLVED",
  "DISMISSED",
]);
export type DedupeResolution = z.infer<typeof dedupeResolutionSchema>;

export const dedupePairSchema = z
  .object({
    id: idSchema,
    aId: idSchema,
    bId: idSchema,
    aKey: z.string(),
    bKey: z.string(),
    aTitle: z.string(),
    bTitle: z.string(),
    similarity: z.number().min(0).max(1),
    kind: dedupeKindSchema,
    confidence: z.number().min(0).max(1),
    explanation: z.string(),
    resolution: dedupeResolutionSchema,
    mergedIntoId: idSchema.nullable(),
  })
  .strict();
export type DedupePair = z.infer<typeof dedupePairSchema>;

export const dedupeScanSchema = z
  .object({
    id: idSchema,
    pairs: z.array(dedupePairSchema),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type DedupeScan = z.infer<typeof dedupeScanSchema>;

export const resolvePairInputSchema = z
  .object({
    resolution: z.enum([
      "MERGED",
      "KEEP_SEPARATE",
      "INTENTIONAL",
      "CONFLICT_RESOLVED",
      "DISMISSED",
    ]),
    rationale: z.string().trim().max(1000).optional(),
  })
  .strict();
export type ResolvePairInput = z.infer<typeof resolvePairInputSchema>;

/** Raw AI pair-verdict shape (before deterministic presets are applied). */
export const dedupeVerdictOutputSchema = z
  .object({
    verdicts: z
      .array(
        z
          .object({
            pair: z.string().trim().min(1).max(20),
            kind: dedupeKindSchema,
            confidence: z.number().min(0).max(1),
            explanation: z.string().trim().min(1).max(1000),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export type DedupeVerdictOutput = z.infer<typeof dedupeVerdictOutputSchema>;

// ---- 3.8.11 dependencies ----

export const dependencyTypeSchema = z.enum([
  "DEPENDS_ON",
  "BLOCKS",
  "RELATES_TO",
  "CONFLICTS_WITH",
  "REFINES",
  "SUPERSEDES",
  "IMPLEMENTS",
]);
export type DependencyType = z.infer<typeof dependencyTypeSchema>;

export const requirementDependencySchema = z
  .object({
    id: idSchema,
    sourceId: idSchema,
    targetId: idSchema,
    type: dependencyTypeSchema,
    explanation: z.string().nullable(),
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type RequirementDependency = z.infer<typeof requirementDependencySchema>;

export const createDependencyInputSchema = z
  .object({
    targetId: idSchema,
    type: dependencyTypeSchema,
    explanation: z.string().trim().max(1000).optional(),
  })
  .strict();
export type CreateDependencyInput = z.infer<typeof createDependencyInputSchema>;

export const dependencyViewItemSchema = z
  .object({
    dependency: requirementDependencySchema,
    requirement: requirementDtoSchema,
  })
  .strict();
export type DependencyViewItem = z.infer<typeof dependencyViewItemSchema>;

export const requirementDependenciesSchema = z
  .object({
    outgoing: z.array(dependencyViewItemSchema),
    incoming: z.array(dependencyViewItemSchema),
  })
  .strict();
export type RequirementDependencies = z.infer<typeof requirementDependenciesSchema>;

// ---- 3.8.12 evidence & traceability ----

export const attachRequirementEvidenceInputSchema = z
  .object({
    sourceLocation: z.string().trim().min(1).max(300),
    excerpt: z.string().trim().max(4000).optional(),
    sourceId: idSchema.optional(),
    verificationStatus: z.enum(["SUPPORTED", "UNVERIFIED", "CONTRADICTED", "STALE"]).optional(),
  })
  .strict();
export type AttachRequirementEvidenceInput = z.infer<typeof attachRequirementEvidenceInputSchema>;

export const requirementEvidenceItemSchema = z
  .object({
    id: idSchema,
    requirementId: idSchema,
    sourceId: idSchema.nullable(),
    sourceLocation: z.string(),
    excerpt: z.string().nullable(),
    verificationStatus: z.enum(["SUPPORTED", "UNVERIFIED", "CONTRADICTED", "STALE"]),
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type RequirementEvidenceItem = z.infer<typeof requirementEvidenceItemSchema>;

export const traceabilityVerificationSchema = z.enum([
  "VERIFIED",
  "PENDING",
  "EXCEPTED",
  "MISSING",
]);
export type TraceabilityVerification = z.infer<typeof traceabilityVerificationSchema>;

export const traceabilityRowSchema = z
  .object({
    requirementId: idSchema,
    key: z.string(),
    title: z.string(),
    lifecycle: z.string(),
    evidenceCount: z.number().int().min(0),
    decisionLinks: z.number().int().min(0),
    taskLinks: z.number().int().min(0),
    hasCriteria: z.boolean(),
    verification: traceabilityVerificationSchema,
    missingLinks: z.array(z.enum(["EVIDENCE", "CRITERIA", "VERIFICATION_METHOD"])),
  })
  .strict();
export type TraceabilityRow = z.infer<typeof traceabilityRowSchema>;
