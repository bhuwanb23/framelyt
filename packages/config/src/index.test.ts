import { describe, expect, it } from "vitest";
import { parseCorsOrigins, parseServerEnv, summarizeEnv } from "./index.js";

describe("server env", () => {
  it("uses safe local defaults", () => {
    const env = parseServerEnv({});
    expect(env.API_PORT).toBe(4000);
    expect(env.NODE_ENV).toBe("development");
  });

  it("rejects a weak production secret", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "short",
        CORS_ORIGINS: "https://app.example.com",
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("rejects localhost CORS in production", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "x".repeat(40),
        CORS_ORIGINS: "http://localhost:3000",
      }),
    ).toThrow(/CORS_ORIGINS/);
  });

  it("hides secret values in the summary", () => {
    const summary = summarizeEnv(parseServerEnv({ OPENAI_API_KEY: "sk-should-not-show" }));
    expect(summary.OPENAI_API_KEY).toBe("set (hidden)");
    expect(JSON.stringify(summary)).not.toContain("sk-should-not-show");
  });

  it("trims CORS origins", () => {
    expect(parseCorsOrigins("https://a.com, https://b.com/")).toEqual([
      "https://a.com",
      "https://b.com",
    ]);
  });
});
