import assert from "node:assert/strict";
import http from "node:http";
import { classifyError, currentRequestId, runWithRequestContext, withSpan } from "./dist/index.js";

assert.equal(classifyError(new Error("x")), "internal");
assert.equal(classifyError({ name: "ZodError" }), "validation");
assert.equal(classifyError({ status: 401 }), "authentication");
assert.equal(classifyError({ status: 403 }), "authorization");
assert.equal(classifyError({ code: "JOB_TIMEOUT" }), "queue");
assert.equal(
  classifyError(Object.assign(new Error("ai"), { name: "AiProviderError" })),
  "ai-provider",
);

const inside = await runWithRequestContext({ requestId: "req-test-1" }, async () =>
  currentRequestId(),
);
assert.equal(inside, "req-test-1");
assert.equal(currentRequestId(), undefined);

const spanValue = await withSpan("test.span", async () => 42);
assert.equal(spanValue, 42);

// Redaction: pino must hide secrets in output.
import { Writable } from "node:stream";
import { createLogger } from "./dist/index.js";
const chunks = [];
const stream = new Writable({
  write(chunk, _enc, cb) {
    chunks.push(String(chunk));
    cb();
  },
});
const logger = createLogger("test-service", "info", stream);
logger.info({ apiKey: "super-secret-value", password: "hunter2", ok: true }, "test log");
await new Promise((r) => setTimeout(r, 50));
const out = chunks.join("");
assert.ok(!out.includes("super-secret-value"), "apiKey leaked");
assert.ok(!out.includes("hunter2"), "password leaked");
assert.ok(out.includes("[Redacted]"), "redaction marker missing");
console.log("observability tests passed");
