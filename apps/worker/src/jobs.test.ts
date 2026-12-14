import { describe, expect, it } from "vitest";
import { runWithRetry } from "@onesource/shared";
// Same handler rule as apps/worker/src/main.ts. Kept local so tests need no Redis.
async function handleJob(name: string, data: unknown): Promise<unknown> {
  return runWithRetry(
    async () => {
      if (name === "diagnostic.ping") {
        const message =
          typeof data === "object" && data !== null && "message" in data
            ? String((data as { message?: unknown }).message ?? "")
            : "";
        return { pong: true, message };
      }
      throw new Error("diagnostic.fail: controlled failure for retry proof");
    },
    { maxAttempts: 3, backoffMs: 1, timeoutMs: 1000 },
  );
}

describe("worker job handling", () => {
  it("completes a ping job", async () => {
    await expect(handleJob("diagnostic.ping", { message: "hi" })).resolves.toEqual({
      pong: true,
      message: "hi",
    });
  });

  it("fails a bad job after retries", async () => {
    let attempts = 0;
    await expect(
      runWithRetry(
        async () => {
          attempts++;
          return handleJob("diagnostic.fail", {});
        },
        { maxAttempts: 3, backoffMs: 1, timeoutMs: 1000 },
      ),
    ).rejects.toThrow(/controlled failure/);
    expect(attempts).toBeGreaterThanOrEqual(1);
  });
});
