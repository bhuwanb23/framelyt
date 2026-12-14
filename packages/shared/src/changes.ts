import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 2.10: change tracking, diff and impact contracts.
// A change record is one row per successful write. Impact results are inferred,
// never presented as guaranteed facts.

export const changeSubjectSchema = z.enum(["ENTITY", "ARTIFACT", "RELATIONSHIP"]);
export type ChangeSubject = z.infer<typeof changeSubjectSchema>;

export const fieldDiffSchema = z.object({
  path: z.string(),
  before: z.unknown(),
  after: z.unknown(),
});
export type FieldDiff = z.infer<typeof fieldDiffSchema>;

export const textDiffSchema = z.object({
  addedLines: z.array(z.string()),
  removedLines: z.array(z.string()),
});
export type TextDiff = z.infer<typeof textDiffSchema>;

export const changeRecordDtoSchema = z.object({
  id: idSchema,
  subject: changeSubjectSchema,
  subjectId: idSchema,
  projectId: idSchema,
  versionFrom: z.number().int().nullable(),
  versionTo: z.number().int().nullable(),
  fields: z.array(fieldDiffSchema),
  textDiff: textDiffSchema.nullable(),
  actorId: idSchema,
  reason: z.string().nullable(),
  createdAt: timestampSchema,
});
export type ChangeRecordDto = z.infer<typeof changeRecordDtoSchema>;

export const artifactDiffSchema = z.object({
  artifactId: idSchema,
  fromVersion: z.number().int(),
  toVersion: z.number().int(),
  textDiff: textDiffSchema,
  fields: z.array(fieldDiffSchema),
});
export type ArtifactDiff = z.infer<typeof artifactDiffSchema>;

export const impactCategorySchema = z.enum([
  "DIRECT_DEPENDENCY",
  "INDIRECT_DEPENDENCY",
  "REFERENCED_CONTENT",
  "POTENTIAL_CONFLICT",
  "REQUIRES_REVIEW",
]);
export type ImpactCategory = z.infer<typeof impactCategorySchema>;

export const impactItemSchema = z.object({
  kind: z.enum(["ENTITY", "ARTIFACT"]),
  id: idSchema,
  type: z.string(),
  title: z.string(),
  category: impactCategorySchema,
  depth: z.number().int().min(0),
  via: z.string().nullable(),
  reason: z.string(),
  certain: z.literal(false),
});
export type ImpactItem = z.infer<typeof impactItemSchema>;

export const impactReportSchema = z.object({
  entityId: idSchema,
  maxDepth: z.number().int(),
  changedFields: z.array(z.string()),
  items: z.array(impactItemSchema),
  note: z.literal(
    "Potential impacts are inferred from links and text mentions. They are not guaranteed facts.",
  ),
});
export type ImpactReport = z.infer<typeof impactReportSchema>;

export const impactRequestSchema = z
  .object({
    maxDepth: z.number().int().min(1).max(10).default(3),
    changedFields: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  })
  .strict();
export type ImpactRequestInput = z.infer<typeof impactRequestSchema>;
