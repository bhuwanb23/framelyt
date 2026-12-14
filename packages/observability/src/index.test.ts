import { describe, expect, it } from "vitest";
import { Writable } from "node:stream";
import {
  classifyError,
  createLogger,
  currentRequestId,
  runWithRequestContext,
  withSpan,
} from "./index.js";

describe("error taxonomy", () => {
  it("maps errors to categories", () => {
    expect(classifyError({ name: "ZodError" })).toBe("validation");
    expect(classifyError({ status: 401 })).toBe("authentication");
    expect(classifyError({ status: 403 })).toBe("authorization");
    expect(classifyError({ code: "JOB_TIMEOUT" })).toBe("queue");
    expect(classifyError(Object.assign(new Error("ai"), { name: "AiProviderError" }))).toBe(
      "ai-provider",
    );
    expect(classifyError(new Error("x"))).toBe("internal");
  });
});

describe("request context", () => {
  it("keeps the id inside the context only", async () => {
    const inside = await runWithRequestContext({ requestId: "req-1" }, async () =>
      currentRequestId(),
    );
    expect(inside).toBe("req-1");
    expect(currentRequestId()).toBeUndefined();
  });

  it("runs a traced function", async () => {
    await expect(withSpan("test.span", async () => 42)).resolves.toBe(42);
  });
});

describe("log redaction", () => {
  it("hides secrets", async () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(String(chunk));
        cb();
      },
    });
    const logger = createLogger("test-service", "info", stream);
    logger.info({ apiKey: "super-secret-value", password: "hunter2", ok: true }, "test log");
    await new Promise((r) => setTimeout(r, 30));
    const out = chunks.join("");
    expect(out).not.toContain("super-secret-value");
    expect(out).not.toContain("hunter2");
    expect(out).toContain("[Redacted]");
  });
});
