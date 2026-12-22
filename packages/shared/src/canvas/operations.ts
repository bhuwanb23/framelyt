import { z } from "zod";
import { idSchema } from "../schemas.js";
import { canvasElementSchema, canvasPositionSchema } from "./element.js";
import { canvasConnectionSchema } from "./connection.js";

/**
 * 3.6.1 visual operation contracts.
 *
 * Operations are the one mutation vocabulary shared by human editing
 * (3.6.3/3.6.4 store actions) and future AI editing (3.6.9): every batch
 * carries the `baseRevision` it was computed against, so stale operations
 * can be rejected instead of corrupting a newer revision (blueprint
 * §13 safety model). Applying operations lands with the AI editor in
 * 3.6.9; these schemas lock the wire shape now.
 */
export const visualOperationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ADD_ELEMENT"), element: canvasElementSchema }).strict(),
  z.object({ kind: z.literal("REMOVE_ELEMENT"), elementId: idSchema }).strict(),
  z
    .object({
      kind: z.literal("UPDATE_ELEMENT"),
      elementId: idSchema,
      /** Partial element patch (position/size/content fields merged by applier). */
      patch: z.record(z.string(), z.unknown()).refine((v) => Object.keys(v).length > 0, {
        message: "patch must not be empty",
      }),
    })
    .strict(),
  z
    .object({
      kind: z.literal("MOVE_ELEMENT"),
      elementId: idSchema,
      position: canvasPositionSchema,
    })
    .strict(),
  z.object({ kind: z.literal("CONNECT"), connection: canvasConnectionSchema }).strict(),
  z.object({ kind: z.literal("DISCONNECT"), connectionId: idSchema }).strict(),
  z
    .object({
      kind: z.literal("GROUP_ELEMENTS"),
      elementIds: z.array(idSchema).min(1).max(500),
      /** Frame element created to hold the group. */
      frameElement: canvasElementSchema,
    })
    .strict(),
  z.object({ kind: z.literal("UNGROUP"), groupId: idSchema }).strict(),
  z
    .object({
      kind: z.literal("SET_LAYOUT"),
      layout: z.enum(["LAYERED", "GRID", "RADIAL", "TREE", "SWIMLANE"]),
      elementIds: z.array(idSchema).max(20000).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("LINK_ENTITY"),
      elementId: idSchema,
      productEntityId: idSchema,
      entityType: z.enum([
        "REQUIREMENT",
        "FEATURE",
        "DECISION",
        "INSIGHT",
        "OPPORTUNITY",
        "TASK",
        "MILESTONE",
        "METRIC",
        "RISK",
      ]),
      /** 3.6.11/3.6.12: link behavior + version bookkeeping (refresh touches). */
      linkMode: z.enum(["LIVE", "PINNED"]).optional(),
      referencedVersion: z.number().int().min(0).optional(),
      lastSyncedVersion: z.number().int().min(0).optional(),
    })
    .strict(),
]);
export type VisualOperation = z.infer<typeof visualOperationSchema>;

export const visualOperationBatchSchema = z
  .object({
    baseRevision: z.number().int().min(1),
    operations: z.array(visualOperationSchema).min(1).max(500),
  })
  .strict();
export type VisualOperationBatch = z.infer<typeof visualOperationBatchSchema>;
