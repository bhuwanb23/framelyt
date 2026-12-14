import assert from "node:assert/strict";
import http from "node:http";
import {
  TestAiProvider,
  OpenAiCompatibleProvider,
  StubProvider,
  createRegistry,
} from "./dist/index.js";

const test = new TestAiProvider();
const gen = await test.generate({ messages: [{ role: "user", content: "hello plan" }] });
assert.ok(gen.text.includes("Fake reply"));
assert.equal(gen.provider, "test");
assert.ok(gen.usage.totalTokens > 0);

const structured = await test.generateStructured({
  messages: [{ role: "user", content: "make json" }],
});
assert.equal(structured.data.ok, true);

let streamed = "";
for await (const chunk of test.stream({ messages: [{ role: "user", content: "hi there" }] })) {
  streamed += chunk;
}
assert.ok(streamed.length > 0);

const tools = await test.callTools({ messages: [{ role: "user", content: "use tool" }] }, [
  { name: "search" },
]);
assert.equal(tools.toolCalls[0].name, "search");

// Stub provider fails clearly, never fakes success.
const stub = new StubProvider("anthropic", "Anthropic");
await assert.rejects(
  stub.generate({ messages: [{ role: "user", content: "x" }] }),
  /not wired yet/,
);

// Registry defaults to test provider with no key.
const noKey = createRegistry({});
assert.equal(noKey.active.id, "test");
const models = await noKey.registry.listAllModels();
assert.ok(models.some((m) => m.provider === "test"));

// OpenAI-compatible adapter against a local mock server. No paid key needed.
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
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
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
try {
  const provider = new OpenAiCompatibleProvider(
    "test-key",
    `http://127.0.0.1:${port}/v1`,
    "mock-model-1",
    5000,
    0,
  );
  const result = await provider.generate({
    messages: [{ role: "user", content: "hello" }],
  });
  assert.equal(result.text, "Mock reply");
  assert.equal(result.usage.totalTokens, 7);

  const badKey = new OpenAiCompatibleProvider(
    "wrong-key",
    `http://127.0.0.1:${port}/v1`,
    "mock-model-1",
    5000,
    0,
  );
  await assert.rejects(badKey.generate({ messages: [{ role: "user", content: "hello" }] }), /401/);
} finally {
  server.close();
}
console.log("ai-core tests passed");
