import { z } from "zod";

/**
 * Stage 3.13.11: live visual bindings.
 *
 * ROADMAP / METRIC / PRODUCT_REFERENCE slide elements store only a
 * binding (entity id); the server resolves current values at render
 * time through the visuals read-model so slides never embed stale
 * copies. CHART / TABLE / DIAGRAM carry inline data and render
 * client-side without a round trip. A binding that no longer
 * resolves (deleted or cross-project entity) reports `missing` so
 * the renderer shows a placeholder instead of crashing.
 */

export const visualResolutionKindSchema = z.enum(["ROADMAP", "METRIC", "PRODUCT_REFERENCE"]);
export type VisualResolutionKind = z.infer<typeof visualResolutionKindSchema>;

export const visualItemSchema = z
  .object({
    label: z.string().trim().min(1).max(300),
    status: z.string().trim().min(1).max(64).nullable().optional(),
  })
  .strict();
export type VisualItem = z.infer<typeof visualItemSchema>;

export const visualResolutionSchema = z
  .object({
    elementId: z.string().trim().min(1).max(200),
    kind: visualResolutionKindSchema,
    status: z.enum(["ok", "missing"]),
    /** Resolved display title (roadmap name, entity title, or metric label). */
    title: z.string().trim().max(500).optional(),
    /** METRIC: the resolved value, stringified for display. */
    value: z.string().trim().max(500).optional(),
    /** ROADMAP: milestone/item strip entries in display order. */
    items: z.array(visualItemSchema).max(24).optional(),
  })
  .strict();
export type VisualResolution = z.infer<typeof visualResolutionSchema>;

export const slideVisualsResponseSchema = z
  .object({
    visuals: z.array(visualResolutionSchema).max(200),
  })
  .strict();
export type SlideVisualsResponse = z.infer<typeof slideVisualsResponseSchema>;

/** Element kinds whose rendering needs server resolution. */
export const BOUND_VISUAL_KINDS: VisualResolutionKind[] = [
  "ROADMAP",
  "METRIC",
  "PRODUCT_REFERENCE",
];
