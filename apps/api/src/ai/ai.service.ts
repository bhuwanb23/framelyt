import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AiProviderError,
  createRegistry,
  type AiProvider,
  type ModelRegistry,
} from "@onesource/ai-core";
import { getLogger, withSpan } from "@onesource/observability";
import type { GenerateRequest, GenerateResponse, ModelsResponse, Usage } from "@onesource/shared";

@Injectable()
export class AiGatewayService {
  private readonly registry: ModelRegistry;
  private readonly active: AiProvider;
  private readonly defaultModel?: string;
  private readonly tokenBudget?: number;

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {
    config.get<string>("AI_PROVIDER");
    const created = createRegistry({
      provider: config.get<string>("AI_PROVIDER"),
      defaultModel: config.get<string>("AI_DEFAULT_MODEL"),
      timeoutMs: config.get<number>("AI_TIMEOUT_MS"),
      maxRetries: config.get<number>("AI_MAX_RETRIES"),
      tokenBudget: config.get<number>("AI_TOKEN_BUDGET"),
      openaiApiKey: config.get<string>("OPENAI_API_KEY"),
      openaiBaseUrl: config.get<string>("OPENAI_BASE_URL"),
      anthropicApiKey: config.get<string>("ANTHROPIC_API_KEY"),
      googleApiKey: config.get<string>("GOOGLE_API_KEY"),
    });
    this.registry = created.registry;
    this.active = created.active;
    this.defaultModel = config.get<string>("AI_DEFAULT_MODEL");
    this.tokenBudget = config.get<number>("AI_TOKEN_BUDGET");
  }

  /** 3.2.9: identity of the active provider for streaming metadata. */
  activeInfo(): { provider: string; model: string } {
    return { provider: this.active.id, model: this.defaultModel ?? "" };
  }

  async listModels(): Promise<ModelsResponse> {
    const models = await this.registry.listAllModels();
    return {
      activeProvider: this.active.id,
      defaultModel: this.defaultModel ?? null,
      models,
    };
  }

  async generate(input: GenerateRequest): Promise<GenerateResponse> {
    return withSpan("ai.generate", async () => {
      const provider = input.provider !== undefined ? this.registry.get(input.provider) : undefined;
      const target = provider ?? this.active;
      if (input.provider !== undefined && provider === undefined) {
        throw new BadRequestException(`Unknown AI provider: ${input.provider}`);
      }
      try {
        const result = await target.generate({
          model: input.model,
          messages: input.messages,
          maxTokens: input.maxTokens,
          timeoutMs: input.timeoutMs,
        });
        if (this.tokenBudget !== undefined && result.usage.totalTokens > this.tokenBudget) {
          getLogger("framelyt-api").warn(
            {
              provider: result.provider,
              model: result.model,
              tokens: result.usage.totalTokens,
              budget: this.tokenBudget,
            },
            "AI token budget exceeded",
          );
        }
        // Usage logging only. No prompt text, no secrets.
        getLogger("framelyt-api").info(
          {
            provider: result.provider,
            model: result.model,
            promptTokens: result.usage.promptTokens,
            completionTokens: result.usage.completionTokens,
            latencyMs: result.latencyMs,
          },
          "ai.generate completed",
        );
        return {
          provider: result.provider,
          model: result.model,
          text: result.text,
          usage: result.usage,
          latencyMs: result.latencyMs,
          finishReason: result.finishReason,
        };
      } catch (error) {
        if (error instanceof AiProviderError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      }
    });
  }

  /**
   * 3.2.5: structured model output for Plan Mode. The provider returns parsed
   * JSON. Errors map to plain 400 messages; no prompt text is logged.
   */
  async generateStructured(input: GenerateRequest): Promise<{
    provider: string;
    model: string;
    data: unknown;
    rawText: string;
    usage: Usage;
  }> {
    return withSpan("ai.generateStructured", async () => {
      const provider = input.provider !== undefined ? this.registry.get(input.provider) : undefined;
      const target = provider ?? this.active;
      if (input.provider !== undefined && provider === undefined) {
        throw new BadRequestException(`Unknown AI provider: ${input.provider}`);
      }
      try {
        const result = await target.generateStructured(input);
        getLogger("framelyt-api").info(
          {
            provider: result.provider,
            model: result.model,
            promptTokens: result.usage.promptTokens,
            completionTokens: result.usage.completionTokens,
          },
          "ai.generateStructured completed",
        );
        return {
          provider: result.provider,
          model: result.model,
          data: result.data,
          rawText: result.rawText,
          usage: result.usage,
        };
      } catch (error) {
        if (error instanceof AiProviderError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      }
    });
  }

  /**
   * 3.2.9: streaming generation. Yields provider chunks as they arrive
   * (the OpenAI-compatible adapter currently buffers to one chunk; the
   * test provider yields per word). Errors map like generate().
   */
  async *streamGenerate(input: GenerateRequest & { signal?: AbortSignal }): AsyncIterable<string> {
    const provider = input.provider !== undefined ? this.registry.get(input.provider) : undefined;
    const target = provider ?? this.active;
    if (input.provider !== undefined && provider === undefined) {
      throw new BadRequestException(`Unknown AI provider: ${input.provider}`);
    }
    try {
      for await (const chunk of target.stream({
        model: input.model,
        messages: input.messages,
        maxTokens: input.maxTokens,
        timeoutMs: input.timeoutMs,
        signal: input.signal,
      })) {
        yield chunk;
      }
    } catch (error) {
      if (error instanceof AiProviderError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  /**
   * 3.2.8: provider tool-calling. Tool definitions come from the Stage 2
   * registry (ToolsService.TOOL_DEFINITIONS); the provider only proposes
   * calls. Execution, authorization, and validation stay in ToolsService.
   */
  async callTools(
    input: GenerateRequest,
    tools: Array<{ name: string; description?: string; parameters?: unknown }>,
  ): Promise<{
    provider: string;
    model: string;
    text: string;
    toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
    usage: Usage;
  }> {
    return withSpan("ai.callTools", async () => {
      const provider = input.provider !== undefined ? this.registry.get(input.provider) : undefined;
      const target = provider ?? this.active;
      if (input.provider !== undefined && provider === undefined) {
        throw new BadRequestException(`Unknown AI provider: ${input.provider}`);
      }
      try {
        const result = await target.callTools(
          {
            model: input.model,
            messages: input.messages,
            maxTokens: input.maxTokens,
            timeoutMs: input.timeoutMs,
          },
          tools,
        );
        getLogger("framelyt-api").info(
          {
            model: result.model,
            toolCallCount: result.toolCalls.length,
            promptTokens: result.usage.promptTokens,
            completionTokens: result.usage.completionTokens,
          },
          "ai.callTools completed",
        );
        return {
          provider: target.id,
          model: result.model,
          text: result.text,
          toolCalls: result.toolCalls,
          usage: result.usage,
        };
      } catch (error) {
        if (error instanceof AiProviderError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      }
    });
  }
}
