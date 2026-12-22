import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import {
  requirementLifecycleSchema,
  requirementPrioritySchema,
  requirementScopeSchema,
} from "./core.js";

// ---- 3.8.19 structured exports (machine-readable) ----

export const requirementExportFormatSchema = z.enum(["MARKDOWN", "CSV", "JSON"]);
export type RequirementExportFormat = z.infer<typeof requirementExportFormatSchema>;

export const requirementExportInputSchema = z
  .object({
    format: requirementExportFormatSchema,
    /** When set, the export reflects the frozen baseline snapshot. */
    baselineId: idSchema.nullable().optional(),
    includeArchived: z.boolean().optional(),
  })
  .strict();
export type RequirementExportInput = z.infer<typeof requirementExportInputSchema>;

export const requirementExportResultSchema = z.object({
  filename: z.string(),
  contentType: z.string(),
  content: z.string(),
  itemCount: z.number().int().min(0),
  baselineId: idSchema.nullable(),
  generatedAt: timestampSchema,
});
export type RequirementExportResult = z.infer<typeof requirementExportResultSchema>;

// ---- 3.8.19 handoff documents (formatted, via Document Studio) ----

export const handoffKindSchema = z.enum([
  "REQUIREMENTS_SPECIFICATION",
  "FEATURE_SPECIFICATION",
  "USER_STORY_COLLECTION",
  "ACCEPTANCE_CRITERIA_CHECKLIST",
  "TRACEABILITY_MATRIX",
  "ENGINEERING_HANDOFF",
  "CHANGE_REPORT",
  "APPROVED_BASELINE_REPORT",
]);
export type HandoffKind = z.infer<typeof handoffKindSchema>;

export const createHandoffDocumentInputSchema = z
  .object({
    kind: handoffKindSchema,
    title: z.string().trim().min(1).max(300).optional(),
    /** Frozen-baseline scope; required for CHANGE_REPORT / APPROVED_BASELINE_REPORT. */
    baselineId: idSchema.nullable().optional(),
    requirementIds: z.array(idSchema).max(500).optional(),
  })
  .strict();
export type CreateHandoffDocumentInput = z.infer<typeof createHandoffDocumentInputSchema>;

// ---- 3.8.18 stable read contract for Roadmap/Task stages ----

export const requirementIntegrationItemSchema = z.object({
  id: idSchema,
  key: z.string(),
  title: z.string(),
  lifecycle: requirementLifecycleSchema,
  scope: requirementScopeSchema,
  priority: requirementPrioritySchema.nullable(),
  version: z.number().int().min(1),
  parentId: idSchema.nullable(),
  parentKey: z.string().nullable(),
  /** Keys this requirement depends on (DEPENDS_ON/BLOCKS outgoing). */
  dependencyKeys: z.array(z.string()).max(200),
  /** Keys that depend on this requirement (incoming). */
  dependentKeys: z.array(z.string()).max(200),
  criteriaCount: z.number().int().min(0),
  evidenceCount: z.number().int().min(0),
  sourceLocations: z.array(z.string()).max(10),
  updatedAt: timestampSchema,
});
export type RequirementIntegrationItem = z.infer<typeof requirementIntegrationItemSchema>;

export const requirementIntegrationListSchema = z.object({
  projectId: idSchema,
  generatedAt: timestampSchema,
  items: z.array(requirementIntegrationItemSchema).max(5000),
});
export type RequirementIntegrationList = z.infer<typeof requirementIntegrationListSchema>;
