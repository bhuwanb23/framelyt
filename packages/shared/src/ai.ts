import { z } from "zod";

// Phase 1.9 shared AI contracts. The API validates with these. The web app can read them later.
export const chatMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const generateRequestSchema = z.object({
  provider: z.string().trim().min(1).optional(),
  model: z.string().trim().min(1).optional(),
  messages: z.array(chatMessageSchema).min(1).max(50),
  maxTokens: z.number().int().min(1).max(32000).optional(),
  timeoutMs: z.number().int().min(1).max(120000).optional(),
});
export type GenerateRequest = z.infer<typeof generateRequestSchema>;

export const usageSchema = z.object({
  promptTokens: z.number().int().min(0),
  completionTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
});
export type Usage = z.infer<typeof usageSchema>;

export const generateResponseSchema = z.object({
  provider: z.string(),
  model: z.string(),
  text: z.string(),
  usage: usageSchema,
  latencyMs: z.number().int().min(0),
  finishReason: z.string(),
});
export type GenerateResponse = z.infer<typeof generateResponseSchema>;

export const modelInfoSchema = z.object({
  provider: z.string(),
  id: z.string(),
  displayName: z.string(),
  capabilities: z.array(z.enum(["text", "streaming", "structured-output", "tool-calling"])),
  contextLimit: z.number().int().min(0).nullable(),
});
export type ModelInfo = z.infer<typeof modelInfoSchema>;

export const modelsResponseSchema = z.object({
  activeProvider: z.string(),
  defaultModel: z.string().nullable(),
  models: z.array(modelInfoSchema),
});
export type ModelsResponse = z.infer<typeof modelsResponseSchema>;
