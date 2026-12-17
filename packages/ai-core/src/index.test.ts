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
        // 3.2.8: tool-calling requests get a tool_calls reply.
        let parsed: { tools?: unknown } = {};
        try {
          parsed = JSON.parse(body) as { tools?: unknown };
        } catch {
          parsed = {};
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        if (Array.isArray(parsed.tools) && parsed.tools.length > 0) {
          res.end(
            JSON.stringify({
              model: "mock-model-1",
              choices: [
                {
                  message: {
                    content: "",
                    tool_calls: [
                      {
                        id: "call_1",
                        type: "function",
                        function: {
                          name: "knowledge.search",
                          arguments: JSON.stringify({ query: "due dates", limit: 3 }),
                        },
                      },
                    ],
                  },
                  finish_reason: "tool_calls",
                },
              ],
              usage: { prompt_tokens: 9, completion_tokens: 4, total_tokens: 13 },
            }),
          );
          return;
        }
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

  it("3.2.8: callTools sends function definitions and parses tool_calls arguments", async () => {
    const provider = new OpenAiCompatibleProvider("test-key", baseUrl, "mock-model-1", 5000, 0);
    const result = await provider.callTools(
      { messages: [{ role: "user", content: "search due dates" }] },
      [
        {
          name: "knowledge.search",
          description: "Search workspace knowledge",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
        },
      ],
    );
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]).toEqual({
      id: "call_1",
      name: "knowledge.search",
      arguments: { query: "due dates", limit: 3 },
    });
    expect(result.usage.totalTokens).toBe(13);
  });
});

/**
 * 3.2.14: bounded retries (never on deterministic 4xx), provider timeout,
 * and malformed-response mapping — all against local mock servers.
 */
describe("3.2.14 provider reliability", () => {
  async function withMockServer(
    handler: http.RequestListener,
    run: (baseUrl: string) => Promise<void>,
  ): Promise<void> {
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    try {
      await run(`http://127.0.0.1:${port}/v1`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it("does not retry deterministic 4xx errors, but retries 5xx up to the bound", async () => {
    let hits401 = 0;
    await withMockServer(
      (_req, res) => {
        hits401 += 1;
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
      },
      async (baseUrl) => {
        const provider = new OpenAiCompatibleProvider("k", baseUrl, "mock-model-1", 5000, 2);
        await expect(
          provider.generate({ messages: [{ role: "user", content: "hi" }] }),
        ).rejects.toThrow(/401/);
        expect(hits401).toBe(1);
      },
    );

    let hits500 = 0;
    await withMockServer(
      (_req, res) => {
        hits500 += 1;
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "boom" }));
      },
      async (baseUrl) => {
        const provider = new OpenAiCompatibleProvider("k", baseUrl, "mock-model-1", 5000, 2);
        await expect(
          provider.generate({ messages: [{ role: "user", content: "hi" }] }),
        ).rejects.toThrow(/500/);
        expect(hits500).toBe(3);
      },
    );
  });

  it("times out a hung provider within the configured bound", async () => {
    await withMockServer(
      (_req, res) => {
        setTimeout(() => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ choices: [{ message: { content: "late" } }] }));
        }, 2000).unref();
      },
      async (baseUrl) => {
        const provider = new OpenAiCompatibleProvider("k", baseUrl, "mock-model-1", 150, 0);
        const started = Date.now();
        await expect(
          provider.generate({ messages: [{ role: "user", content: "hi" }] }),
        ).rejects.toThrow(/timed out/i);
        expect(Date.now() - started).toBeLessThan(1500);
      },
    );
  });

  it("maps malformed JSON responses to a provider error instead of crashing", async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{not json at all");
      },
      async (baseUrl) => {
        const provider = new OpenAiCompatibleProvider("k", baseUrl, "mock-model-1", 5000, 0);
        await expect(
          provider.generate({ messages: [{ role: "user", content: "hi" }] }),
        ).rejects.toThrow(/AI_PROVIDER_ERROR|Unexpected|JSON/i);
      },
    );
  });
});
