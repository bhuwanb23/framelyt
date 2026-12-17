import type { ConfigService } from "@nestjs/config";
import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { AiGatewayService } from "./ai.service.js";

/**
 * 3.2.13: capability registry, stable provider errors, pricing, fallback.
 * Everything runs against the local test provider and the unconfigured
 * stubs — no network, no live keys.
 */

function fakeConfig(values: Record<string, unknown>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

function errorCodeOf(error: unknown): string | undefined {
  if (error instanceof BadRequestException) {
    const res = error.getResponse();
    if (res && typeof res === "object" && typeof (res as { code?: unknown }).code === "string") {
      return (res as { code: string }).code;
    }
  }
  return undefined;
}

describe("assertCompatible", () => {
  it("rejects unconfigured providers with a stable code", async () => {
    const gateway = new AiGatewayService(fakeConfig({}));
    await expect(
      gateway.assertCompatible({ provider: "anthropic", mode: "ASK" }),
    ).rejects.toSatisfy((e: unknown) => errorCodeOf(e) === "AI_PROVIDER_NOT_CONFIGURED");
    await expect(
      gateway.assertCompatible({ provider: "openai-compatible", mode: "PLAN" }),
    ).rejects.toSatisfy((e: unknown) => errorCodeOf(e) === "AI_PROVIDER_NOT_CONFIGURED");
  });

  it("rejects unknown providers and unknown models", async () => {
    const gateway = new AiGatewayService(fakeConfig({}));
    await expect(gateway.assertCompatible({ provider: "nope", mode: "ASK" })).rejects.toSatisfy(
      (e: unknown) => errorCodeOf(e) === "AI_PROVIDER_UNKNOWN",
    );
    await expect(
      gateway.assertCompatible({ provider: "test", model: "nope", mode: "ASK" }),
    ).rejects.toSatisfy((e: unknown) => errorCodeOf(e) === "AI_MODEL_UNKNOWN");
  });

  it("accepts the test provider for every mode including streaming", async () => {
    const gateway = new AiGatewayService(fakeConfig({}));
    for (const mode of ["ASK", "PLAN", "AGENT"] as const) {
      const resolved = await gateway.assertCompatible({ provider: "test", mode });
      expect(resolved.provider).toBe("test");
    }
    const streamed = await gateway.assertCompatible({
      provider: "test",
      model: "test-model-1",
      mode: "ASK",
      streaming: true,
    });
    expect(streamed.model).toBe("test-model-1");
  });
});

describe("listModels registry", () => {
  it("reports configured flags, providers, and null pricing by default", async () => {
    const gateway = new AiGatewayService(fakeConfig({}));
    const response = await gateway.listModels();
    const testModel = response.models.find((m) => m.provider === "test");
    expect(testModel?.configured).toBe(true);
    expect(testModel?.capabilities).toContain("tool-calling");
    expect(testModel?.pricing ?? null).toBeNull();
    expect(response.providers?.find((p) => p.id === "anthropic")?.configured).toBe(false);
    expect(response.providers?.find((p) => p.id === "test")?.configured).toBe(true);
  });
});

describe("pricing", () => {
  it("computes cost only for explicitly priced provider:model pairs", async () => {
    const gateway = new AiGatewayService(
      fakeConfig({
        AI_MODEL_PRICING: JSON.stringify({
          "test:test-model-1": { currency: "USD", inputPer1MTokens: 1, outputPer1MTokens: 2 },
        }),
      }),
    );
    expect(
      gateway.priceFor("test", "test-model-1", {
        promptTokens: 500_000,
        completionTokens: 500_000,
        totalTokens: 1_000_000,
      }),
    ).toEqual({ amount: 1.5, currency: "USD" });
    expect(
      gateway.priceFor("test", "other", { promptTokens: 5, completionTokens: 5, totalTokens: 10 }),
    ).toBeNull();

    const generated = await gateway.generate({
      messages: [{ role: "user", content: "hello" }],
    });
    expect(generated.cost?.currency).toBe("USD");
    expect(generated.cost?.amount).toBeGreaterThan(0);
  });

  it("reports null cost when no pricing is configured", async () => {
    const gateway = new AiGatewayService(fakeConfig({}));
    const generated = await gateway.generate({
      messages: [{ role: "user", content: "hello" }],
    });
    expect(generated.cost).toBeNull();
    expect(generated.fallbackFrom).toBeUndefined();
  });
});

describe("fallback", () => {
  it("serves from a configured fallback when the primary is unconfigured", async () => {
    const gateway = new AiGatewayService(fakeConfig({ AI_FALLBACK_PROVIDER: "test" }));
    const generated = await gateway.generate({
      provider: "anthropic",
      messages: [{ role: "user", content: "hello fallback" }],
    });
    expect(generated.provider).toBe("test");
    expect(generated.fallbackFrom?.provider).toBe("anthropic");
    expect(generated.fallbackFrom?.errorCode).toBe("AI_PROVIDER_NOT_CONFIGURED");
  });

  it("surfaces the primary error when no usable fallback exists", async () => {
    const gateway = new AiGatewayService(fakeConfig({ AI_FALLBACK_PROVIDER: "anthropic" }));
    await expect(
      gateway.generate({ provider: "google", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toSatisfy((e: unknown) => errorCodeOf(e) === "AI_PROVIDER_NOT_CONFIGURED");
  });

  it("streams from the fallback when the primary fails before first chunk", async () => {
    const gateway = new AiGatewayService(fakeConfig({ AI_FALLBACK_PROVIDER: "test" }));
    const chunks: string[] = [];
    for await (const chunk of gateway.streamGenerate({
      provider: "anthropic",
      messages: [{ role: "user", content: "stream please" }],
    })) {
      chunks.push(chunk);
    }
    expect(chunks.join("")).toContain("Fake reply");
  });
});
