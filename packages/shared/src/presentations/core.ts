import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { presentationThemeOverridesSchema } from "./themes.js";

/**
 * Stage 3.13 AI Presentation Studio contracts (frozen in 3.13.1).
 * Presentations are canonical ProductEntity rows (types PRESENTATION
 * and SLIDE) with structured payloads; the Artifact Engine owns
 * persistence and revisions, Product Brain owns canonical facts.
 * Full slide/element payload schemas land in 3.13.2 (deck.ts); this
 * module fixes statuses, events, and service-contract inputs.
 */

export const PRESENTATION_ENTITY_TYPES = ["PRESENTATION", "SLIDE"] as const;
export type PresentationEntityType = (typeof PRESENTATION_ENTITY_TYPES)[number];

/** Logical slide canvas every layout/theme targets (16:9). */
export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;

export const presentationStatusSchema = z.enum([
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "PUBLISHED",
  "ARCHIVED",
]);
export type PresentationStatus = z.infer<typeof presentationStatusSchema>;

export const PRESENTATION_STATUS_TRANSITIONS: Record<PresentationStatus, PresentationStatus[]> = {
  DRAFT: ["IN_REVIEW", "ARCHIVED"],
  IN_REVIEW: ["APPROVED", "DRAFT", "ARCHIVED"],
  APPROVED: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["ARCHIVED"],
  ARCHIVED: ["DRAFT"],
};

export const presentationTransitionActionSchema = z.enum([
  "submit",
  "approve",
  "publish",
  "archive",
  "reopen",
]);
export type PresentationTransitionAction = z.infer<typeof presentationTransitionActionSchema>;

export const PRESENTATION_TRANSITION_TARGETS: Record<
  PresentationTransitionAction,
  PresentationStatus
> = {
  submit: "IN_REVIEW",
  approve: "APPROVED",
  publish: "PUBLISHED",
  archive: "ARCHIVED",
  reopen: "DRAFT",
};

/** Domain events (blueprint 3.13.1.4); emitted from Wave 9+ hooks. */
export const presentationEventKindSchema = z.enum([
  "presentation.created",
  "presentation.updated",
  "presentation.generated",
  "presentation.approved",
  "presentation.exported",
  "presentation.reference.stale",
  "presentation.review.requested",
]);
export type PresentationEventKind = z.infer<typeof presentationEventKindSchema>;

/** Export formats (execution lands in 3.13.20). */
export const presentationExportFormatSchema = z.enum(["PPTX", "PDF", "PNG", "SVG", "JSON"]);
export type PresentationExportFormat = z.infer<typeof presentationExportFormatSchema>;

export const exportJobStatusSchema = z.enum(["QUEUED", "COMPLETED", "FAILED"]);
export type ExportJobStatus = z.infer<typeof exportJobStatusSchema>;

/** Slide element kinds (blueprint 3.13.2); payload union lands in deck.ts. */
export const slideElementKindSchema = z.enum([
  "TEXT",
  "SHAPE",
  "IMAGE",
  "ICON",
  "CHART",
  "TABLE",
  "DIAGRAM",
  "ROADMAP",
  "METRIC",
  "PRODUCT_REFERENCE",
]);
export type SlideElementKind = z.infer<typeof slideElementKindSchema>;

/** Shared geometry for every slide element (logical 1280x720 canvas). */
export const slideElementBaseSchema = z
  .object({
    id: idSchema,
    kind: slideElementKindSchema,
    x: z.number().finite().min(0).max(10000),
    y: z.number().finite().min(0).max(10000),
    width: z.number().finite().min(1).max(10000),
    height: z.number().finite().min(1).max(10000),
    rotation: z.number().int().min(-360).max(360).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    locked: z.boolean().optional(),
    visible: z.boolean().optional(),
    // 3.13.22: grouping — elements sharing a groupId move/delete
    // together in the editor. Additive + optional.
    groupId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
export type SlideElementBase = z.infer<typeof slideElementBaseSchema>;

/**
 * A link from a slide to a canonical product entity. `capturedVersion`
 * is the source entity version at generation/attach time (Wave 12
 * freshness display compares it against the live version).
 */
export const slideReferenceSchema = z
  .object({
    entityId: idSchema,
    entityType: z.string().trim().min(1).max(64),
    capturedVersion: z.number().int().min(0).nullable().optional(),
  })
  .strict();
export type SlideReference = z.infer<typeof slideReferenceSchema>;

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const createPresentationInputSchema = z
  .object({
    title: shortText(200),
    description: shortText(2000).optional(),
    themeId: idSchema.optional(),
    templateId: idSchema.optional(),
  })
  .strict();
export type CreatePresentationInput = z.infer<typeof createPresentationInputSchema>;

export const updatePresentationInputSchema = z
  .object({
    title: shortText(200).optional(),
    description: shortText(2000).nullable().optional(),
    themeId: idSchema.nullable().optional(),
    themeOverrides: presentationThemeOverridesSchema.nullable().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdatePresentationInput = z.infer<typeof updatePresentationInputSchema>;

export const presentationTransitionInputSchema = z
  .object({
    action: presentationTransitionActionSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type PresentationTransitionInput = z.infer<typeof presentationTransitionInputSchema>;

export const generatePresentationInputSchema = z
  .object({
    goal: shortText(2000),
    audience: shortText(200),
    slideCount: z.number().int().min(1).max(40).optional(),
    sourceEntityIds: z.array(idSchema).max(100).optional(),
    templateId: idSchema.optional(),
  })
  .strict();
export type GeneratePresentationInput = z.infer<typeof generatePresentationInputSchema>;

export const presentationListQuerySchema = z
  .object({
    status: presentationStatusSchema.optional(),
    q: shortText(100).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();
export type PresentationListQuery = z.infer<typeof presentationListQuerySchema>;

/** Deck DTO (blueprint 3.13.2 Presentation schema). */
export const presentationDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    title: shortText(200),
    description: shortText(2000).nullable(),
    status: presentationStatusSchema,
    themeId: idSchema.nullable(),
    themeOverrides: presentationThemeOverridesSchema.nullable(),
    slideIds: z.array(idSchema).max(500),
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    /** 3.13.18: branch lineage (null on group roots / pre-branch decks). */
    branchGroupId: idSchema.nullable().optional(),
    branchOfId: idSchema.nullable().optional(),
    branchName: shortText(200).nullable().optional(),
    /** 3.13.22: source document provenance for split preview. */
    sourceDocumentId: idSchema.nullable().optional(),
  })
  .strict();
export type PresentationDto = z.infer<typeof presentationDtoSchema>;

/** Slide summary DTO (full payload schema lands in 3.13.2). */
export const slideSummaryDtoSchema = z
  .object({
    id: idSchema,
    presentationId: idSchema,
    order: z.number().int().min(0),
    layoutId: idSchema.nullable(),
    elementCount: z.number().int().min(0),
    hasSpeakerNotes: z.boolean(),
    referenceCount: z.number().int().min(0),
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type SlideSummaryDto = z.infer<typeof slideSummaryDtoSchema>;

export const presentationRevisionDtoSchema = z
  .object({
    id: idSchema,
    presentationId: idSchema,
    version: z.number().int().min(1),
    summary: shortText(500).nullable(),
    createdAt: timestampSchema,
    /** 3.13.18: human-given version name (named versions). */
    label: shortText(200).nullable().optional(),
    /** 3.13.18: branch this revision belongs to, when known. */
    branchId: idSchema.nullable().optional(),
  })
  .strict();
export type PresentationRevisionDto = z.infer<typeof presentationRevisionDtoSchema>;

/** Export job DTO (execution lands in 3.13.20). */
export const presentationExportJobDtoSchema = z
  .object({
    id: idSchema,
    presentationId: idSchema,
    format: presentationExportFormatSchema,
    status: exportJobStatusSchema,
    createdAt: timestampSchema,
    /** 3.13.20: deck version the export was rendered from. */
    deckVersion: z.number().int().min(1).optional(),
    fileName: z.string().trim().min(1).max(500).nullable().optional(),
    sizeBytes: z.number().int().min(0).nullable().optional(),
    error: z.string().trim().max(2000).nullable().optional(),
    completedAt: timestampSchema.nullable().optional(),
  })
  .strict();
export type PresentationExportJobDto = z.infer<typeof presentationExportJobDtoSchema>;

/**
 * Service contract (blueprint 3.13.1.3). Production operations enforce
 * authenticated actor context, project authorization, and expected
 * revision checks server-side (expectedVersion on mutations).
 */
export interface PresentationServiceContract {
  create(
    actorUserId: string,
    projectId: string,
    input: CreatePresentationInput,
  ): Promise<PresentationDto>;
  get(actorUserId: string, id: string): Promise<PresentationDto>;
  list(
    actorUserId: string,
    projectId: string,
    query: PresentationListQuery,
  ): Promise<PresentationDto[]>;
  update(actorUserId: string, id: string, input: UpdatePresentationInput): Promise<PresentationDto>;
  generate(
    actorUserId: string,
    projectId: string,
    input: GeneratePresentationInput,
  ): Promise<PresentationDto>;
  exportPresentation(
    actorUserId: string,
    id: string,
    format: PresentationExportFormat,
  ): Promise<PresentationExportJobDto>;
  getHistory(actorUserId: string, id: string): Promise<PresentationRevisionDto[]>;
}
