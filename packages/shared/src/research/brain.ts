import { z } from "zod";
import { idSchema } from "../schemas.js";
import { researchFindingSchema } from "./finding.js";

/**
 * 3.5.17: Product Brain integration contracts.
 *
 * Approved research findings become Brain entities (INSIGHT by default) with
 * provenance: source references attached for every evidence row, dedupe by
 * normalized statement so a re-save never creates a second copy, and links
 * from requirements/decisions back to the insight that informed them.
 * Research can never create an approved DECISION — decisions stay human.
 */

export const saveFindingsToBrainRequestSchema = z
  .object({
    findingIds: z.array(idSchema).min(1).max(100),
    /**
     * When set, each newly saved insight records that it supersedes this
     * entity (tracked in finding notes + audit; the Brain relationship rules
     * do not allow INSIGHT->INSIGHT SUPERSEDES edges).
     */
    supersedesEntityId: idSchema.optional(),
  })
  .strict();
export type SaveFindingsToBrainRequestInput = z.infer<typeof saveFindingsToBrainRequestSchema>;

export const saveFindingToBrainResultSchema = z.object({
  findingId: idSchema,
  entityId: idSchema,
  /** CREATED = new Brain entity; EXISTING = dedupe hit or already saved. */
  outcome: z.enum(["CREATED", "EXISTING"]),
});
export type SaveFindingToBrainResult = z.infer<typeof saveFindingToBrainResultSchema>;

export const saveFindingsToBrainResponseSchema = z.object({
  saved: z.array(saveFindingToBrainResultSchema),
});
export type SaveFindingsToBrainResponse = z.infer<typeof saveFindingsToBrainResponseSchema>;

export const linkFindingRequestSchema = z
  .object({
    /** The Brain entity (REQUIREMENT or DECISION) the finding informs. */
    targetEntityId: idSchema,
    kind: z.enum(["REQUIREMENT", "DECISION"]),
  })
  .strict();
export type LinkFindingRequestInput = z.infer<typeof linkFindingRequestSchema>;

export const linkFindingResponseSchema = z.object({
  finding: researchFindingSchema,
  relationshipId: idSchema.nullable(),
  /** True when the link already existed (idempotent re-link). */
  alreadyLinked: z.boolean(),
});
export type LinkFindingResponse = z.infer<typeof linkFindingResponseSchema>;

export const importOpportunitiesResponseSchema = z.object({
  created: z.array(
    z.object({ title: z.string(), entityId: idSchema, outcome: z.enum(["CREATED", "EXISTING"]) }),
  ),
});
export type ImportOpportunitiesResponse = z.infer<typeof importOpportunitiesResponseSchema>;
