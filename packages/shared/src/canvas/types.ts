import { z } from "zod";

/**
 * 3.6.1 canvas architecture: canvas/renderer types and renderer adapter
 * contracts. Both renderers (freeform + structured) share one document
 * model, one persistence path, and one authorization model; only the
 * editing surface differs. Renderer types are named for the swap path:
 * a future tldraw adapter would register as FREEFORM_TLDRAW and React
 * Flow as STRUCTURED_REACT_FLOW without touching stored documents.
 */
export const canvasTypeSchema = z.enum([
  "FREEFORM",
  "FLOWCHART",
  "USER_FLOW",
  "MIND_MAP",
  "USER_JOURNEY",
  "ARCHITECTURE",
  "DEPENDENCY_GRAPH",
  "OPPORTUNITY_TREE",
  "PROCESS_MAP",
  "CUSTOM",
]);
export type CanvasType = z.infer<typeof canvasTypeSchema>;

export const canvasRendererTypeSchema = z.enum(["FREEFORM_SVG", "STRUCTURED_SVG"]);
export type CanvasRendererType = z.infer<typeof canvasRendererTypeSchema>;

/** Default renderer per canvas type (structured types open in the diagram editor). */
export const STRUCTURED_CANVAS_TYPES: ReadonlySet<CanvasType> = new Set([
  "FLOWCHART",
  "USER_FLOW",
  "MIND_MAP",
  "USER_JOURNEY",
  "ARCHITECTURE",
  "DEPENDENCY_GRAPH",
  "OPPORTUNITY_TREE",
  "PROCESS_MAP",
]);

export function defaultRendererForCanvasType(type: CanvasType): CanvasRendererType {
  return STRUCTURED_CANVAS_TYPES.has(type) ? "STRUCTURED_SVG" : "FREEFORM_SVG";
}

export const canvasBackgroundSchema = z
  .object({
    color: z.string().trim().max(32).optional(),
    style: z.enum(["NONE", "DOTS", "GRID"]).default("NONE"),
  })
  .strict();
export type CanvasBackground = z.infer<typeof canvasBackgroundSchema>;

/**
 * Renderer adapter contract: what a renderer must declare so the studio
 * can route a canvas to it and warn before dropping unsupported content.
 * The custom SVG adapters (3.6.3/3.6.4) implement this shape in the web
 * app; tldraw/React Flow adapters can implement it later unchanged.
 */
export interface CanvasRendererAdapterContract {
  rendererType: CanvasRendererType;
  /** Element `type` values this renderer can display/edit. */
  supportedElementTypes: readonly string[];
  /** Connection `kind` values this renderer can draw. */
  supportedConnectionKinds: readonly string[];
  /** Whether freeform positioning (any x/y) is the editing model. */
  freeformPositioning: boolean;
}

export const FREEFORM_SVG_ADAPTER: CanvasRendererAdapterContract = {
  rendererType: "FREEFORM_SVG",
  supportedElementTypes: ["sticky", "text", "shape", "draw", "image", "frame", "product-card"],
  supportedConnectionKinds: ["STRAIGHT", "CURVED", "ELBOW"],
  freeformPositioning: true,
};

export const STRUCTURED_SVG_ADAPTER: CanvasRendererAdapterContract = {
  rendererType: "STRUCTURED_SVG",
  supportedElementTypes: ["node", "product-card", "frame", "text", "shape"],
  supportedConnectionKinds: ["STRAIGHT", "CURVED", "ELBOW"],
  freeformPositioning: false,
};

export const RENDERER_ADAPTERS: Record<CanvasRendererType, CanvasRendererAdapterContract> = {
  FREEFORM_SVG: FREEFORM_SVG_ADAPTER,
  STRUCTURED_SVG: STRUCTURED_SVG_ADAPTER,
};
