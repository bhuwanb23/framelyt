import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 2.4: knowledge ingestion and retrieval contracts.
// Keyword search ships now. Semantic/hybrid need an embedding provider later.

export const knowledgeSourceKindSchema = z.enum(["TEXT", "ARTIFACT", "ENTITY"]);
export type KnowledgeSourceKind = z.infer<typeof knowledgeSourceKindSchema>;

export const retrievalModeSchema = z.enum(["keyword", "semantic", "hybrid"]);
export type RetrievalMode = z.infer<typeof retrievalModeSchema>;

export const ingestRequestSchema = z
  .object({
    sourceKind: knowledgeSourceKindSchema,
    sourceId: idSchema.optional(),
    title: z.string().trim().min(1).max(300).optional(),
    text: z.string().max(262144).optional(),
    chunkSize: z.number().int().min(200).max(4000).optional(),
    overlap: z.number().int().min(0).max(500).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.sourceKind === "TEXT") {
      if (!value.text?.trim()) {
        ctx.addIssue({ code: "custom", path: ["text"], message: "TEXT ingest needs text." });
      }
      if (!value.title?.trim()) {
        ctx.addIssue({ code: "custom", path: ["title"], message: "TEXT ingest needs a title." });
      }
    } else if (!value.sourceId) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceId"],
        message: "ARTIFACT and ENTITY ingest need sourceId.",
      });
    }
  });
export type IngestRequestInput = z.infer<typeof ingestRequestSchema>;

export const ingestResultSchema = z.object({
  projectId: idSchema,
  sourceKind: knowledgeSourceKindSchema,
  sourceId: idSchema.nullable(),
  sourceTitle: z.string(),
  sourceVersion: z.number().int().min(0),
  chunkCount: z.number().int().min(0),
  duplicatesSkipped: z.boolean(),
  totalChars: z.number().int().min(0),
  createdAt: timestampSchema,
});
export type IngestResultDto = z.infer<typeof ingestResultSchema>;

export const searchRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(1000),
    mode: retrievalModeSchema.default("keyword"),
    limit: z.number().int().min(1).max(50).default(10),
    sourceKind: knowledgeSourceKindSchema.optional(),
    version: z.number().int().min(0).optional(),
  })
  .strict();
export type SearchRequestInput = z.infer<typeof searchRequestSchema>;

export const searchHitSchema = z.object({
  chunkId: z.string().min(1),
  score: z.number(),
  text: z.string(),
  sourceKind: knowledgeSourceKindSchema,
  sourceId: idSchema.nullable(),
  sourceTitle: z.string(),
  sourceVersion: z.number().int().min(0),
  chunkIndex: z.number().int().min(0),
  startOffset: z.number().int().min(0),
  endOffset: z.number().int().min(0),
  contentHash: z.string().min(1),
});
export type SearchHitDto = z.infer<typeof searchHitSchema>;

export const searchResultSchema = z.object({
  projectId: idSchema,
  mode: retrievalModeSchema,
  hits: z.array(searchHitSchema),
});
export type SearchResultDto = z.infer<typeof searchResultSchema>;

// 3.1.7: workspace-scoped global search for the IDE.
// One call returns projects, artifacts, Product Brain entities, and knowledge
// chunks across every project in the workspace. Keyword only until an
// embedding provider exists. Archived records never appear.
export const workspaceSearchKindSchema = z.enum(["project", "artifact", "entity", "knowledge"]);
export type WorkspaceSearchKind = z.infer<typeof workspaceSearchKindSchema>;

export const workspaceSearchRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(1000),
    mode: retrievalModeSchema.default("keyword"),
    limit: z.number().int().min(1).max(50).default(20),
    kind: workspaceSearchKindSchema.optional(),
    entityType: z
      .enum([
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
      ])
      .optional(),
    projectId: idSchema.optional(),
  })
  .strict();
export type WorkspaceSearchRequestInput = z.infer<typeof workspaceSearchRequestSchema>;

export const workspaceSearchHitSchema = z.object({
  kind: workspaceSearchKindSchema,
  id: idSchema,
  projectId: idSchema.nullable(),
  projectName: z.string().nullable(),
  title: z.string(),
  score: z.number(),
  snippet: z.string().max(400),
  status: z.string().min(1),
  version: z.number().int().min(0),
  entityType: z.string().nullable(),
  sourceKind: knowledgeSourceKindSchema.nullable(),
  sourceId: idSchema.nullable(),
  sourcePreview: z.string().max(400).nullable(),
});
export type WorkspaceSearchHitDto = z.infer<typeof workspaceSearchHitSchema>;

export const workspaceSearchResultSchema = z.object({
  workspaceId: idSchema,
  mode: retrievalModeSchema,
  hits: z.array(workspaceSearchHitSchema),
});
export type WorkspaceSearchResultDto = z.infer<typeof workspaceSearchResultSchema>;
