import { afterAll, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { OpenAiCompatibleProvider, StubProvider, TestAiProvider, createRegistry } from "./index.js";

describe("test provider", () => {
  it("replies deterministically and counts tokens", async () => {
    const provider = new TestAiProvider();
    const result = await provider.generate({
      messages: [{ role: "user", content: "hello plan" }],
    });
    expect(result.text).toContain("Fake reply");
    expect(result.usage.totalTokens).toBeGreaterThan(0);
  });

  it("streams and makes structured output", async () => {
    const provider = new TestAiProvider();
    let text = "";
    for await (const chunk of provider.stream({
      messages: [{ role: "user", content: "hi there" }],
    })) {
      text += chunk;
    }
    expect(text.length).toBeGreaterThan(0);
    const structured = await provider.generateStructured({
      messages: [{ role: "user", content: "make json" }],
    });
    expect(structured.data).toEqual(expect.objectContaining({ ok: true }));
  });
});

describe("registry and stubs", () => {
  it("defaults to the test provider without a key", async () => {
    const created = createRegistry({});
    expect(created.active.id).toBe("test");
    const models = await created.registry.listAllModels();
    expect(models.some((m) => m.provider === "test")).toBe(true);
  });

  it("stub provider fails clearly", async () => {
    const stub = new StubProvider("anthropic", "Anthropic");
    await expect(stub.generate({ messages: [{ role: "user", content: "x" }] })).rejects.toThrow(
      /not wired yet/,
    );
  });
});

describe("OpenAI-compatible adapter with a local mock", () => {
  let server: http.Server;
  let baseUrl = "";

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("calls the mock and maps errors", async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c: Buffer) => (body += String(c)));
      req.on("end", () => {
        if (req.headers.authorization !== "Bearer test-key") {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "bad key" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "mock-model-1",
            choices: [{ message: { content: "Mock reply" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}/v1`;

    const provider = new OpenAiCompatibleProvider("test-key", baseUrl, "mock-model-1", 5000, 0);
    const result = await provider.generate({ messages: [{ role: "user", content: "hello" }] });
    expect(result.text).toBe("Mock reply");
    expect(result.usage.totalTokens).toBe(7);

    const badKey = new OpenAiCompatibleProvider("wrong-key", baseUrl, "mock-model-1", 5000, 0);
    await expect(
      badKey.generate({ messages: [{ role: "user", content: "hello" }] }),
    ).rejects.toThrow(/401/);
  });
});
