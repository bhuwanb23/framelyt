import { z } from "zod";
import { idSchema } from "../schemas.js";

/**
 * 3.6.1 visual element model: one discriminated union for everything that
 * can sit on a canvas. Design rule (blueprint §6): not every object is a
 * graph node — freehand strokes, images and annotations are first-class
 * elements distinct from structured `node`s. Each element type carries
 * its own validated `content` schema; common placement fields live on
 * the base object.
 */
export const canvasPositionSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict();
export type CanvasPosition = z.infer<typeof canvasPositionSchema>;

export const canvasSizeSchema = z
  .object({
    width: z.number().finite().positive().max(20000),
    height: z.number().finite().positive().max(20000),
  })
  .strict();
export type CanvasSize = z.infer<typeof canvasSizeSchema>;

const shortText = (max: number) => z.string().trim().max(max);
const colorText = z.string().trim().min(1).max(32);

/**
 * 3.6.11 Product Brain link typing, declared above the base fields so
 * every element type can carry a link. `entityType` mirrors the linked
 * ProductEntity type; LIVE links track the entity's current version,
 * PINNED links stay at `referencedVersion` until the user refreshes.
 */
export const productCardEntityTypeSchema = z.enum([
  "REQUIREMENT",
  "FEATURE",
  "DECISION",
  "INSIGHT",
  "OPPORTUNITY",
  "TASK",
  "MILESTONE",
  "METRIC",
  "RISK",
]);
export type ProductCardEntityType = z.infer<typeof productCardEntityTypeSchema>;

const elementBase = {
  id: idSchema,
  position: canvasPositionSchema,
  size: canvasSizeSchema.optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  locked: z.boolean().optional(),
  /** Container (frame/group) element id this element belongs to, if any. */
  groupId: idSchema.nullable().optional(),
  /** Linked Product Brain entity (3.6.11). */
  productEntityId: idSchema.nullable().optional(),
  entityType: productCardEntityTypeSchema.optional(),
  linkMode: z.enum(["LIVE", "PINNED"]).optional(),
  referencedVersion: z.number().int().min(0).optional(),
  lastSyncedVersion: z.number().int().min(0).optional(),
  /** 3.6.14: artifact this element was converted from, + its source block. */
  sourceArtifactId: idSchema.optional(),
  sourceBlockId: z.string().trim().min(1).max(200).optional(),
};

export const stickyContentSchema = z
  .object({ text: shortText(2000), color: colorText.optional() })
  .strict();
export const textContentSchema = z
  .object({
    text: shortText(4000),
    fontSize: z.number().finite().positive().max(200).optional(),
    color: colorText.optional(),
    align: z.enum(["LEFT", "CENTER", "RIGHT"]).optional(),
  })
  .strict();
export const shapeKindSchema = z.enum([
  "RECTANGLE",
  "ROUNDED_RECTANGLE",
  "ELLIPSE",
  "DIAMOND",
  "TRIANGLE",
  "PARALLELOGRAM",
  "HEXAGON",
]);
export const shapeContentSchema = z
  .object({
    shape: shapeKindSchema,
    label: shortText(500).optional(),
    fill: colorText.optional(),
    stroke: colorText.optional(),
    strokeWidth: z.number().finite().min(0).max(50).optional(),
  })
  .strict();
export const drawPointSchema = z
  .object({ x: z.number().finite(), y: z.number().finite() })
  .strict();
export const drawContentSchema = z
  .object({
    points: z.array(drawPointSchema).min(2).max(5000),
    color: colorText.optional(),
    strokeWidth: z.number().finite().positive().max(50).optional(),
  })
  .strict();
export const imageContentSchema = z
  .object({
    url: z.string().trim().url().max(4000),
    alt: shortText(500).optional(),
  })
  .strict();
export const frameContentSchema = z
  .object({
    title: shortText(500),
    color: colorText.optional(),
  })
  .strict();

/** Product-card snapshot: fields copied at placement/link time (3.6.11 refreshes LIVE links). */

export const productCardSnapshotSchema = z
  .object({
    title: shortText(500),
    status: shortText(100).optional(),
    priority: shortText(100).optional(),
    owner: shortText(200).optional(),
    linkedCount: z.number().int().min(0).max(100000).optional(),
    version: z.number().int().min(0).optional(),
  })
  .strict();
export type ProductCardSnapshot = z.infer<typeof productCardSnapshotSchema>;

export const productCardContentSchema = z
  .object({
    entityType: productCardEntityTypeSchema,
    snapshot: productCardSnapshotSchema,
  })
  .strict();

export const nodeKindSchema = z.enum([
  "START",
  "END",
  "PROCESS",
  "DECISION",
  "SUBPROCESS",
  "DOCUMENT",
  "DATABASE",
  "TERMINAL",
  "INPUT_OUTPUT",
  "CUSTOM",
]);
export type DiagramNodeKind = z.infer<typeof nodeKindSchema>;

export const nodePortSchema = z
  .object({
    id: idSchema,
    label: shortText(200).optional(),
    side: z.enum(["TOP", "RIGHT", "BOTTOM", "LEFT"]).optional(),
  })
  .strict();

export const nodeContentSchema = z
  .object({
    label: shortText(1000),
    nodeKind: nodeKindSchema.default("PROCESS"),
    ports: z.array(nodePortSchema).max(12).optional(),
    status: shortText(100).optional(),
  })
  .strict();

export const canvasElementSchema = z.discriminatedUnion("type", [
  z.object({ ...elementBase, type: z.literal("sticky"), content: stickyContentSchema }).strict(),
  z.object({ ...elementBase, type: z.literal("text"), content: textContentSchema }).strict(),
  z.object({ ...elementBase, type: z.literal("shape"), content: shapeContentSchema }).strict(),
  z.object({ ...elementBase, type: z.literal("draw"), content: drawContentSchema }).strict(),
  z.object({ ...elementBase, type: z.literal("image"), content: imageContentSchema }).strict(),
  z.object({ ...elementBase, type: z.literal("frame"), content: frameContentSchema }).strict(),
  z
    .object({ ...elementBase, type: z.literal("product-card"), content: productCardContentSchema })
    .strict(),
  z.object({ ...elementBase, type: z.literal("node"), content: nodeContentSchema }).strict(),
]);
export type CanvasElement = z.infer<typeof canvasElementSchema>;
export type CanvasElementType = CanvasElement["type"];
