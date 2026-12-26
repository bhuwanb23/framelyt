import { z } from "zod";
import { idSchema } from "../schemas.js";
import { presentationDtoSchema } from "./core.js";
import { presentationOutlineSchema } from "./narrative.js";

/**
 * Stage 3.13.14: cross-studio presentation generation.
 *
 * Each source studio contributes a bounded, id-cited context set
 * (the anchor entity plus same-kind peers, roadmap items for a
 * roadmap anchor, relationship neighbours for the impact graph).
 * The assembled ids feed the existing narrative pipeline through
 * its generic `entityIds` input, so grounding/validation behaviour
 * is identical to goal-driven outlines.
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const presentationSourceKindSchema = z.enum([
  "RESEARCH",
  "IDEATION",
  "REQUIREMENTS",
  "ROADMAP",
  "TASKS",
  "DECISIONS",
  "GRAPH",
]);
export type PresentationSourceKind = z.infer<typeof presentationSourceKindSchema>;

/** Product entity types each studio contributes (GRAPH = any anchor-derived set). */
export const SOURCE_KIND_ENTITY_TYPES: Record<PresentationSourceKind, string[]> = {
  RESEARCH: ["INSIGHT", "SOURCE", "OPPORTUNITY"],
  IDEATION: ["OPPORTUNITY", "FEATURE"],
  REQUIREMENTS: ["REQUIREMENT", "FEATURE"],
  ROADMAP: ["ROADMAP", "ROADMAP_ITEM", "MILESTONE"],
  TASKS: ["TASK"],
  DECISIONS: ["DECISION"],
  GRAPH: [
    "PRODUCT",
    "SOURCE",
    "INSIGHT",
    "OPPORTUNITY",
    "GOAL",
    "REQUIREMENT",
    "FEATURE",
    "DECISION",
    "TASK",
    "MILESTONE",
    "METRIC",
    "ASSUMPTION",
    "RISK",
    "ROADMAP",
    "ROADMAP_ITEM",
  ],
};

/** Default narrative goal per studio when the caller supplies none. */
export const SOURCE_KIND_DEFAULT_GOALS: Record<PresentationSourceKind, string> = {
  RESEARCH: "Market research findings review for stakeholders",
  IDEATION: "Concept pitch for the selected opportunity",
  REQUIREMENTS: "MVP scope presentation for the selected requirements",
  ROADMAP: "Roadmap review of the selected roadmap and its milestones",
  TASKS: "Sprint review of the selected tasks and their progress",
  DECISIONS: "Decision proposal review for stakeholders",
  GRAPH: "Change impact presentation for the selected product area",
};

export const generateFromSourceInputSchema = z
  .object({
    sourceKind: presentationSourceKindSchema,
    /** Optional anchor entity; kind-wide generation when omitted. */
    sourceId: idSchema.optional(),
    audience: shortText(200).optional(),
    slideCount: z.number().int().min(3).max(20).optional(),
    goal: z.string().trim().min(10).max(2000).optional(),
  })
  .strict();
export type GenerateFromSourceInput = z.infer<typeof generateFromSourceInputSchema>;

export const generateFromSourceResultSchema = z
  .object({
    deck: presentationDtoSchema,
    outline: presentationOutlineSchema,
    contextEntityIds: z.array(idSchema).max(30),
  })
  .strict();
export type GenerateFromSourceResult = z.infer<typeof generateFromSourceResultSchema>;
