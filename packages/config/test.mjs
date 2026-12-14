import assert from "node:assert/strict";
import { parseServerEnv, parseCorsOrigins, summarizeEnv } from "./dist/index.js";

const local = parseServerEnv({});
assert.equal(local.API_PORT, 4000);
assert.equal(local.NODE_ENV, "development");

const prod = parseServerEnv({
  NODE_ENV: "production",
  BETTER_AUTH_SECRET: "x".repeat(40),
  CORS_ORIGINS: "https://app.example.com",
  BETTER_AUTH_URL: "https://api.example.com/api/v1",
});
assert.equal(prod.NODE_ENV, "production");

// Production with weak secret fails clearly.
assert.throws(
  () =>
    parseServerEnv({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "short",
      CORS_ORIGINS: "https://app.example.com",
    }),
  /BETTER_AUTH_SECRET/,
);

// Production with localhost CORS fails clearly.
assert.throws(
  () =>
    parseServerEnv({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "x".repeat(40),
      CORS_ORIGINS: "http://localhost:3000",
    }),
  /CORS_ORIGINS/,
);

assert.deepEqual(parseCorsOrigins("https://a.com, https://b.com/"), [
  "https://a.com",
  "https://b.com",
]);

const summary = summarizeEnv(parseServerEnv({ OPENAI_API_KEY: "sk-test-value-should-not-show" }));
assert.equal(summary.OPENAI_API_KEY, "set (hidden)");
assert.ok(!JSON.stringify(summary).includes("sk-test-value"));
console.log("config tests passed");
