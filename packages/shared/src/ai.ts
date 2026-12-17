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

export const modelCapabilitySchema = z.enum([
  "text",
  "streaming",
  "structured-output",
  "tool-calling",
]);
export type ModelCapability = z.infer<typeof modelCapabilitySchema>;

// 3.2.13: explicit pricing. Cost is computed only when the server has
// pricing configured for the exact provider:model pair; otherwise null
// (reported as unknown, never estimated as fact).
export const modelPricingSchema = z.object({
  currency: z.string().trim().min(1).max(8),
  inputPer1MTokens: z.number().min(0),
  outputPer1MTokens: z.number().min(0),
});
export type ModelPricing = z.infer<typeof modelPricingSchema>;

export const usageCostSchema = z.object({
  amount: z.number().min(0),
  currency: z.string().trim().min(1),
});
export type UsageCost = z.infer<typeof usageCostSchema>;

// 3.2.13: recorded when a generation failed on the requested provider and a
// capability-matched, server-configured fallback served the request instead.
export const providerFallbackSchema = z.object({
  provider: z.string(),
  model: z.string(),
  errorCode: z.string(),
});
export type ProviderFallback = z.infer<typeof providerFallbackSchema>;

export const generateResponseSchema = z.object({
  provider: z.string(),
  model: z.string(),
  text: z.string(),
  usage: usageSchema,
  latencyMs: z.number().int().min(0),
  finishReason: z.string(),
  cost: usageCostSchema.nullable().optional(),
  fallbackFrom: providerFallbackSchema.optional(),
});
export type GenerateResponse = z.infer<typeof generateResponseSchema>;

export const modelInfoSchema = z.object({
  provider: z.string(),
  id: z.string(),
  displayName: z.string(),
  capabilities: z.array(modelCapabilitySchema),
  contextLimit: z.number().int().min(0).nullable(),
  // 3.2.13: whether the owning provider is actually configured server-side.
  configured: z.boolean(),
  pricing: modelPricingSchema.nullable().optional(),
});
export type ModelInfo = z.infer<typeof modelInfoSchema>;

export const providerInfoSchema = z.object({
  id: z.string(),
  configured: z.boolean(),
});
export type ProviderInfo = z.infer<typeof providerInfoSchema>;

export const modelsResponseSchema = z.object({
  activeProvider: z.string(),
  defaultModel: z.string().nullable(),
  models: z.array(modelInfoSchema),
  providers: z.array(providerInfoSchema).optional(),
});
export type ModelsResponse = z.infer<typeof modelsResponseSchema>;

// 3.2.13: capability gate per chat mode. ASK needs plain generation (text);
// PLAN needs structured output; AGENT needs provider tool-calling. Streaming
// sends additionally require the streaming capability.
export function requiredCapabilityForMode(mode: "ASK" | "PLAN" | "AGENT"): ModelCapability {
  if (mode === "PLAN") return "structured-output";
  if (mode === "AGENT") return "tool-calling";
  return "text";
}

export function modelCanServeMode(
  model: Pick<ModelInfo, "capabilities" | "configured">,
  mode: "ASK" | "PLAN" | "AGENT",
  opts?: { streaming?: boolean },
): boolean {
  if (model.configured === false) return false;
  if (!model.capabilities.includes(requiredCapabilityForMode(mode))) return false;
  if (opts?.streaming && !model.capabilities.includes("streaming")) return false;
  return true;
}
