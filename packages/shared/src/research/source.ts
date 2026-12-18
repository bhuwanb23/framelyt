import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

/** Where a captured source came from. External sources stay untrusted input. */
export const researchSourceKindSchema = z.enum([
  "EXTERNAL_URL",
  "KNOWLEDGE",
  "PRODUCT_BRAIN",
  "UPLOAD",
]);
export type ResearchSourceKind = z.infer<typeof researchSourceKindSchema>;

export const researchTrustSchema = z.enum(["PRIMARY", "SECONDARY", "UNVERIFIED"]);
export type ResearchTrust = z.infer<typeof researchTrustSchema>;

/** 3.5.6: how the source content was obtained. FAILED/BLOCKED store no content. */
export const researchSourceExtractionStatusSchema = z.enum([
  "MANUAL",
  "EXTRACTED",
  "TRUNCATED",
  "FAILED",
  "BLOCKED",
]);
export type ResearchSourceExtractionStatus = z.infer<typeof researchSourceExtractionStatusSchema>;

export const researchSourceSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  kind: researchSourceKindSchema,
  url: z.string().url().nullable(),
  title: z.string().min(1).max(300),
  publisher: z.string().max(200).nullable(),
  author: z.string().max(200).nullable(),
  publishedAt: timestampSchema.nullable(),
  retrievedAt: timestampSchema,
  /** SHA-256 of the captured text; proves what was stored was reviewed. */
  contentHash: z.string().min(16).max(128),
  trust: researchTrustSchema,
  /** Short captured excerpt shown in the UI. */
  excerpt: z.string().max(4000).nullable(),
  /** Knowledge chunk/source row id when the source is indexed evidence. */
  knowledgeSourceId: z.string().nullable(),
  // 3.5.6 source acquisition metadata (defaults keep older rows parsing).
  originalUrl: z.string().url().nullable().default(null),
  canonicalUrl: z.string().url().nullable().default(null),
  contentType: z.string().max(160).nullable().default(null),
  extractionStatus: researchSourceExtractionStatusSchema.default("MANUAL"),
  sourceVersion: z.number().int().min(1).default(1),
  /** Sanitized snapshot text, when retention policy permits storing it. */
  snapshot: z.string().max(20000).nullable().default(null),
  knowledgeChunkCount: z.number().int().min(0).default(0),
  injectionFlags: z.array(z.string().max(120)).max(20).default([]),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type ResearchSource = z.infer<typeof researchSourceSchema>;

export const createResearchSourceInputSchema = z
  .object({
    kind: researchSourceKindSchema.default("UPLOAD"),
    url: z.string().trim().url().max(2000).optional(),
    title: z.string().trim().min(1).max(300),
    publisher: z.string().trim().max(200).optional(),
    author: z.string().trim().max(200).optional(),
    excerpt: z.string().trim().max(4000).optional(),
    trust: researchTrustSchema.default("UNVERIFIED"),
    knowledgeSourceId: z.string().trim().max(200).optional(),
  })
  .strict();
export type CreateResearchSourceInput = z.infer<typeof createResearchSourceInputSchema>;
