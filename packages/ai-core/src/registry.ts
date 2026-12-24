import { runWithRetry, type ChatMessage, type ModelInfo, type Usage } from "@onesource/shared";
import { OpenAiCompatibleProvider } from "./openai-provider.js";
import { StubProvider } from "./stub-provider.js";
import { TestAiProvider } from "./test-provider.js";
import type { AiConfig, AiProvider, AiProviderId } from "./types.js";
// 1.9.3 + 1.9.4: registry and factory. Config in. Provider out. Defaults stay honest.
export class ModelRegistry {
  constructor(private readonly providers: AiProvider[]) {}

  activeIds(): AiProviderId[] {
    return this.providers.filter((p) => p.isConfigured()).map((p) => p.id);
  }

  get(id: string): AiProvider | undefined {
    return this.providers.find((p) => p.id === id);
  }

  async listAllModels(): Promise<ModelInfo[]> {
    const groups = await Promise.all(this.providers.map((p) => p.listModels().catch(() => [])));
    return groups.flat();
  }

  /** 3.2.13: every registered provider with its configured status, in
   *  registration order — including stubs with no models to list. */
  providerStatus(): Array<{ id: AiProviderId; configured: boolean }> {
    return this.providers.map((p) => ({ id: p.id, configured: p.isConfigured() }));
  }
}

/** True when the base URL points at a local Ollama server (loopback :11434). */
export function isLocalOllamaUrl(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false;
  try {
    const url = new URL(baseUrl);
    return (
      (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1") &&
      url.port === "11434"
    );
  } catch {
    return false;
  }
}

export function createRegistry(config: AiConfig): { registry: ModelRegistry; active: AiProvider } {
  const test = new TestAiProvider();
  const localOllama = isLocalOllamaUrl(config.openaiBaseUrl);
  const openai = new OpenAiCompatibleProvider(
    config.openaiApiKey ?? "",
    config.openaiBaseUrl ?? "https://api.openai.com/v1",
    config.defaultModel ?? "gpt-4o-mini",
    // Local 9B inference is far slower than a hosted API; give loopback
    // Ollama a generous default timeout when none is configured.
    config.timeoutMs ?? (localOllama ? 180000 : 60000),
    config.maxRetries ?? 2,
  );
  const anthropic = new StubProvider("anthropic", "Anthropic");
  const google = new StubProvider("google", "Google");
  const registry = new ModelRegistry([openai, anthropic, google, test]);

  let active: AiProvider = test;
  const wanted = (config.provider ?? "").trim().toLowerCase();
  if (wanted === "openai-compatible" || wanted === "openai") {
    active = openai.isConfigured() ? openai : test;
  } else if (wanted === "anthropic") {
    active = anthropic.isConfigured() ? anthropic : test;
  } else if (wanted === "google") {
    active = google.isConfigured() ? google : test;
  } else if (localOllama && openai.isConfigured()) {
    // Ollama local default: AI_PROVIDER unset, but the base URL points at a
    // loopback Ollama and a (placeholder) key is present — the developer
    // intends the local model. Without env at all (CI/unit tests) we keep
    // the deterministic test provider below.
    active = openai;
  } else if (openai.isConfigured() && (config.openaiBaseUrl ?? "").trim().length > 0) {
    // Existing behaviour: an explicitly configured base URL + key selects
    // the OpenAI-compatible provider even without AI_PROVIDER.
    active = openai;
  }
  return { registry, active };
}
