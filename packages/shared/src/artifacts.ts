import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 2.3: artifact contracts.
// Categories are storage types only. No editors here.
// Revisions are immutable. Restore copies an old revision forward.

export const artifactTypeSchema = z.enum([
  "DOCUMENT",
  "DIAGRAM",
  "CANVAS",
  "ROADMAP",
  "PRESENTATION",
  "REPORT",
  "DATASET",
]);
export type ArtifactType = z.infer<typeof artifactTypeSchema>;

export const artifactStatusSchema = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]);
export type ArtifactStatus = z.infer<typeof artifactStatusSchema>;

export const contentFormatSchema = z.enum(["TEXT", "JSON", "MARKDOWN"]);
export type ContentFormat = z.infer<typeof contentFormatSchema>;

const shortText = z.string().trim().min(1).max(300);

// Small structured content lives in the database row (max 256 KB).
// Large files will use object storage behind the same service later.
export const artifactContentSchema = z.string().max(262144);

export const artifactDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  type: artifactTypeSchema,
  title: shortText,
  contentFormat: contentFormatSchema,
  status: artifactStatusSchema,
  currentVersion: z.number().int().min(1),
  content: artifactContentSchema,
  createdBy: idSchema,
  updatedBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ArtifactDto = z.infer<typeof artifactDtoSchema>;

export const artifactRevisionDtoSchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  version: z.number().int().min(1),
  contentFormat: contentFormatSchema,
  content: artifactContentSchema,
  // 3.4.12: optional version name/note (additive; existing rows null).
  label: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type ArtifactRevisionDto = z.infer<typeof artifactRevisionDtoSchema>;

export const artifactSummaryDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  type: artifactTypeSchema,
  title: shortText,
  contentFormat: contentFormatSchema,
  status: artifactStatusSchema,
  currentVersion: z.number().int().min(1),
  createdBy: idSchema,
  updatedBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ArtifactSummaryDto = z.infer<typeof artifactSummaryDtoSchema>;

export const createArtifactSchema = z
  .object({
    type: artifactTypeSchema,
    title: shortText,
    contentFormat: contentFormatSchema.default("TEXT"),
    status: artifactStatusSchema.optional(),
    content: artifactContentSchema.default(""),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status === "ARCHIVED") {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "New artifacts cannot start archived. Use DRAFT or ACTIVE.",
      });
    }
  });
export type CreateArtifactInput = z.input<typeof createArtifactSchema>;

export const updateArtifactSchema = z
  .object({
    title: shortText.optional(),
    status: artifactStatusSchema.optional(),
    contentFormat: contentFormatSchema.optional(),
    content: artifactContentSchema.optional(),
    reason: z.string().trim().max(500).optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict()
  .refine((value) => value.status !== "ARCHIVED", {
    message: "PATCH cannot archive an artifact. There is no archive endpoint in 2.3.",
    path: ["status"],
  });
export type UpdateArtifactInput = z.infer<typeof updateArtifactSchema>;

export const restoreArtifactSchema = z
  .object({
    version: z.number().int().min(1),
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
export type RestoreArtifactInput = z.infer<typeof restoreArtifactSchema>;

// 3.1.3: explorer actions. Duplicate copies the current revision into a new
// artifact. Archive and restore only change status; the body stays empty.
export const duplicateArtifactSchema = z
  .object({
    title: shortText.optional(),
  })
  .strict();
export type DuplicateArtifactInput = z.infer<typeof duplicateArtifactSchema>;

export const artifactActionSchema = z.object({}).strict();
export type ArtifactActionInput = z.infer<typeof artifactActionSchema>;
