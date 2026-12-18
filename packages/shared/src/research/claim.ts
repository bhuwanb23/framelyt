import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

import { researchFindingSchema } from "./finding.js";
import { researchSourceSchema } from "./source.js";

export const researchClaimStatusSchema = z.enum([
  "SUPPORTED",
  "PARTIALLY_SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "OUTDATED",
]);
export type ResearchClaimStatus = z.infer<typeof researchClaimStatusSchema>;

export const researchClaimOriginSchema = z.enum(["USER", "AI_EXTRACTED"]);
export type ResearchClaimOrigin = z.infer<typeof researchClaimOriginSchema>;

export const researchClaimSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  sourceId: idSchema,
  text: z.string().min(1).max(1000),
  quote: z.string().max(2000).nullable(),
  status: researchClaimStatusSchema,
  origin: researchClaimOriginSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchClaim = z.infer<typeof researchClaimSchema>;

export const createResearchClaimInputSchema = z
  .object({
    sourceId: idSchema,
    text: z.string().trim().min(1).max(1000),
    quote: z.string().trim().min(1).max(2000).optional(),
    status: researchClaimStatusSchema.default("UNVERIFIED"),
  })
  .strict();
export type CreateResearchClaimInput = z.infer<typeof createResearchClaimInputSchema>;

export const updateResearchClaimInputSchema = z
  .object({
    text: z.string().trim().min(1).max(1000).optional(),
    quote: z.string().trim().min(1).max(2000).nullable().optional(),
    status: researchClaimStatusSchema.optional(),
  })
  .strict();
export type UpdateResearchClaimInput = z.infer<typeof updateResearchClaimInputSchema>;

export const reviewResearchClaimInputSchema = z
  .object({
    status: researchClaimStatusSchema.optional(),
    note: z.string().trim().min(1).max(1000),
  })
  .strict();
export type ReviewResearchClaimInput = z.infer<typeof reviewResearchClaimInputSchema>;

export const researchClaimHistoryActionSchema = z.enum([
  "CREATED",
  "UPDATED",
  "STATUS_CHANGED",
  "REVIEWED",
  "LINKED",
]);
export type ResearchClaimHistoryAction = z.infer<typeof researchClaimHistoryActionSchema>;

export const researchClaimHistoryEntrySchema = z.object({
  id: idSchema,
  claimId: idSchema,
  action: researchClaimHistoryActionSchema,
  fromStatus: researchClaimStatusSchema.nullable(),
  toStatus: researchClaimStatusSchema.nullable(),
  note: z.string().nullable(),
  actorId: idSchema,
  createdAt: timestampSchema,
});
export type ResearchClaimHistoryEntry = z.infer<typeof researchClaimHistoryEntrySchema>;

/** AI claim extraction response contract (validated; quotes must be grounded). */
export const researchClaimExtractionSchema = z
  .object({
    claims: z
      .array(
        z
          .object({
            text: z.string().trim().min(1).max(1000),
            quote: z.string().trim().min(1).max(2000),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();

export const extractResearchClaimsResultSchema = z.object({
  claims: z.array(researchClaimSchema),
  /** Claims skipped because an identical claim already exists in the session. */
  skipped: z.number().int().min(0),
});
export type ExtractResearchClaimsResult = z.infer<typeof extractResearchClaimsResultSchema>;

export const researchFindingEvidenceSchema = z.object({
  sourceId: idSchema,
  claimId: idSchema.nullable(),
  excerpt: z.string().nullable(),
});
export type ResearchFindingEvidence = z.infer<typeof researchFindingEvidenceSchema>;

export const researchFindingDetailSchema = researchFindingSchema.extend({
  evidence: z.array(researchFindingEvidenceSchema),
});
export type ResearchFindingDetail = z.infer<typeof researchFindingDetailSchema>;

export const researchConflictSchema = z.object({
  claimId: idSchema.nullable(),
  findingId: idSchema.nullable(),
  sourceIds: z.array(idSchema),
  summary: z.string(),
});
export type ResearchConflict = z.infer<typeof researchConflictSchema>;

export const researchDuplicateClaimsSchema = z.object({
  normalizedText: z.string(),
  claimIds: z.array(idSchema),
  sourceIds: z.array(idSchema),
});

export const researchEvidenceRepositorySchema = z.object({
  sessionId: idSchema,
  sources: z.array(researchSourceSchema),
  claims: z.array(researchClaimSchema),
  findings: z.array(researchFindingDetailSchema),
  duplicates: z.array(researchDuplicateClaimsSchema),
  conflicts: z.array(researchConflictSchema),
});
export type ResearchEvidenceRepository = z.infer<typeof researchEvidenceRepositorySchema>;

export const researchSourceComparisonSchema = z.object({
  sources: z.array(
    z.object({
      source: researchSourceSchema,
      claims: z.array(researchClaimSchema),
    }),
  ),
});
export type ResearchSourceComparison = z.infer<typeof researchSourceComparisonSchema>;
