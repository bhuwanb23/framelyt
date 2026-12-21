import { z } from "zod";

/**
 * Stage 3.7 domain events (3.7.1). Names only — the existing audit/event
 * plumbing carries payloads; these constants keep producers and any future
 * subscribers from drifting on spelling.
 */
export const IDEATION_EVENT = {
  ideaCreated: "idea.created",
  ideaUpdated: "idea.updated",
  conceptGenerated: "concept.generated",
  conceptEvaluated: "concept.evaluated",
  conceptSelected: "concept.selected",
  hypothesisCreated: "hypothesis.created",
  experimentProposed: "experiment.proposed",
  ideaConverted: "idea.converted",
} as const;
export type IdeationEventName = (typeof IDEATION_EVENT)[keyof typeof IDEATION_EVENT];

export const ideationEventNameSchema = z.enum([
  IDEATION_EVENT.ideaCreated,
  IDEATION_EVENT.ideaUpdated,
  IDEATION_EVENT.conceptGenerated,
  IDEATION_EVENT.conceptEvaluated,
  IDEATION_EVENT.conceptSelected,
  IDEATION_EVENT.hypothesisCreated,
  IDEATION_EVENT.experimentProposed,
  IDEATION_EVENT.ideaConverted,
]);
