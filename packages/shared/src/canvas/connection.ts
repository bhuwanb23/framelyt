import { z } from "zod";
import { idSchema } from "../schemas.js";
import { canvasBackgroundSchema } from "./types.js";
import { canvasElementSchema } from "./element.js";

/**
 * 3.6.1 connections + the versioned canvas document.
 *
 * A `CanvasDocument` is the complete editable state saved per revision:
 * elements (array order = z-order), connections between them, and the
 * canvas background. Cross-reference integrity (targets exist, ports
 * exist, ids unique) is enforced by `validateCanvasDocument` in
 * validate.ts — the same pure check runs client-side, server-side on
 * save, and over template output.
 */
export const canvasConnectionKindSchema = z.enum(["STRAIGHT", "CURVED", "ELBOW"]);
export type CanvasConnectionKind = z.infer<typeof canvasConnectionKindSchema>;

export const canvasConnectionStyleSchema = z.enum(["SOLID", "DASHED"]);
export const canvasArrowSchema = z.enum(["NONE", "ARROW", "FILLED_ARROW"]);

export const canvasConnectionSchema = z
  .object({
    id: idSchema,
    fromElementId: idSchema,
    toElementId: idSchema,
    fromPortId: idSchema.nullable().optional(),
    toPortId: idSchema.nullable().optional(),
    label: z.string().trim().max(1000).optional(),
    kind: canvasConnectionKindSchema.default("CURVED"),
    style: canvasConnectionStyleSchema.default("SOLID"),
    startArrow: canvasArrowSchema.default("NONE"),
    endArrow: canvasArrowSchema.default("ARROW"),
    color: z.string().trim().min(1).max(32).optional(),
    /** Linked Product Brain entity (3.6.11). */
    productEntityId: idSchema.nullable().optional(),
    /** 3.6.14: how this relationship is grounded in the source artifact. */
    provenance: z.enum(["EXPLICIT", "INFERRED", "MISSING"]).optional(),
    sourceBlockId: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type CanvasConnection = z.infer<typeof canvasConnectionSchema>;

export const canvasDocumentSchema = z
  .object({
    schemaVersion: z.literal(1),
    elements: z.array(canvasElementSchema).max(20000),
    connections: z.array(canvasConnectionSchema).max(40000),
    background: canvasBackgroundSchema.optional(),
  })
  .strict();
export type CanvasDocument = z.infer<typeof canvasDocumentSchema>;

export function emptyCanvasDocument(): CanvasDocument {
  return { schemaVersion: 1, elements: [], connections: [] };
}
