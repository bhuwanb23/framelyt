import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { productEntityTypeSchema, verificationStatusSchema } from "./product-brain.js";

// Phase 2.9: relationship contracts.
// Thirteen types (9 original + 4 appended in Stage 3.11.10 for
// DECISION SUPPORTS/EXCLUDES/AFFECTS/CONSTRAINS — append-only).
// Direction matters: source -> type -> target.

export const relationshipTypeSchema = z.enum([
  "SUPPORTED_BY",
  "DERIVED_FROM",
  "DEPENDS_ON",
  "IMPLEMENTS",
  "BLOCKS",
  "RELATES_TO",
  "MEASURES",
  "SUPERSEDES",
  "REFERENCES",
  "SUPPORTS",
  "EXCLUDES",
  "AFFECTS",
  "CONSTRAINS",
]);
export type RelationshipType = z.infer<typeof relationshipTypeSchema>;

export const RELATIONSHIP_TYPES = relationshipTypeSchema.options;

export const relationshipDtoSchema = z.object({
  id: idSchema,
  sourceId: idSchema,
  sourceType: productEntityTypeSchema,
  targetId: idSchema,
  targetType: productEntityTypeSchema,
  type: relationshipTypeSchema,
  verificationStatus: verificationStatusSchema,
  explanation: z.string().nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type RelationshipDto = z.infer<typeof relationshipDtoSchema>;

export const createRelationshipSchema = z
  .object({
    targetId: idSchema,
    type: relationshipTypeSchema,
    verificationStatus: verificationStatusSchema.default("UNVERIFIED"),
    explanation: z.string().trim().max(1000).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => v.verificationStatus !== "SUPPORTED" || (v.explanation ?? "").trim().length > 0, {
    message: "SUPPORTED needs an explanation note.",
    path: ["explanation"],
  });
export type CreateRelationshipInput = z.infer<typeof createRelationshipSchema>;

export const traceNodeSchema = z.object({
  entityId: idSchema,
  entityType: productEntityTypeSchema,
  title: z.string(),
  depth: z.number().int().min(0),
  via: relationshipTypeSchema.nullable(),
});
export type TraceNode = z.infer<typeof traceNodeSchema>;

export const entityTraceSchema = z.object({
  entityId: idSchema,
  upstream: z.array(traceNodeSchema),
  downstream: z.array(traceNodeSchema),
  hasCycle: z.boolean(),
});
export type EntityTrace = z.infer<typeof entityTraceSchema>;
