import { runWithRetry, type ChatMessage, type ModelInfo, type Usage } from "@onesource/shared";
// Phase 1.9: AI provider foundation. One interface. Many providers. No agent logic here.
export const packageName = "@onesource/ai-core" as const;
export type PackageName = typeof packageName;

export type AiProviderId = "openai-compatible" | "anthropic" | "google" | "test";

export interface GenerateInput {
  model?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerateResult {
  provider: AiProviderId;
  model: string;
  text: string;
  usage: Usage;
  finishReason: string;
  latencyMs: number;
}

export interface ToolCallShape {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface StructuredResult<T = unknown> {
  data: T;
  rawText: string;
  usage: Usage;
  model: string;
  provider: AiProviderId;
}

export class AiProviderError extends Error {
  readonly code: string;
  readonly status?: number;
  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

/** 1.9.1: the provider contract. */
export interface AiProvider {
  readonly id: AiProviderId;
  listModels(): Promise<ModelInfo[]>;
  generate(input: GenerateInput): Promise<GenerateResult>;
  stream(input: GenerateInput): AsyncIterable<string>;
  generateStructured<T>(input: GenerateInput): Promise<StructuredResult<T>>;
  callTools(
    input: GenerateInput,
    tools: unknown[],
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }>;
  isConfigured(): boolean;
}

export interface AiConfig {
  provider?: string;
  defaultModel?: string;
  timeoutMs?: number;
  maxRetries?: number;
  tokenBudget?: number;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  anthropicApiKey?: string;
  googleApiKey?: string;
}
