import assert from "node:assert/strict";
import { runWithRetry, generateRequestSchema, jobRecordSchema, PERMISSIONS } from "./dist/index.js";

// Retry succeeds on third attempt.
let calls = 0;
const value = await runWithRetry(
  async () => {
    calls++;
    if (calls < 3) throw new Error("boom");
    return "ok";
  },
  { maxAttempts: 3, backoffMs: 1, timeoutMs: 1000 },
);
assert.equal(value, "ok");
assert.equal(calls, 3);

// Retry gives up after the limit.
let failCalls = 0;
await assert.rejects(
  runWithRetry(
    async () => {
      failCalls++;
      throw new Error("always");
    },
    { maxAttempts: 3, backoffMs: 1, timeoutMs: 1000 },
  ),
  /always/,
);
assert.equal(failCalls, 3);

// Timeout path.
await assert.rejects(
  runWithRetry(
    async () => {
      await new Promise((r) => setTimeout(r, 50));
      return "late";
    },
    { maxAttempts: 1, backoffMs: 0, timeoutMs: 5 },
  ),
  /timed out/i,
);

// Schemas parse.
const gen = generateRequestSchema.parse({ messages: [{ role: "user", content: "hi" }] });
assert.equal(gen.messages[0].content, "hi");

const job = jobRecordSchema.parse({
  id: "job-1",
  type: "diagnostic.ping",
  status: "queued",
  error: null,
  attemptsMade: 0,
  createdAt: new Date().toISOString(),
  startedAt: null,
  completedAt: null,
});
assert.equal(job.type, "diagnostic.ping");
assert.ok(PERMISSIONS.includes("read-workspace"));
console.log("shared tests passed");
