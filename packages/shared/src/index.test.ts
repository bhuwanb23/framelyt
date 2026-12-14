import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  createWorkspaceSchema,
  formatDateUtc,
  generateRequestSchema,
  isValidId,
  jobRecordSchema,
  paginationQuerySchema,
  parseJsonSafe,
  PERMISSIONS,
  runWithRetry,
} from "./index.js";

describe("shared utilities", () => {
  it("formats a UTC date and falls back for bad input", () => {
    expect(formatDateUtc("2026-12-14T09:00:00.000Z")).toBe("2026-12-14");
    expect(formatDateUtc("not-a-date")).toBe("not-a-date");
  });

  it("parses JSON safely", () => {
    expect(parseJsonSafe('{"a":1}', { a: 0 })).toEqual({ a: 1 });
    expect(parseJsonSafe("bad", { a: 0 })).toEqual({ a: 0 });
    expect(parseJsonSafe(null, { a: 0 })).toEqual({ a: 0 });
  });

  it("checks ids", () => {
    expect(isValidId("abc")).toBe(true);
    expect(isValidId("")).toBe(false);
    expect(isValidId(42)).toBe(false);
  });
});

describe("validation schemas", () => {
  it("accepts a good AI request and rejects an empty one", () => {
    expect(
      generateRequestSchema.parse({ messages: [{ role: "user", content: "hi" }] }).messages,
    ).toHaveLength(1);
    expect(() => generateRequestSchema.parse({ messages: [] })).toThrow();
  });

  it("parses workspace and project inputs", () => {
    expect(createWorkspaceSchema.parse({ name: "  Demo  " }).name).toBe("Demo");
    expect(() => createWorkspaceSchema.parse({ name: "" })).toThrow();
    expect(createProjectSchema.parse({ name: "P1" }).name).toBe("P1");
  });

  it("applies pagination defaults", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it("validates a job record", () => {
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
    expect(job.status).toBe("queued");
  });

  it("lists permission categories", () => {
    expect(PERMISSIONS).toContain("read-workspace");
    expect(PERMISSIONS).toContain("publish-or-share");
  });
});

describe("runWithRetry", () => {
  it("succeeds after retries", async () => {
    let calls = 0;
    const value = await runWithRetry(
      async () => {
        calls++;
        if (calls < 3) throw new Error("boom");
        return "ok";
      },
      { maxAttempts: 3, backoffMs: 1, timeoutMs: 1000 },
    );
    expect(value).toBe("ok");
    expect(calls).toBe(3);
  });

  it("fails after the limit", async () => {
    let calls = 0;
    await expect(
      runWithRetry(
        async () => {
          calls++;
          throw new Error("always");
        },
        { maxAttempts: 3, backoffMs: 1, timeoutMs: 1000 },
      ),
    ).rejects.toThrow("always");
    expect(calls).toBe(3);
  });

  it("times out slow work", async () => {
    await expect(
      runWithRetry(
        async () => {
          await new Promise((r) => setTimeout(r, 50));
          return "late";
        },
        { maxAttempts: 1, backoffMs: 0, timeoutMs: 5 },
      ),
    ).rejects.toThrow(/timed out/i);
  });
});
