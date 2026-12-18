import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

import { researchSourceKindSchema, researchTrustSchema } from "./source.js";

/** Research event names (3.5.1.4). Payloads carry ids, never secrets. */
export const researchEventTypeSchema = z.enum([
  "research.session.created",
  "research.plan.ready",
  "research.plan.approved",
  "research.run.started",
  "research.source.captured",
  "research.finding.created",
  "research.run.completed",
  "research.run.failed",
  "research.run.cancelled",
  "research.report.generated",
]);
export type ResearchEventType = z.infer<typeof researchEventTypeSchema>;

export const RESEARCH_EVENT_TYPES = researchEventTypeSchema.options;

/* ------------------------------------------------------------------ */
/* Stage 3.5.6: source acquisition pipeline contracts                  */
/* ------------------------------------------------------------------ */

export const acquireResearchSourceRequestSchema = z
  .object({
    url: z.string().trim().url().max(2000),
    trust: researchTrustSchema.default("UNVERIFIED"),
    title: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type AcquireResearchSourceRequestInput = z.input<typeof acquireResearchSourceRequestSchema>;

export const discoverResearchSourcesRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(500),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict();
export type DiscoverResearchSourcesRequestInput = z.input<
  typeof discoverResearchSourcesRequestSchema
>;

export const discoveredResearchSourceSchema = z.object({
  title: z.string(),
  url: z.string().url(),
  snippet: z.string(),
  retrievedAt: timestampSchema,
  canonicalUrl: z.string().url(),
  alreadyCaptured: z.boolean(),
});
export type DiscoveredResearchSource = z.infer<typeof discoveredResearchSourceSchema>;

/* ------------------------------------------------------------------ */
/* Stage 3.5.7: evidence repository contracts                          */
/* ------------------------------------------------------------------ */
