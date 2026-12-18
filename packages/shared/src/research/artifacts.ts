import { z } from "zod";
import { idSchema } from "../schemas.js";

/**
 * 3.5.18: research-to-artifact workflow contracts.
 *
 * Each workflow turns approved investigation outputs into a staged, editable
 * draft (Document Studio artifact, ROADMAP artifact, or DRAFT Brain
 * requirement entities) stamped with its research lineage. Nothing produced
 * here is auto-approved.
 */

export const researchArtifactWorkflowSchema = z.enum([
  "MARKET_DOCUMENT",
  "COMPETITOR_MATRIX",
  "OPPORTUNITY_MAP",
  "PRODUCT_BRIEFS",
  "TECHNICAL_PROPOSAL",
  "CANDIDATE_REQUIREMENTS",
  "EXECUTIVE_OUTLINE",
  "ROADMAP_CANDIDATES",
]);
export type ResearchArtifactWorkflow = z.infer<typeof researchArtifactWorkflowSchema>;

export const createResearchArtifactsRequestSchema = z
  .object({
    workflow: researchArtifactWorkflowSchema,
    /** Restrict findings to these ids; defaults to all session findings. */
    findingIds: z.array(idSchema).max(100).optional(),
    /** PRODUCT_BRIEFS batch size (top-N opportunities by score). Default 3. */
    topN: z.number().int().min(1).max(10).optional(),
  })
  .strict();
export type CreateResearchArtifactsRequestInput = z.infer<
  typeof createResearchArtifactsRequestSchema
>;

export const researchArtifactOutputSchema = z.object({
  kind: z.enum(["DOCUMENT", "ARTIFACT", "ENTITY"]),
  /** Artifact id for DOCUMENT/ARTIFACT outputs; entity id for ENTITY outputs. */
  id: idSchema,
  artifactId: idSchema.nullable(),
  title: z.string(),
  entityType: z.string().nullable(),
});
export type ResearchArtifactOutput = z.infer<typeof researchArtifactOutputSchema>;

export const createResearchArtifactsResponseSchema = z.object({
  workflow: researchArtifactWorkflowSchema,
  outputs: z.array(researchArtifactOutputSchema),
});
export type CreateResearchArtifactsResponse = z.infer<typeof createResearchArtifactsResponseSchema>;
