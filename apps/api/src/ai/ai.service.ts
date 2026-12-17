import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { prisma } from "@onesource/database";
import {
  AiProviderError,
  createRegistry,
  type AiProvider,
  type ModelRegistry,
} from "@onesource/ai-core";
import { getLogger, withSpan } from "@onesource/observability";
import {
  modelCanServeMode,
  requiredCapabilityForMode,
  type GenerateRequest,
  type GenerateResponse,
  type ModelCapability,
  type ModelInfo,
  type ModelPricing,
  type ModelsResponse,
  type ProviderFallback,
  type Usage,
  type UsageCost,
} from "@onesource/shared";

/**
 * 3.2.13: model capability registry + selection safety.
 *
 * - Selection is validated (configured? known model? capability for the
 *   mode?) BEFORE callers persist anything; failures are 400s with stable
 *   codes (AI_PROVIDER_UNKNOWN / AI_PROVIDER_NOT_CONFIGURED /
 *   AI_MODEL_UNKNOWN / AI_MODEL_INCOMPATIBLE) and zero side effects.
 * - Cost is computed only from server-configured pricing
 *   (AI_MODEL_PRICING JSON: {"provider:model": {currency,
 *   inputPer1MTokens, outputPer1MTokens}}). Unpriced pairs report null.
 * - Optional fallback (AI_FALLBACK_PROVIDER / AI_FALLBACK_MODEL): used only
 *   when the primary generation call fails before producing a result, the
 *   fallback is configured, and it supports the same capability. Every
 *   attempt is response-tagged (fallbackFrom) and audit-logged. Tool calls
 *   are never retried after side effects here — this gateway only wraps
 *   provider generation calls, which are side-effect free.
 */
const PROVIDER_CAPABILITIES: Record<string, ModelCapability[]> = {
  test: ["text", "streaming", "structured-output", "tool-calling"],
  "openai-compatible": ["text", "streaming", "structured-output", "tool-calling"],
};

function codedBadRequest(code: string, message: string): BadRequestException {
  return new BadRequestException({ code, message });
}

@Injectable()
export class AiGatewayService {
  private readonly registry: ModelRegistry;
  private readonly active: AiProvider;
  private readonly defaultModel?: string;
  private readonly tokenBudget?: number;
  private readonly pricing = new Map<string, ModelPricing>();
  private readonly fallbackProviderId?: string;
  private readonly fallbackModel?: string;

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {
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
    this.fallbackProviderId = config.get<string>("AI_FALLBACK_PROVIDER") || undefined;
    this.fallbackModel = config.get<string>("AI_FALLBACK_MODEL") || undefined;
    this.loadPricing(config.get<string>("AI_MODEL_PRICING"));
  }

  private loadPricing(raw?: string): void {
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, ModelPricing>;
      for (const [key, value] of Object.entries(parsed)) {
        if (
          value &&
          typeof value.currency === "string" &&
          typeof value.inputPer1MTokens === "number" &&
          typeof value.outputPer1MTokens === "number"
        ) {
          this.pricing.set(key, value);
        }
      }
    } catch {
      getLogger("framelyt-api").warn({}, "AI_MODEL_PRICING is not valid JSON; pricing disabled");
    }
  }

  /** Cost for an exact provider:model pair, or null when unpriced. */
  priceFor(providerId: string, modelId: string, usage: Usage): UsageCost | null {
    const pricing = this.pricing.get(`${providerId}:${modelId}`);
    if (!pricing) return null;
    const amount =
      (usage.promptTokens / 1_000_000) * pricing.inputPer1MTokens +
      (usage.completionTokens / 1_000_000) * pricing.outputPer1MTokens;
    return { amount: Math.round(amount * 1_000_000) / 1_000_000, currency: pricing.currency };
  }

  /** 3.2.9: identity of the active provider for streaming metadata. */
  activeInfo(): { provider: string; model: string } {
    return { provider: this.active.id, model: this.defaultModel ?? "" };
  }

  async listModels(): Promise<ModelsResponse> {
    const status = new Map<string, boolean>(
      this.registry.providerStatus().map((s) => [s.id, s.configured]),
    );
    const raw = await this.registry.listAllModels();
    const models = raw.map((model) => ({
      ...model,
      configured: model.configured ?? status.get(model.provider) ?? false,
      pricing: model.pricing ?? this.pricing.get(`${model.provider}:${model.id}`) ?? null,
    }));
    return {
      activeProvider: this.active.id,
      defaultModel: this.defaultModel ?? null,
      models,
      providers: this.registry.providerStatus(),
    };
  }

  private targetFor(input: GenerateRequest): { target: AiProvider; providerId: string } {
    if (input.provider !== undefined) {
      const provider = this.registry.get(input.provider);
      if (!provider) {
        throw codedBadRequest("AI_PROVIDER_UNKNOWN", `Unknown AI provider: ${input.provider}`);
      }
      return { target: provider, providerId: provider.id };
    }
    return { target: this.active, providerId: this.active.id };
  }

  private async supportsCapability(
    provider: AiProvider,
    capability: ModelCapability,
  ): Promise<boolean> {
    const models = await provider.listModels().catch(() => [] as ModelInfo[]);
    if (models.some((m) => m.configured !== false && m.capabilities.includes(capability))) {
      return true;
    }
    if (models.length > 0) return false;
    return (PROVIDER_CAPABILITIES[provider.id] ?? []).includes(capability);
  }

  /**
   * 3.2.13: validate an explicit (or default) selection for a mode BEFORE
   * any persistence. Returns the resolved provider/model the caller should
   * pass through to generation calls.
   */
  async assertCompatible(args: {
    provider?: string;
    model?: string;
    mode: "ASK" | "PLAN" | "AGENT";
    streaming?: boolean;
  }): Promise<{ provider: string; model: string }> {
    const { target, providerId } = this.targetFor({ messages: [], provider: args.provider });
    if (!target.isConfigured()) {
      throw codedBadRequest(
        "AI_PROVIDER_NOT_CONFIGURED",
        `AI provider "${providerId}" is not configured on this server. ` +
          `Pick a configured model or remove the provider selection.`,
      );
    }
    const required = requiredCapabilityForMode(args.mode);
    // Fast path: known providers with implemented methods do not need a
    // (possibly live) model-list fetch when no specific model was chosen.
    if (!args.model) {
      const staticCaps = PROVIDER_CAPABILITIES[providerId];
      if (staticCaps && staticCaps.includes(required)) {
        if (!args.streaming || staticCaps.includes("streaming")) {
          // No specific model chosen: let the provider use its own default.
          return { provider: providerId, model: "" };
        }
      }
    }
    const models = await target.listModels().catch(() => [] as ModelInfo[]);
    if (args.model) {
      const found = models.find((m) => m.id === args.model);
      if (!found && models.length > 0) {
        throw codedBadRequest(
          "AI_MODEL_UNKNOWN",
          `Model "${args.model}" is not offered by provider "${providerId}".`,
        );
      }
      if (found && !modelCanServeMode(found, args.mode, { streaming: args.streaming })) {
        throw codedBadRequest(
          "AI_MODEL_INCOMPATIBLE",
          `Model "${args.model}" (${providerId}) cannot serve ${args.mode}: ` +
            `requires "${required}" capability` +
            `${args.streaming ? ' and "streaming"' : ""}.`,
        );
      }
      return { provider: providerId, model: args.model };
    }
    const anyServing = models.some((m) =>
      modelCanServeMode(m, args.mode, { streaming: args.streaming }),
    );
    if (!anyServing) {
      const providerLevel =
        (await this.supportsCapability(target, required)) &&
        (!args.streaming || (await this.supportsCapability(target, "streaming")));
      if (!providerLevel) {
        throw codedBadRequest(
          "AI_MODEL_INCOMPATIBLE",
          `Provider "${providerId}" cannot serve ${args.mode}: ` +
            `requires "${required}" capability` +
            `${args.streaming ? ' and "streaming"' : ""}.`,
        );
      }
    }
    return { provider: providerId, model: "" };
  }

  private async fallbackTarget(
    capability: ModelCapability,
    excludeProviderId: string,
  ): Promise<{ provider: AiProvider; providerId: string; model?: string } | null> {
    if (!this.fallbackProviderId || this.fallbackProviderId === excludeProviderId) return null;
    const provider = this.registry.get(this.fallbackProviderId);
    if (!provider || !provider.isConfigured()) return null;
    if (!(await this.supportsCapability(provider, capability))) return null;
    return { provider, providerId: provider.id, model: this.fallbackModel };
  }

  private async recordFallback(
    from: ProviderFallback,
    to: { providerId: string; model: string },
    operation: string,
  ): Promise<void> {
    getLogger("framelyt-api").warn(
      {
        operation,
        fromProvider: from.provider,
        fromModel: from.model,
        errorCode: from.errorCode,
        toProvider: to.providerId,
        toModel: to.model,
      },
      "ai.fallback_used",
    );
    try {
      await prisma.auditEvent.create({
        data: {
          action: "ai.fallback_used",
          entity: "ai_provider",
          entityId: to.providerId,
          metadata: JSON.stringify({ operation, from, to }),
        },
      });
    } catch {
      // Audit is best-effort here; the structured log above is the record.
    }
  }

  private mapProviderError(error: unknown): never {
    if (error instanceof AiProviderError) {
      throw codedBadRequest(error.code, error.message);
    }
    throw error;
  }

  async generate(input: GenerateRequest): Promise<GenerateResponse> {
    return withSpan("ai.generate", async () => {
      const { target, providerId } = this.targetFor(input);
      const run = (provider: AiProvider, model?: string) =>
        provider.generate({
          model,
          messages: input.messages,
          maxTokens: input.maxTokens,
          timeoutMs: input.timeoutMs,
        });
      let fallbackFrom: ProviderFallback | undefined;
      let result: Awaited<ReturnType<AiProvider["generate"]>>;
      try {
        result = await run(target, input.model);
      } catch (error) {
        const fb =
          error instanceof AiProviderError ? await this.fallbackTarget("text", providerId) : null;
        if (!fb || !(error instanceof AiProviderError)) this.mapProviderError(error);
        const failedModel = input.model ?? this.defaultModel ?? "";
        fallbackFrom = { provider: providerId, model: failedModel, errorCode: error.code };
        result = await run(fb.provider, fb.model).catch((e: unknown) => this.mapProviderError(e));
        await this.recordFallback(
          fallbackFrom,
          { providerId: fb.providerId, model: result.model },
          "generate",
        );
      }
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
      const cost = this.priceFor(result.provider, result.model, result.usage);
      getLogger("framelyt-api").info(
        {
          provider: result.provider,
          model: result.model,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          latencyMs: result.latencyMs,
          priced: cost !== null,
          fallback: fallbackFrom !== undefined,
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
        cost,
        ...(fallbackFrom ? { fallbackFrom } : {}),
      };
    });
  }

  /**
   * 3.2.5: structured model output for Plan Mode. The provider returns parsed
   * JSON. Errors map to stable-coded 400s; no prompt text is logged.
   */
  async generateStructured(input: GenerateRequest): Promise<{
    provider: string;
    model: string;
    data: unknown;
    rawText: string;
    usage: Usage;
    cost: UsageCost | null;
    fallbackFrom?: ProviderFallback;
  }> {
    return withSpan("ai.generateStructured", async () => {
      const { target, providerId } = this.targetFor(input);
      let fallbackFrom: ProviderFallback | undefined;
      let result: Awaited<ReturnType<AiProvider["generateStructured"]>>;
      try {
        result = await target.generateStructured(input);
      } catch (error) {
        const fb =
          error instanceof AiProviderError
            ? await this.fallbackTarget("structured-output", providerId)
            : null;
        if (!fb || !(error instanceof AiProviderError)) this.mapProviderError(error);
        fallbackFrom = {
          provider: providerId,
          model: input.model ?? this.defaultModel ?? "",
          errorCode: error.code,
        };
        result = await fb.provider
          .generateStructured({ ...input, model: fb.model })
          .catch((e: unknown) => this.mapProviderError(e));
        await this.recordFallback(
          fallbackFrom,
          { providerId: fb.providerId, model: result.model },
          "generateStructured",
        );
      }
      const cost = this.priceFor(result.provider, result.model, result.usage);
      getLogger("framelyt-api").info(
        {
          provider: result.provider,
          model: result.model,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          priced: cost !== null,
        },
        "ai.generateStructured completed",
      );
      return {
        provider: result.provider,
        model: result.model,
        data: result.data,
        rawText: result.rawText,
        usage: result.usage,
        cost,
        ...(fallbackFrom ? { fallbackFrom } : {}),
      };
    });
  }

  /**
   * 3.2.9: streaming generation. Yields provider chunks as they arrive
   * (the OpenAI-compatible adapter currently buffers to one chunk; the
   * test provider yields per word). 3.2.13: if the primary provider fails
   * before the first chunk, a capability-matched fallback may take over;
   * failures after streaming started surface as-is (no silent restart).
   */
  async *streamGenerate(input: GenerateRequest & { signal?: AbortSignal }): AsyncIterable<string> {
    const { target, providerId } = this.targetFor(input);
    const streamFrom = (provider: AiProvider, model?: string) =>
      provider.stream({
        model,
        messages: input.messages,
        maxTokens: input.maxTokens,
        timeoutMs: input.timeoutMs,
        signal: input.signal,
      });
    const iterator = streamFrom(target, input.model)[Symbol.asyncIterator]();
    let first: IteratorResult<string>;
    try {
      first = await iterator.next();
    } catch (error) {
      const fb =
        error instanceof AiProviderError
          ? await this.fallbackTarget("streaming", providerId)
          : null;
      if (!fb || !(error instanceof AiProviderError)) this.mapProviderError(error);
      const fallbackFrom: ProviderFallback = {
        provider: providerId,
        model: input.model ?? this.defaultModel ?? "",
        errorCode: error.code,
      };
      await this.recordFallback(
        fallbackFrom,
        { providerId: fb.providerId, model: fb.model ?? "" },
        "streamGenerate",
      );
      yield* streamFrom(fb.provider, fb.model);
      return;
    }
    try {
      if (!first.done) yield first.value;
      for (;;) {
        const next = await iterator.next();
        if (next.done) break;
        yield next.value;
      }
    } catch (error) {
      this.mapProviderError(error);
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
    cost: UsageCost | null;
    fallbackFrom?: ProviderFallback;
  }> {
    return withSpan("ai.callTools", async () => {
      const { target, providerId } = this.targetFor(input);
      const run = (provider: AiProvider, model?: string) =>
        provider.callTools(
          {
            model,
            messages: input.messages,
            maxTokens: input.maxTokens,
            timeoutMs: input.timeoutMs,
          },
          tools,
        );
      let fallbackFrom: ProviderFallback | undefined;
      let result: Awaited<ReturnType<AiProvider["callTools"]>>;
      let actualProviderId = providerId;
      try {
        result = await run(target, input.model);
      } catch (error) {
        const fb =
          error instanceof AiProviderError
            ? await this.fallbackTarget("tool-calling", providerId)
            : null;
        if (!fb || !(error instanceof AiProviderError)) this.mapProviderError(error);
        fallbackFrom = {
          provider: providerId,
          model: input.model ?? this.defaultModel ?? "",
          errorCode: error.code,
        };
        result = await run(fb.provider, fb.model).catch((e: unknown) => this.mapProviderError(e));
        actualProviderId = fb.providerId;
        await this.recordFallback(
          fallbackFrom,
          { providerId: fb.providerId, model: result.model },
          "callTools",
        );
      }
      const cost = this.priceFor(actualProviderId, result.model, result.usage);
      getLogger("framelyt-api").info(
        {
          provider: actualProviderId,
          model: result.model,
          toolCallCount: result.toolCalls.length,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          priced: cost !== null,
        },
        "ai.callTools completed",
      );
      return {
        provider: actualProviderId,
        model: result.model,
        text: result.text,
        toolCalls: result.toolCalls,
        usage: result.usage,
        cost,
        ...(fallbackFrom ? { fallbackFrom } : {}),
      };
    });
  }
}
