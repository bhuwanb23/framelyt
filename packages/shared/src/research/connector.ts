import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

/** 3.5.5: connector descriptors and health. Env var NAMES only, never values. */
export const researchConnectorKindSchema = z.enum([
  "WEB_SEARCH",
  "WEB_FETCH",
  "NEWS_SEARCH",
  "OFFICIAL_WEBSITE",
  "DOCUMENTATION",
  "RESEARCH_REPOSITORY",
  "USER_UPLOAD",
]);
export type ResearchConnectorKind = z.infer<typeof researchConnectorKindSchema>;

export const researchConnectorInfoSchema = z.object({
  id: idSchema,
  label: z.string(),
  kind: researchConnectorKindSchema,
  description: z.string(),
  capabilities: z.object({ search: z.boolean(), fetch: z.boolean() }),
  configured: z.boolean(),
  status: z.enum(["ready", "not_configured"]),
  requires: z.array(z.string()),
  rateLimitPerMin: z.number().int().min(1).nullable(),
});
export type ResearchConnectorInfo = z.infer<typeof researchConnectorInfoSchema>;

export const researchConnectorHealthSchema = z.object({
  checkedAt: timestampSchema,
  connectors: z.array(researchConnectorInfoSchema),
});
export type ResearchConnectorHealth = z.infer<typeof researchConnectorHealthSchema>;

export const researchConnectorSearchRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(500),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict();
export type ResearchConnectorSearchRequestInput = z.infer<
  typeof researchConnectorSearchRequestSchema
>;

export const researchConnectorFetchRequestSchema = z
  .object({ url: z.string().trim().url().max(2000) })
  .strict();
export type ResearchConnectorFetchRequestInput = z.infer<
  typeof researchConnectorFetchRequestSchema
>;

/* ------------------------------------------------------------------ */
/* Stage 3.5.8: research agent runtime contracts                       */
/* ------------------------------------------------------------------ */
