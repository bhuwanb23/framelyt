import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import {
  roadmapItemStatusSchema,
  roadmapItemTypeSchema,
  roadmapLifecycleStatusSchema,
} from "./core.js";

/**
 * Stage 3.9.19 sharing & export contracts. Server-side formats in
 * v1: JSON, CSV, SVG (PDF/PNG belong to Document/Canvas studios per
 * blueprint integration notes). Audience presets filter both the
 * item set and the field set; source is canonical or a named
 * baseline snapshot.
 */

export const roadmapExportAudienceSchema = z.enum(["EXECUTIVE", "ENGINEERING", "RELEASE"]);
export type RoadmapExportAudience = z.infer<typeof roadmapExportAudienceSchema>;

export const roadmapExportFormatSchema = z.enum(["JSON", "CSV", "SVG"]);
export type RoadmapExportFormat = z.infer<typeof roadmapExportFormatSchema>;

export const roadmapExportQuerySchema = z
  .object({
    format: roadmapExportFormatSchema.default("JSON"),
    audience: roadmapExportAudienceSchema.default("ENGINEERING"),
    baselineId: idSchema.optional(),
  })
  .strict();
export type RoadmapExportQuery = z.infer<typeof roadmapExportQuerySchema>;

export const roadmapExportItemSchema = z
  .object({
    id: idSchema,
    title: z.string(),
    itemType: roadmapItemTypeSchema,
    planningStatus: roadmapItemStatusSchema,
    parentId: idSchema.nullable(),
    priority: z.number().nullable(),
    estimateValue: z.number().nullable(),
    estimateUnit: z.string().nullable(),
    ownerId: idSchema.nullable(),
    startDate: z.string().nullable(),
    endDate: z.string().nullable(),
    targetDate: z.string().nullable(),
    committedDate: z.string().nullable(),
    nowNextLater: z.string().nullable(),
    /** Titles of items this item depends on (engineering audience). */
    dependsOnTitles: z.array(z.string()),
  })
  .strict();
export type RoadmapExportItem = z.infer<typeof roadmapExportItemSchema>;

export const roadmapExportDocumentSchema = z
  .object({
    roadmap: z.object({
      id: idSchema,
      title: z.string(),
      lifecycleStatus: roadmapLifecycleStatusSchema,
    }),
    audience: roadmapExportAudienceSchema,
    source: z.object({
      type: z.enum(["canonical", "baseline"]),
      baselineId: idSchema.nullable(),
      baselineName: z.string().nullable(),
    }),
    generatedAt: timestampSchema,
    summary: z.object({
      itemCount: z.number().int().min(0),
      milestoneCount: z.number().int().min(0),
      releaseCount: z.number().int().min(0),
    }),
    items: z.array(roadmapExportItemSchema),
  })
  .strict();
export type RoadmapExportDocument = z.infer<typeof roadmapExportDocumentSchema>;

export const createRoadmapShareInputSchema = z
  .object({
    /** Days until expiry; 0 = expires immediately; omitted = never. */
    expiresInDays: z.number().int().min(0).max(3650).optional(),
  })
  .strict();
export type CreateRoadmapShareInput = z.infer<typeof createRoadmapShareInputSchema>;

export const roadmapShareCreatedSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    /** Plaintext token — returned exactly once at creation. */
    token: z.string(),
    expiresAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type RoadmapShareCreated = z.infer<typeof roadmapShareCreatedSchema>;

export const roadmapShareStatusSchema = z.enum(["ACTIVE", "EXPIRED", "REVOKED"]);
export type RoadmapShareStatus = z.infer<typeof roadmapShareStatusSchema>;

export const roadmapShareDtoSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    status: roadmapShareStatusSchema,
    expiresAt: timestampSchema.nullable(),
    revokedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapShareDto = z.infer<typeof roadmapShareDtoSchema>;

export const roadmapPublicViewSchema = z
  .object({
    roadmap: z.object({
      id: idSchema,
      title: z.string(),
      lifecycleStatus: roadmapLifecycleStatusSchema,
    }),
    generatedAt: timestampSchema,
    milestones: z.array(
      z
        .object({
          id: idSchema,
          title: z.string(),
          planningStatus: roadmapItemStatusSchema,
          targetDate: z.string().nullable(),
          startDate: z.string().nullable(),
          endDate: z.string().nullable(),
        })
        .strict(),
    ),
    items: z.array(
      z
        .object({
          id: idSchema,
          title: z.string(),
          itemType: roadmapItemTypeSchema,
          planningStatus: roadmapItemStatusSchema,
          nowNextLater: z.string().nullable(),
          startDate: z.string().nullable(),
          endDate: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type RoadmapPublicView = z.infer<typeof roadmapPublicViewSchema>;
