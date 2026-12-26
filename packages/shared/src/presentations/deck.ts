import { z } from "zod";
import { idSchema } from "../schemas.js";
import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  presentationStatusSchema,
  slideElementBaseSchema,
  slideReferenceSchema,
} from "./core.js";
import { presentationThemeOverridesSchema } from "./themes.js";
import { speakerNotesPackSchema } from "./notes.js";

/**
 * Stage 3.13.2 data model: hybrid PRESENTATION/SLIDE payloads.
 * Element payloads stay lean — live entities are referenced by id,
 * never copied. Geometry uses the logical 1280x720 canvas from core.
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);
const colorText = z.string().trim().min(1).max(32);

export const chartDataSchema = z
  .object({
    labels: z.array(shortText(50)).max(24),
    values: z.array(z.number().finite()).max(24),
  })
  .strict()
  .refine((d) => d.labels.length === d.values.length, {
    message: "chart labels and values must have equal length",
  });
export type ChartData = z.infer<typeof chartDataSchema>;

export const diagramNodeSchema = z
  .object({
    id: shortText(64),
    label: shortText(200),
  })
  .strict();
export type DiagramNode = z.infer<typeof diagramNodeSchema>;

export const diagramEdgeSchema = z
  .object({
    from: shortText(64),
    to: shortText(64),
    label: shortText(200).optional(),
  })
  .strict();
export type DiagramEdge = z.infer<typeof diagramEdgeSchema>;

export const textSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("TEXT"),
    text: z.string().trim().min(1).max(5000),
    fontSize: z.number().int().min(8).max(400).optional(),
    fontWeight: z.enum(["normal", "medium", "semibold", "bold"]).optional(),
    align: z.enum(["left", "center", "right"]).optional(),
    color: colorText.optional(),
  })
  .strict();
export type TextSlideElement = z.infer<typeof textSlideElementSchema>;

export const shapeSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("SHAPE"),
    shape: z.enum(["RECT", "ROUNDED", "ELLIPSE", "LINE"]),
    fill: colorText.optional(),
    stroke: colorText.optional(),
    strokeWidth: z.number().int().min(0).max(24).optional(),
  })
  .strict();
export type ShapeSlideElement = z.infer<typeof shapeSlideElementSchema>;

/**
 * 3.13.23: IMAGE src allowlist — http(s) URLs or raster/SVG
 * data URIs only. Rejects javascript:, data:text/html,
 * protocol-relative-ish junk, and non-image schemes so slide
 * payloads can never smuggle active content into renderers,
 * exports, or the public share page.
 */
export function isAllowedImageSrc(src: string): boolean {
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(src)) return true;
  try {
    const url = new URL(src);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export const imageSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("IMAGE"),
    src: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .refine(isAllowedImageSrc, "IMAGE src must be an http(s) URL or image data URI"),
    alt: shortText(200).optional(),
  })
  .strict();
export type ImageSlideElement = z.infer<typeof imageSlideElementSchema>;

export const iconSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("ICON"),
    icon: shortText(64),
  })
  .strict();
export type IconSlideElement = z.infer<typeof iconSlideElementSchema>;

export const chartSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("CHART"),
    chartType: z.enum(["BAR", "LINE", "PIE"]),
    title: shortText(200).optional(),
    data: chartDataSchema,
  })
  .strict();
export type ChartSlideElement = z.infer<typeof chartSlideElementSchema>;

export const tableSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("TABLE"),
    headers: z.array(shortText(100)).max(12).optional(),
    rows: z.array(z.array(shortText(500)).max(8)).max(24),
  })
  .strict();
export type TableSlideElement = z.infer<typeof tableSlideElementSchema>;

export const diagramSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("DIAGRAM"),
    title: shortText(200).optional(),
    nodes: z.array(diagramNodeSchema).min(1).max(50),
    edges: z.array(diagramEdgeSchema).max(100),
  })
  .strict();
export type DiagramSlideElement = z.infer<typeof diagramSlideElementSchema>;

export const roadmapSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("ROADMAP"),
    roadmapId: idSchema,
    title: shortText(200).optional(),
  })
  .strict();
export type RoadmapSlideElement = z.infer<typeof roadmapSlideElementSchema>;

export const metricSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("METRIC"),
    entityId: idSchema,
    metricKey: shortText(100),
    label: shortText(200).optional(),
  })
  .strict();
export type MetricSlideElement = z.infer<typeof metricSlideElementSchema>;

export const productReferenceSlideElementSchema = slideElementBaseSchema
  .extend({
    kind: z.literal("PRODUCT_REFERENCE"),
    entityId: idSchema,
    entityType: shortText(64),
    label: shortText(200).optional(),
  })
  .strict();
export type ProductReferenceSlideElement = z.infer<typeof productReferenceSlideElementSchema>;

export const slideElementSchema = z.discriminatedUnion("kind", [
  textSlideElementSchema,
  shapeSlideElementSchema,
  imageSlideElementSchema,
  iconSlideElementSchema,
  chartSlideElementSchema,
  tableSlideElementSchema,
  diagramSlideElementSchema,
  roadmapSlideElementSchema,
  metricSlideElementSchema,
  productReferenceSlideElementSchema,
]);
export type SlideElement = z.infer<typeof slideElementSchema>;

/** True when the element fits fully inside the logical slide canvas. */
export function isElementWithinSlide(element: SlideElement): boolean {
  return (
    element.x >= 0 &&
    element.y >= 0 &&
    element.x + element.width <= SLIDE_WIDTH &&
    element.y + element.height <= SLIDE_HEIGHT
  );
}

/** Ids of elements extending outside the logical slide canvas. */
export function findOutOfBoundsElementIds(elements: SlideElement[]): string[] {
  return elements.filter((el) => !isElementWithinSlide(el)).map((el) => el.id);
}

/** Canonical deck payload (entity title stays the column value). */
export const presentationPayloadSchema = z
  .object({
    description: shortText(2000).nullable().optional(),
    lifecycleStatus: presentationStatusSchema,
    themeId: idSchema.nullable().optional(),
    themeOverrides: presentationThemeOverridesSchema.nullable().optional(),
    templateId: idSchema.nullable().optional(),
    /** 3.13.9: idempotency keys of completed generation runs. */
    generationKeys: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
    /** 3.13.13: Document Studio document this deck was converted from. */
    sourceDocumentId: idSchema.nullable().optional(),
    /** 3.13.14: cross-studio provenance (kind + anchor entity). */
    sourceKind: z.string().trim().min(1).max(64).nullable().optional(),
    sourceAnchorId: idSchema.nullable().optional(),
    slideIds: z.array(idSchema).max(500),
    /** 3.13.15: deck-level speaker-notes pack (summary, Q&A, checklist). */
    notesPack: speakerNotesPackSchema.nullable().optional(),
    /** 3.13.18: branch lineage (clone-based branches share a group root). */
    branchGroupId: idSchema.nullable().optional(),
    branchOfId: idSchema.nullable().optional(),
    branchName: shortText(200).nullable().optional(),
  })
  .strict();
export type PresentationPayload = z.infer<typeof presentationPayloadSchema>;

/** Canonical slide payload. */
export const slidePayloadSchema = z
  .object({
    presentationId: idSchema,
    order: z.number().int().min(0),
    layoutId: idSchema.nullable().optional(),
    /** 3.13.9: outline slide this slide was generated from, when known. */
    outlineSlideId: idSchema.nullable().optional(),
    elements: z.array(slideElementSchema).max(200),
    speakerNotes: z.string().trim().max(10000).nullable().optional(),
    references: z.array(slideReferenceSchema).max(100).optional(),
  })
  .strict();
export type SlidePayload = z.infer<typeof slidePayloadSchema>;

/** expectedVersion is the DECK version (structural change). */
export const createSlideInputSchema = z
  .object({
    layoutId: idSchema.nullable().optional(),
    speakerNotes: z.string().trim().max(10000).nullable().optional(),
    elements: z.array(slideElementSchema).max(200).optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type CreateSlideInput = z.infer<typeof createSlideInputSchema>;

/** expectedVersion is the SLIDE version (content change). */
export const updateSlideInputSchema = z
  .object({
    layoutId: idSchema.nullable().optional(),
    speakerNotes: z.string().trim().max(10000).nullable().optional(),
    elements: z.array(slideElementSchema).max(200).optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateSlideInput = z.infer<typeof updateSlideInputSchema>;

export const deleteSlideInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type DeleteSlideInput = z.infer<typeof deleteSlideInputSchema>;

/** Add/replace one element; expectedVersion is the SLIDE version. */
export const upsertSlideElementInputSchema = z
  .object({
    element: slideElementSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpsertSlideElementInput = z.infer<typeof upsertSlideElementInputSchema>;

export const deleteSlideElementInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type DeleteSlideElementInput = z.infer<typeof deleteSlideElementInputSchema>;

/** Full-order replacement: client sends the complete new slide order. */
export const reorderSlidesInputSchema = z
  .object({
    slideIds: z.array(idSchema).min(1).max(500),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type ReorderSlidesInput = z.infer<typeof reorderSlidesInputSchema>;

/**
 * Validate a full-order replacement against the current slide ids.
 * Returns the ordered ids, or null when the sets differ (stale client).
 */
export function reorderSlideIds(current: string[], ordered: string[]): string[] | null {
  if (current.length !== ordered.length) return null;
  const seen = new Set<string>();
  for (const id of ordered) {
    if (seen.has(id) || !current.includes(id)) return null;
    seen.add(id);
  }
  return [...ordered];
}
