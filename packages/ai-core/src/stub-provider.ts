import { runWithRetry, type ChatMessage, type ModelInfo, type Usage } from "@onesource/shared";
import { AiProviderError } from "./types.js";
import type {
  AiProvider,
  AiProviderId,
  GenerateInput,
  GenerateResult,
  StructuredResult,
  ToolCallShape,
} from "./types.js";
/** Prepared adapters. They fail with a clear error until a key and a real need exist. */
export class StubProvider implements AiProvider {
  constructor(
    readonly id: AiProviderId,
    private readonly label: string,
  ) {}

  isConfigured(): boolean {
    return false;
  }

  private fail(): never {
    throw new AiProviderError(
      "AI_PROVIDER_NOT_CONFIGURED",
      `${this.label} adapter is not wired yet. Add its API key handling when needed.`,
    );
  }

  async listModels(): Promise<ModelInfo[]> {
    return [];
  }
  async generate(...args: [GenerateInput]): Promise<GenerateResult> {
    void args;
    return this.fail();
  }
  async *stream(...args: [GenerateInput]): AsyncIterable<string> {
    void args;
    this.fail();
  }
  async generateStructured<T>(...args: [GenerateInput]): Promise<StructuredResult<T>> {
    void args;
    return this.fail();
  }
  async callTools(
    ...args: [GenerateInput, unknown[]]
  ): Promise<{ text: string; toolCalls: ToolCallShape[]; usage: Usage; model: string }> {
    void args;
    return this.fail();
  }
}
