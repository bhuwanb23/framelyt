import { z } from "zod";
import { idSchema } from "./schemas.js";

// Phase 2.5: AI context engine contracts.
// The engine assembles a prompt. It never calls a model itself.

export const contextHistoryMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(8000),
});
export type ContextHistoryMessage = z.infer<typeof contextHistoryMessageSchema>;

export const buildContextRequestSchema = z
  .object({
    prompt: z.string().trim().min(1).max(8000),
    selectedEntityIds: z.array(idSchema).max(20).optional(),
    selectedArtifactId: idSchema.optional(),
    history: z.array(contextHistoryMessageSchema).max(50).optional(),
    tokenBudget: z.number().int().min(500).max(16000).optional(),
  })
  .strict();
export type BuildContextRequestInput = z.infer<typeof buildContextRequestSchema>;

export const contextSourceKindSchema = z.enum([
  "PROJECT",
  "SELECTED_ENTITY",
  "SELECTED_ARTIFACT",
  "CURRENT_ARTIFACT",
  "DECISION",
  "ENTITY",
  "EVIDENCE",
  "HISTORY",
]);
export type ContextSourceKind = z.infer<typeof contextSourceKindSchema>;

export const contextSourceSchema = z.object({
  kind: contextSourceKindSchema,
  refId: idSchema.nullable(),
  title: z.string(),
  version: z.number().int().min(0),
  tokens: z.number().int().min(0),
});
export type ContextSourceDto = z.infer<typeof contextSourceSchema>;

export const contextDiagnosticsSchema = z.object({
  tokenBudget: z.number().int().min(0),
  tokensUsed: z.number().int().min(0),
  tokenEstimateMethod: z.string(),
  evidenceHitCount: z.number().int().min(0),
  entityCount: z.number().int().min(0),
  decisionCount: z.number().int().min(0),
  historyCount: z.number().int().min(0),
  hasEvidence: z.boolean(),
  uncertaintyLevel: z.enum(["low", "medium", "high"]),
  // 3.2.4: kept sources that truly matched the question. Zero means the
  // answer has no project proof and must read as high uncertainty.
  matchedSourceCount: z.number().int().min(0).optional(),
  droppedRefs: z.array(z.string()),
  injectionFlags: z.array(z.string()),
  maskedSensitiveCount: z.number().int().min(0),
  truncatedBlockCount: z.number().int().min(0),
});
export type ContextDiagnosticsDto = z.infer<typeof contextDiagnosticsSchema>;

export const buildContextResultSchema = z.object({
  projectId: idSchema,
  systemPrompt: z.string(),
  userPrompt: z.string(),
  sources: z.array(contextSourceSchema),
  diagnostics: contextDiagnosticsSchema,
});
export type BuildContextResultDto = z.infer<typeof buildContextResultSchema>;
