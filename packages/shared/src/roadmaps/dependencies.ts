import { z } from "zod";
import { idSchema } from "../schemas.js";

/**
 * Stage 3.9.9 dependency contracts. Storage is always the canonical
 * DEPENDS_ON direction on the Relationship engine (source depends on
 * target); the BLOCKS input direction is inverted at the service boundary
 * so there is exactly one edge representation.
 */
export const roadmapDependencyDirectionSchema = z.enum(["DEPENDS_ON", "BLOCKS"]);
export type RoadmapDependencyDirection = z.infer<typeof roadmapDependencyDirectionSchema>;

export const createRoadmapDependencyInputSchema = z
  .object({
    targetId: idSchema,
    direction: roadmapDependencyDirectionSchema,
  })
  .strict();
export type CreateRoadmapDependencyInput = z.infer<typeof createRoadmapDependencyInputSchema>;

export const roadmapDependencyDtoSchema = z
  .object({
    id: idSchema,
    /** The dependent item (source depends on target). */
    sourceId: idSchema,
    sourceTitle: z.string(),
    /** The item being depended on. */
    targetId: idSchema,
    targetTitle: z.string(),
  })
  .strict();
export type RoadmapDependencyDto = z.infer<typeof roadmapDependencyDtoSchema>;

export const roadmapDependencyBlockerSchema = z
  .object({
    itemId: idSchema,
    itemTitle: z.string(),
    /** Direct dependencies not yet COMPLETED. */
    blockedBy: z.array(z.object({ itemId: idSchema, itemTitle: z.string() }).strict()),
  })
  .strict();
export type RoadmapDependencyBlocker = z.infer<typeof roadmapDependencyBlockerSchema>;

export const roadmapDependencyItemAnalysisSchema = z
  .object({
    itemId: idSchema,
    /** Transitive dependencies (things this item needs first). */
    upstream: z.array(idSchema),
    /** Transitive dependents (things that need this item). */
    downstream: z.array(idSchema),
  })
  .strict();
export type RoadmapDependencyItemAnalysis = z.infer<typeof roadmapDependencyItemAnalysisSchema>;

export const roadmapDependencyAnalysisSchema = z
  .object({
    roadmapId: idSchema,
    hasCycle: z.boolean(),
    /**
     * Longest DEPENDS_ON chain by summed estimateValue (missing estimates
     * count 0), ordered deepest dependent first, root dependency last.
     */
    criticalPath: z.array(idSchema),
    blockers: z.array(roadmapDependencyBlockerSchema),
    items: z.array(roadmapDependencyItemAnalysisSchema),
  })
  .strict();
export type RoadmapDependencyAnalysis = z.infer<typeof roadmapDependencyAnalysisSchema>;
