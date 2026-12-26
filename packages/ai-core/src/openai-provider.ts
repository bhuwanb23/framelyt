import { runWithRetry, type ChatMessage, type ModelInfo, type Usage } from "@onesource/shared";
import { parseJsonObjectReply } from "./text.js";
import { AiProviderError } from "./types.js";
import type {
  AiProvider,
  AiProviderId,
  GenerateInput,
  GenerateResult,
  StructuredResult,
  ToolCallShape,
} from "./types.js";
export interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    message?: { content?: string; tool_calls?: unknown[] };
    finish_reason?: string;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

// 1.9.2: OpenAI-compatible adapter over fetch. One real adapter first. No SDK lock-in.
export class OpenAiCompatibleProvider implements AiProvider {
  readonly id: AiProviderId = "openai-compatible";
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly defaultModel: string,
    private readonly timeoutMs = 60000,
    private readonly maxRetries = 2,
  ) {}

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private modelId(input?: string): string {
    return input && input.trim().length > 0 ? input : this.defaultModel;
  }

  async listModels(): Promise<ModelInfo[]> {
    // Capability data comes from the provider response, never from guesses.
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(Math.min(this.timeoutMs, 10000)),
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { data?: Array<{ id?: string }> };
      const list = Array.isArray(body.data) ? body.data : [];
      return list
        .filter((m) => typeof m.id === "string")
        .map((m) => ({
          provider: "openai-compatible",
          id: m.id as string,
          displayName: m.id as string,
          // This adapter implements generate/stream/structured/tool-calling
          // for every model it serves; per-model limits stay unknown (null).
          capabilities: [
            "text" as const,
            "streaming" as const,
            "structured-output" as const,
            "tool-calling" as const,
          ],
          contextLimit: null,
          configured: this.isConfigured(),
          pricing: null,
        }));
    } catch {
      return [];
    }
  }

  private async postChat(
    input: GenerateInput,
    tools?: Array<{ name: string; description?: string; parameters?: unknown }>,
    opts?: { structured?: boolean },
  ): Promise<OpenAiChatResponse> {
    const model = this.modelId(input.model);
    const runOnce = async (attempt: number, signal: AbortSignal): Promise<OpenAiChatResponse> => {
      void attempt;
      const body = {
        model,
        messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
        ...(input.maxTokens !== undefined ? { max_tokens: input.maxTokens } : {}),
        // Ollama validation Phase 0.2: structured calls only. MiMo follows
        // bare JSON for tiny prompts but wraps/truncates against the large
        // canvas/document contracts; json_object mode constrains the reply
        // to a single JSON object. Never sent for text/stream/tool calls.
        ...(opts?.structured ? { response_format: { type: "json_object" } } : {}),
        // 3.2.8: function-tool definitions in the OpenAI wire shape.
        ...(tools && tools.length > 0
          ? {
              tools: tools.map((tool) => ({
                type: "function",
                function: {
                  name: tool.name,
                  ...(tool.description ? { description: tool.description } : {}),
                  parameters: tool.parameters ?? { type: "object", properties: {} },
                },
              })),
              tool_choice: "auto",
            }
          : {}),
      };
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: input.signal ?? signal,
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new AiProviderError(
          "AI_PROVIDER_ERROR",
          `AI provider returned ${res.status}. ${detail.slice(0, 300)}`,
          res.status,
        );
      }
      return (await res.json()) as OpenAiChatResponse;
    };
    const policy = {
      maxAttempts: Math.max(1, this.maxRetries + 1),
      backoffMs: 300,
      timeoutMs: input.timeoutMs ?? this.timeoutMs,
      // 3.2.14: bounded retries for transient failures only. Client errors
      // (4xx except 429) are deterministic — retrying them wastes quota.
      shouldRetry: (error: unknown) =>
        !(
          error instanceof AiProviderError &&
          error.status !== undefined &&
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 429
        ),
    };
    try {
      return await runWithRetry(runOnce, policy);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        error instanceof Error ? error.message : "AI request failed",
      );
    }
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const started = Date.now();
    const data = await this.postChat(input);
    const choice = data.choices?.[0];
    const text = choice?.message?.content ?? "";
    const usage: Usage = {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
    };
    return {
      provider: "openai-compatible",
      model: data.model ?? this.modelId(input.model),
      text,
      usage,
      finishReason: choice?.finish_reason ?? "stop",
      latencyMs: Date.now() - started,
    };
  }

  async *stream(input: GenerateInput): AsyncIterable<string> {
    // Real token streaming (Ollama validation Phase 1.3/3): request SSE from
    // the OpenAI-compatible endpoint and yield each delta as it arrives, so
    // chat surfaces render incrementally instead of after full generation.
    // Endpoints/models that ignore `stream:true` fall back to one buffered
    // chunk. No retry here: a half-consumed stream cannot be replayed — the
    // gateway's first-chunk fallback covers failures before any output.
    const model = this.modelId(input.model);
    const body = {
      model,
      messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
      ...(input.maxTokens !== undefined ? { max_tokens: input.maxTokens } : {}),
      stream: true,
    };
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: input.signal ?? AbortSignal.timeout(input.timeoutMs ?? this.timeoutMs),
      });
    } catch (error) {
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        error instanceof Error ? error.message : "AI request failed",
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        `AI provider returned ${res.status}. ${detail.slice(0, 300)}`,
        res.status,
      );
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      const data = (await res.json()) as OpenAiChatResponse;
      const text = data.choices?.[0]?.message?.content ?? "";
      if (text.length > 0) yield text;
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx = buffer.indexOf("\n");
        while (idx >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          idx = buffer.indexOf("\n");
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") return;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: unknown } }>;
            };
            const content = parsed.choices?.[0]?.delta?.content;
            if (typeof content === "string" && content.length > 0) yield content;
          } catch {
            // Keep-alive or partial frame: skip, the stream continues.
          }
        }
      }
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(
        "AI_PROVIDER_ERROR",
        error instanceof Error ? error.message : "AI stream failed",
      );
    } finally {
      reader.releaseLock();
    }
  }

  async generateStructured<T>(input: GenerateInput): Promise<StructuredResult<T>> {
    const reply = await this.postChat(input, undefined, { structured: true });
    const choice = reply.choices?.[0];
    const text = choice?.message?.content ?? "";
    const usage: Usage = {
      promptTokens: reply.usage?.prompt_tokens ?? 0,
      completionTokens: reply.usage?.completion_tokens ?? 0,
      totalTokens: reply.usage?.total_tokens ?? 0,
    };
    const result = {
      text,
      usage,
      model: reply.model ?? this.modelId(input.model),
    };
    let data: T;
    try {
      data = parseJsonObjectReply(text) as T;
    } catch {
      throw new AiProviderError(
        "AI_INVALID_STRUCTURED_OUTPUT",
        "Provider reply was not valid JSON",
      );
    }
    return {
      data,
      rawText: result.text,
      usage: result.usage,
      model: result.model,
      provider: "openai-compatible",
    };
  }

  async callTools(
    input: GenerateInput,
    tools: unknown[],
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }> {
    // 3.2.8: real provider tool-calling. Definitions arrive as
    // { name, description?, parameters? } and are sent in OpenAI shape.
    // Returned calls carry parsed JSON arguments; malformed arguments are a
    // provider error, never a silent empty object.
    const definitions = (Array.isArray(tools) ? tools : []).filter(
      (tool): tool is { name: string; description?: string; parameters?: unknown } =>
        typeof tool === "object" &&
        tool !== null &&
        typeof (tool as { name?: unknown }).name === "string",
    );
    const data = await this.postChat(input, definitions);
    const choice = data.choices?.[0];
    const usage: Usage = {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
    };
    const rawCalls = Array.isArray(choice?.message?.tool_calls)
      ? (choice.message.tool_calls as Array<{
          id?: unknown;
          function?: { name?: unknown; arguments?: unknown };
        }>)
      : [];
    const toolCalls: ToolCallShape[] = rawCalls.map((call, index) => {
      const name = typeof call.function?.name === "string" ? call.function.name : "";
      if (!name) {
        throw new AiProviderError(
          "AI_PROVIDER_ERROR",
          "Provider returned a tool call with no name.",
        );
      }
      let args: Record<string, unknown> = {};
      const rawArgs = call.function?.arguments;
      if (typeof rawArgs === "string" && rawArgs.trim().length > 0) {
        try {
          const parsed = JSON.parse(rawArgs) as unknown;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          throw new AiProviderError(
            "AI_PROVIDER_ERROR",
            `Provider returned malformed arguments for tool ${name}.`,
          );
        }
      }
      return {
        id: typeof call.id === "string" && call.id ? call.id : `call-${index + 1}`,
        name,
        arguments: args,
      };
    });
    return {
      text: choice?.message?.content ?? "",
      toolCalls,
      usage,
      model: data.model ?? this.modelId(input.model),
    };
  }
}
