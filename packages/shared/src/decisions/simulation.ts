import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { roadmapScenarioAssumptionsSchema } from "../roadmaps/core.js";
import { simulateRoadmapScenarioOutputSchema } from "../roadmaps/scenarios.js";

/**
 * Stage 3.11.15 Change Simulation contracts (blueprint §19).
 *
 * A simulation replays a change request's hypothetical adjustments
 * over an in-memory clone of a roadmap baseline using the existing
 * deterministic schedule engine (3.9.12/3.9.13). It NEVER modifies
 * canonical product state — the persisted row records whether that
 * invariant held (`canonicalUnchanged`).
 *
 * Scenario vocabulary maps onto roadmap assumptions:
 * - DELAY_RELEASE / delay a milestone → assumptions.delays
 * - REMOVE_FEATURE / REDUCE_SCOPE     → assumptions.excludeItemIds
 * - CHANGE_CAPACITY                   → assumptions.capacityChangePercent
 * - REVERSE_DECISION / REPLACE_TECHNOLOGY / MODIFY_STRATEGY /
 *   CHANGE_PRIORITY                   → expressed as the delays/
 *   exclusions they imply; free-form intent goes in `label`.
 */

export const simulateChangeScenarioKindSchema = z.enum([
  "DELAY",
  "REMOVE_ITEMS",
  "REDUCE_CAPACITY",
  "INCREASE_CAPACITY",
  "COMBINED",
]);
export type SimulateChangeScenarioKind = z.infer<typeof simulateChangeScenarioKindSchema>;

export const simulateChangeInputSchema = z
  .object({
    roadmapId: idSchema,
    kind: simulateChangeScenarioKindSchema,
    label: z.string().trim().min(1).max(300).optional(),
    assumptions: roadmapScenarioAssumptionsSchema.default({}),
    startDate: z.string().trim().min(10).max(30).optional(),
    hoursPerDay: z.number().min(1).max(24).optional(),
  })
  .strict();
export type SimulateChangeInput = z.infer<typeof simulateChangeInputSchema>;

export const changeSimulationDtoSchema = z
  .object({
    id: idSchema,
    changeRequestId: idSchema,
    projectId: idSchema,
    roadmapId: idSchema,
    kind: simulateChangeScenarioKindSchema,
    label: z.string().trim().max(300).nullable(),
    assumptions: roadmapScenarioAssumptionsSchema,
    output: simulateRoadmapScenarioOutputSchema,
    canonicalUnchanged: z.boolean(),
    createdBy: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type ChangeSimulationDto = z.infer<typeof changeSimulationDtoSchema>;
