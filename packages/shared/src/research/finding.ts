import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";
import { researchCapabilitySchema } from "./core.js";

/**
 * A finding is never plain "fact". It carries its evidence state so the UI
 * can separate researched claims from assumptions and contradictions.
 */
export const researchFindingStatusSchema = z.enum([
  "SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "ASSUMPTION",
]);
export type ResearchFindingStatus = z.infer<typeof researchFindingStatusSchema>;

export const researchFindingSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  capability: researchCapabilitySchema,
  statement: z.string().trim().min(1).max(2000),
  status: researchFindingStatusSchema,
  /** Captured source ids that back (or contradict) this finding. */
  sourceIds: z.array(idSchema).max(50),
  /** 3.5.7: claim ids linked as the specific supporting evidence. */
  claimIds: z.array(idSchema).max(100).default([]),
  notes: z.string().max(2000).nullable(),
  /** Set after the finding is saved to Product Brain as a DRAFT entity. */
  brainEntityId: z.string().nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchFinding = z.infer<typeof researchFindingSchema>;

export const createResearchFindingInputSchema = z
  .object({
    statement: z.string().trim().min(1).max(2000),
    status: researchFindingStatusSchema.default("UNVERIFIED"),
    notes: z.string().trim().max(2000).optional(),
    sourceIds: z.array(idSchema).max(20).default([]),
    /** 3.5.7: link specific claims; their source and quote become evidence rows. */
    claimIds: z.array(idSchema).max(20).default([]),
  })
  .strict();
export type CreateResearchFindingInput = z.infer<typeof createResearchFindingInputSchema>;
