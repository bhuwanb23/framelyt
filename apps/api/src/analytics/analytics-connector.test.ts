import { describe, expect, it } from "vitest";
import {
  PosthogConnectorAdapter,
  getConnectorAdapter,
  mapPosthogQueryRows,
  type AnalyticsConnectorAdapter,
} from "./analytics-connector.js";

// Stage 3.14.6: PostHog adapter unit tests with a stubbed fetch —
// no network, no real credentials (env objects passed explicitly).

function stubFetch(
  respond: (url: string, init?: RequestInit) => { status: number; body: unknown },
  captured?: { url: string; init?: RequestInit },
): typeof fetch {
  return (async (input: string, init?: RequestInit) => {
    if (captured) {
      captured.url = input;
      captured.init = init;
    }
    const { status, body } = respond(input, init);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as Response;
  }) as typeof fetch;
}

const config = { host: "https://eu.posthog.com", projectRef: "12345", credentialEnvRef: "PH_KEY" };
const env = { PH_KEY: "phx_secret_test" } as NodeJS.ProcessEnv;

describe("mapPosthogQueryRows", () => {
  it("maps [bucket, value] rows and skips malformed entries", () => {
    const mapped = mapPosthogQueryRows([
      ["2026-01-01T00:00:00.000Z", 42],
      ["2026-01-02", "7"],
      ["not-a-date", 3],
      [null, 1],
      "junk",
    ]);
    expect(mapped.rows).toHaveLength(2);
    expect(mapped.rows[0]!.periodStart).toBe("2026-01-01T00:00:00.000Z");
    expect(mapped.rows[0]!.value).toBe(42);
    expect(mapped.rows[1]!.value).toBe(7);
    expect(mapped.skippedCount).toBe(3);
  });

  it("tolerates non-array payloads", () => {
    expect(mapPosthogQueryRows(undefined).rows).toEqual([]);
    expect(mapPosthogQueryRows({ results: [] }).rows).toEqual([]);
  });
});

describe("PosthogConnectorAdapter.validateConnection", () => {
  it("is UNCONFIGURED when the credential env var is missing", async () => {
    const adapter = new PosthogConnectorAdapter(stubFetch(() => ({ status: 200, body: {} })));
    const check = await adapter.validateConnection(config, {});
    expect(check.status).toBe("UNCONFIGURED");
    expect(check.message).toContain("PH_KEY");
  });

  it("is UNCONFIGURED when projectRef is missing", async () => {
    const adapter = new PosthogConnectorAdapter(stubFetch(() => ({ status: 200, body: {} })));
    const check = await adapter.validateConnection({ credentialEnvRef: "PH_KEY" }, env);
    expect(check.status).toBe("UNCONFIGURED");
    expect(check.message).toContain("projectRef");
  });

  it("is HEALTHY on a 200 HogQL ping and sends the Bearer credential", async () => {
    const captured: { url: string; init?: RequestInit } = { url: "" };
    const adapter = new PosthogConnectorAdapter(
      stubFetch(() => ({ status: 200, body: { results: [[1]] } }), captured),
    );
    const check = await adapter.validateConnection(config, env);
    expect(check.status).toBe("HEALTHY");
    expect(captured.url).toBe("https://eu.posthog.com/api/projects/12345/query");
    const headers = captured.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer phx_secret_test");
    const body = JSON.parse(String(captured.init?.body)) as {
      query: { kind: string; query: string };
    };
    expect(body.query.kind).toBe("HogQLQuery");
  });

  it("maps 401 to UNAUTHORIZED and 429 to RATE_LIMITED", async () => {
    const unauthorized = new PosthogConnectorAdapter(stubFetch(() => ({ status: 401, body: {} })));
    expect((await unauthorized.validateConnection(config, env)).status).toBe("UNAUTHORIZED");
    const limited = new PosthogConnectorAdapter(stubFetch(() => ({ status: 429, body: {} })));
    expect((await limited.validateConnection(config, env)).status).toBe("RATE_LIMITED");
  });
});

describe("PosthogConnectorAdapter.fetchRows", () => {
  it("builds a grain-bucketed HogQL count query and maps results", async () => {
    const captured: { url: string; init?: RequestInit } = { url: "" };
    const adapter = new PosthogConnectorAdapter(
      stubFetch(
        () => ({
          status: 200,
          body: {
            results: [
              ["2026-01-01T00:00:00.000Z", 5],
              ["2026-02-01T00:00:00.000Z", 9],
            ],
          },
        }),
        captured,
      ),
    );
    const result = await adapter.fetchRows(config, env, {
      datasetId: "events",
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-03-01T00:00:00.000Z",
      timeGrain: "MONTH",
    });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[1]!.value).toBe(9);
    expect(result.cursor).toBeNull();
    const body = JSON.parse(String(captured.init?.body)) as { query: { query: string } };
    expect(body.query.query).toContain("toStartOfMonth(timestamp)");
    expect(body.query.query).toContain("COUNT()");
    expect(body.query.query).toContain("timestamp >= '2026-01-01T00:00:00.000Z'");
  });

  it("rejects unknown datasets", async () => {
    const adapter = new PosthogConnectorAdapter(stubFetch(() => ({ status: 200, body: {} })));
    await expect(
      adapter.fetchRows(config, env, {
        datasetId: "secrets",
        from: "2026-01-01T00:00:00.000Z",
        to: "2026-02-01T00:00:00.000Z",
        timeGrain: "DAY",
      }),
    ).rejects.toThrowError(/Unknown PostHog dataset/);
  });
});

describe("connector registry", () => {
  it("resolves POSTHOG and returns null for import-only kinds", () => {
    const adapter: AnalyticsConnectorAdapter | null = getConnectorAdapter("POSTHOG");
    expect(adapter?.capabilities().supportsSync).toBe(true);
    expect(getConnectorAdapter("MANUAL")).toBeNull();
    expect(getConnectorAdapter("CSV_IMPORT")).toBeNull();
  });
});
