import { z } from "zod";
import { idSchema } from "../schemas.js";
import { relationshipDtoSchema } from "../relationships.js";

/**
 * Stage 3.11.10 decision relationship intelligence contracts.
 * Links ride the existing Relationship engine (validation, audit);
 * DECISION source types were append-extended with SUPPORTS /
 * EXCLUDES / AFFECTS / CONSTRAINS because mapping them onto the
 * original nine types would lose meaning.
 */

export const decisionLinkTypeSchema = z.enum([
  "SUPERSEDES",
  "DERIVED_FROM",
  "RELATES_TO",
  "REFERENCES",
  "SUPPORTS",
  "EXCLUDES",
  "AFFECTS",
  "CONSTRAINS",
]);
export type DecisionLinkType = z.infer<typeof decisionLinkTypeSchema>;

export const createDecisionLinkInputSchema = z
  .object({
    targetId: idSchema,
    type: decisionLinkTypeSchema,
    explanation: z.string().trim().max(1000).optional(),
  })
  .strict();
export type CreateDecisionLinkInput = z.infer<typeof createDecisionLinkInputSchema>;

export const decisionLinksViewSchema = z
  .object({
    decisionId: z.string(),
    outgoing: z.array(relationshipDtoSchema),
    incoming: z.array(relationshipDtoSchema),
  })
  .strict();
export type DecisionLinksView = z.infer<typeof decisionLinksViewSchema>;

export const decisionLiteSchema = z
  .object({
    id: z.string(),
    decisionKey: z.string().nullable(),
    title: z.string(),
    status: z.string(),
  })
  .strict();
export type DecisionLite = z.infer<typeof decisionLiteSchema>;

export const supersessionChainSchema = z
  .object({
    decisionId: z.string(),
    /** Decisions this one supersedes, transitively (nearest first). */
    ancestors: z.array(decisionLiteSchema),
    /** Decisions superseding this one, transitively (nearest first). */
    successors: z.array(decisionLiteSchema),
  })
  .strict();
export type SupersessionChain = z.infer<typeof supersessionChainSchema>;

export const relatedDecisionSchema = z
  .object({
    decision: decisionLiteSchema,
    sharedEntityIds: z.array(z.string()),
    viaSupersession: z.boolean(),
  })
  .strict();
export type RelatedDecision = z.infer<typeof relatedDecisionSchema>;

export const missingLinksSchema = z
  .object({
    projectId: z.string(),
    /** APPROVED decisions with zero links in either direction. */
    unlinkedApproved: z.array(decisionLiteSchema),
    /** APPROVED decisions with alternatives but no selected alternative. */
    decisionsWithoutSelectedAlternative: z.array(decisionLiteSchema),
  })
  .strict();
export type MissingLinks = z.infer<typeof missingLinksSchema>;
