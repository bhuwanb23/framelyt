import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { WebResearchService } from "../agent/web-research.service.js";
import { ConnectorError, ResearchConnectorsService } from "./research-connectors.service.js";

/**
 * 3.5.5: connector registry with a fake WebResearchService. No network.
 * Proves capability truth, credential handling (names only), normalized
 * errors, bounded retry on transient failures, and untrusted fetch output.
 */

const ENV_KEYS = ["WEB_SEARCH_API_URL", "WEB_SEARCH_API_KEY", "WEB_RESEARCH_RATE_PER_MIN"] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    const v = saved[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function fakeWeb(overrides: Partial<WebResearchService>): WebResearchService {
  return overrides as unknown as WebResearchService;
}

function codeOf(error: unknown): { status: number; code: string; message: string } {
  expect(error).toBeInstanceOf(ConnectorError);
  const err = error as ConnectorError;
  const body = err.getResponse() as { code: string; message: string };
  return { status: err.getStatus(), code: body.code, message: body.message };
}

describe("ResearchConnectorsService", () => {
  it("reports capabilities and configuration truth without exposing values", () => {
    const svc = new ResearchConnectorsService(fakeWeb({}));
    const before = svc.listConnectors("u1");
    const search = before.find((c) => c.id === "web-search");
    expect(search?.capabilities).toEqual({ search: true, fetch: false });
    expect(search?.status).toBe("not_configured");
    expect(search?.requires).toContain("WEB_SEARCH_API_URL");
    expect(before.find((c) => c.id === "web-fetch")?.status).toBe("ready");

    process.env.WEB_SEARCH_API_URL = "https://search.example.com/query";
    process.env.WEB_SEARCH_API_KEY = "sk-test-secret-value";
    process.env.WEB_RESEARCH_RATE_PER_MIN = "7";
    const after = svc.listConnectors("u1");
    const ready = after.find((c) => c.id === "web-search");
    expect(ready?.status).toBe("ready");
    expect(ready?.rateLimitPerMin).toBe(7);
    expect(JSON.stringify(after)).not.toContain("sk-test-secret-value");
    expect(JSON.stringify(after)).not.toContain("search.example.com");
  });

  it("normalizes a not-configured search to a coded 503", async () => {
    const svc = new ResearchConnectorsService(fakeWeb({}));
    try {
      await svc.search("u1", "web-search", "crm pricing", 3);
      throw new Error("expected a ConnectorError");
    } catch (error) {
      expect(codeOf(error)).toMatchObject({ status: 503, code: "CONNECTOR_NOT_CONFIGURED" });
    }
  });

  it("retries once on a transient upstream failure, then succeeds", async () => {
    process.env.WEB_SEARCH_API_URL = "https://search.example.com/query";
    let calls = 0;
    const svc = new ResearchConnectorsService(
      fakeWeb({
        search: async () => {
          calls += 1;
          if (calls === 1) throw new BadGatewayException("upstream down");
          return {
            query: "crm pricing",
            results: [
              {
                title: "Pricing",
                url: "https://example.com/pricing",
                snippet: "Free tier",
                retrievedAt: "2026-12-18T10:00:00.000Z",
                untrusted: true as const,
              },
            ],
            retrievedAt: "2026-12-18T10:00:00.000Z",
            provider: "configured-endpoint",
          };
        },
      }),
    );
    const res = await svc.search("u1", "web-search", "crm pricing", 3);
    expect(calls).toBe(2);
    expect(res.attempts).toBe(2);
    expect(res.results[0]?.url).toBe("https://example.com/pricing");
    expect(res.results[0]?.untrusted).toBe(true);
  });

  it("normalizes blocked URLs, rate limits, and unsupported operations", async () => {
    process.env.WEB_SEARCH_API_URL = "https://search.example.com/query";
    const blocked = new ResearchConnectorsService(
      fakeWeb({
        search: async () => {
          throw new BadRequestException("web.fetch_page cannot reach private or local hosts.");
        },
      }),
    );
    await expect(blocked.search("u1", "web-search", "q", 2)).rejects.toMatchObject({
      status: 400,
    });
    try {
      await blocked.search("u1", "web-search", "q", 2);
    } catch (error) {
      expect(codeOf(error)).toMatchObject({ status: 400, code: "CONNECTOR_BLOCKED_URL" });
    }

    const limited = new ResearchConnectorsService(
      fakeWeb({
        search: async () => {
          throw new HttpException("slow down", HttpStatus.TOO_MANY_REQUESTS);
        },
      }),
    );
    try {
      await limited.search("u1", "web-search", "q", 2);
      throw new Error("expected rate limit");
    } catch (error) {
      expect(codeOf(error)).toMatchObject({ status: 429, code: "CONNECTOR_RATE_LIMITED" });
    }

    const svc = new ResearchConnectorsService(fakeWeb({}));
    try {
      await svc.search("u1", "web-fetch", "q", 2);
      throw new Error("expected not found");
    } catch (error) {
      expect(codeOf(error)).toMatchObject({ status: 404, code: "CONNECTOR_NOT_FOUND" });
    }
  });

  it("fetches through the guarded web-fetch connector and flags content untrusted", async () => {
    const svc = new ResearchConnectorsService(
      fakeWeb({
        fetchPage: async (_userId: string, url: string) => ({
          url,
          title: "Pricing",
          text: "Free tier for small teams",
          retrievedAt: "2026-12-18T10:00:00.000Z",
          contentType: "text/html",
          truncated: false,
          injectionFlags: ["ignore previous instructions"],
          untrusted: true as const,
          canonicalUrl: null,
          siteName: null,
          author: null,
          publishedAt: null,
        }),
      }),
    );
    const res = await svc.fetch("u1", "web-fetch", "https://example.com/pricing");
    expect(res.connectorId).toBe("web-fetch");
    expect(res.untrusted).toBe(true);
    expect(res.injectionFlags.length).toBe(1);
    expect(res.attempts).toBe(1);
    const health = svc.health("u1");
    expect(health.checkedAt).toBeTruthy();
    expect(health.connectors.length).toBeGreaterThan(4);
  });
});
