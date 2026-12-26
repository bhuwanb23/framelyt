import type {
  AnalyticsConnectionStatus,
  AnalyticsConnectorConfig,
  AnalyticsDataSourceKind,
  ConnectorCapabilities,
  DatasetDescriptor,
  MetricTimeGrain,
} from "@onesource/shared";

/**
 * Stage 3.14.6: connector framework. Adapters implement the
 * blueprint contract (capabilities / validate / discover / query)
 * against env-resolved credentials — config stores only the env
 * var NAME (`credentialEnvRef`), never the secret. PostHog is the
 * first production adapter, using the HogQL query API verified
 * against current PostHog docs: POST {host}/api/projects/{id}/query
 * with `Authorization: Bearer <personal_api_key>` and a
 * `{query: {kind: "HogQLQuery", query}}` body returning
 * `{results: any[][], columns}`.
 */

export interface ConnectorRow {
  periodStart: string;
  value: number;
  dimensions: Record<string, string>;
}

export interface ConnectorFetchQuery {
  datasetId: string;
  from: string;
  to: string;
  timeGrain: MetricTimeGrain;
}

export interface ConnectorFetchResult {
  rows: ConnectorRow[];
  skippedCount: number;
  cursor: string | null;
}

export interface ConnectionCheck {
  status: AnalyticsConnectionStatus;
  message: string | null;
}

export interface AnalyticsConnectorAdapter {
  kind: AnalyticsDataSourceKind;
  capabilities(): ConnectorCapabilities;
  validateConnection(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
  ): Promise<ConnectionCheck>;
  discoverDatasets(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
  ): Promise<DatasetDescriptor[]>;
  fetchRows(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
    query: ConnectorFetchQuery,
  ): Promise<ConnectorFetchResult>;
}

export class ConnectorNotConfiguredError extends Error {
  readonly status: AnalyticsConnectionStatus;
  constructor(message: string, status: AnalyticsConnectionStatus = "UNCONFIGURED") {
    super(message);
    this.status = status;
  }
}

export class ConnectorHttpError extends Error {
  readonly httpStatus: number;
  constructor(httpStatus: number, message: string) {
    super(message);
    this.httpStatus = httpStatus;
  }
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

function resolveCredential(
  config: AnalyticsConnectorConfig,
  env: NodeJS.ProcessEnv,
): { key: string } | { missingReason: string } {
  const ref = config.credentialEnvRef?.trim();
  if (!ref) {
    return { missingReason: "No credentialEnvRef configured on this data source." };
  }
  const key = env[ref]?.trim();
  if (!key) {
    return { missingReason: `Credential environment variable ${ref} is not set.` };
  }
  return { key };
}

const GRAIN_BUCKET: Record<MetricTimeGrain, string> = {
  HOUR: "toStartOfHour(timestamp)",
  DAY: "toDate(timestamp)",
  WEEK: "toStartOfWeek(timestamp)",
  MONTH: "toStartOfMonth(timestamp)",
  QUARTER: "toStartOfQuarter(timestamp)",
};

/** Pure mapping of HogQL `[period_start, value]` result rows. */
export function mapPosthogQueryRows(results: unknown): {
  rows: ConnectorRow[];
  skippedCount: number;
} {
  const rows: ConnectorRow[] = [];
  let skippedCount = 0;
  if (!Array.isArray(results)) return { rows, skippedCount: 0 };
  for (const entry of results) {
    if (!Array.isArray(entry) || entry.length < 2) {
      skippedCount += 1;
      continue;
    }
    const bucket = entry[0];
    const value = Number(entry[1]);
    const date =
      typeof bucket === "string" || typeof bucket === "number" ? new Date(bucket) : new Date(NaN);
    if (Number.isNaN(date.getTime()) || !Number.isFinite(value)) {
      skippedCount += 1;
      continue;
    }
    rows.push({ periodStart: date.toISOString(), value, dimensions: {} });
  }
  return { rows, skippedCount };
}

export class PosthogConnectorAdapter implements AnalyticsConnectorAdapter {
  readonly kind: AnalyticsDataSourceKind = "POSTHOG";
  constructor(private readonly fetchFn: FetchFn = fetch) {}

  capabilities(): ConnectorCapabilities {
    return {
      kind: this.kind,
      supportsSync: true,
      supportsDiscovery: true,
      // Time-window syncs are repeatable; no upstream cursor exists.
      supportsIncremental: false,
    };
  }

  private host(config: AnalyticsConnectorConfig): string {
    return config.host?.trim().replace(/\/+$/, "") || "https://us.posthog.com";
  }

  private async runQuery(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
    hogql: string,
  ): Promise<unknown> {
    const projectRef = config.projectRef?.trim();
    if (!projectRef) {
      throw new ConnectorNotConfiguredError(
        "No PostHog projectRef configured on this data source.",
      );
    }
    const credential = resolveCredential(config, env);
    if ("missingReason" in credential) {
      throw new ConnectorNotConfiguredError(credential.missingReason);
    }
    const url = `${this.host(config)}/api/projects/${encodeURIComponent(projectRef)}/query`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${credential.key}`,
        },
        body: JSON.stringify({
          query: { kind: "HogQLQuery", query: hogql, name: "framelyt-analytics-sync" },
        }),
        signal: controller.signal,
      });
    } catch (err) {
      throw new ConnectorHttpError(
        0,
        `Could not reach PostHog host (${err instanceof Error ? err.message : "network error"}).`,
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new ConnectorHttpError(
        response.status,
        `PostHog query failed with HTTP ${response.status}.`,
      );
    }
    return (await response.json()) as { results?: unknown };
  }

  async validateConnection(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
  ): Promise<ConnectionCheck> {
    if (!config.projectRef?.trim()) {
      return {
        status: "UNCONFIGURED",
        message: "No PostHog projectRef configured on this data source.",
      };
    }
    const credential = resolveCredential(config, env);
    if ("missingReason" in credential) {
      return { status: "UNCONFIGURED", message: credential.missingReason };
    }
    try {
      await this.runQuery(config, env, "SELECT 1 LIMIT 1");
      return { status: "HEALTHY", message: null };
    } catch (err) {
      if (err instanceof ConnectorHttpError) {
        if (err.httpStatus === 401 || err.httpStatus === 403) {
          return {
            status: "UNAUTHORIZED",
            message: "PostHog rejected the credential (HTTP 401/403).",
          };
        }
        if (err.httpStatus === 429) {
          return {
            status: "RATE_LIMITED",
            message: "PostHog rate limited the request (HTTP 429).",
          };
        }
        return { status: "UNREACHABLE", message: err.message };
      }
      if (err instanceof ConnectorNotConfiguredError) {
        return { status: err.status, message: err.message };
      }
      return { status: "UNREACHABLE", message: "Unexpected validation error." };
    }
  }

  async discoverDatasets(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
  ): Promise<DatasetDescriptor[]> {
    const check = await this.validateConnection(config, env);
    if (check.status !== "HEALTHY") {
      throw new ConnectorNotConfiguredError(
        check.message ?? `Connector is ${check.status}.`,
        check.status,
      );
    }
    return [
      {
        id: "events",
        name: "Events",
        description: "Event counts bucketed by the metric time grain over the requested window.",
      },
    ];
  }

  async fetchRows(
    config: AnalyticsConnectorConfig,
    env: NodeJS.ProcessEnv,
    query: ConnectorFetchQuery,
  ): Promise<ConnectorFetchResult> {
    if (query.datasetId !== "events") {
      throw new ConnectorNotConfiguredError(`Unknown PostHog dataset: ${query.datasetId}.`);
    }
    // from/to arrive as normalized ISO strings from the service
    // (validated timestamps), so interpolation cannot inject SQL.
    const bucket = GRAIN_BUCKET[query.timeGrain];
    const hogql = [
      `SELECT ${bucket} AS period_start, COUNT() AS value FROM events`,
      `WHERE timestamp >= '${query.from}' AND timestamp < '${query.to}'`,
      "GROUP BY period_start ORDER BY period_start LIMIT 50000",
    ].join(" ");
    const payload = (await this.runQuery(config, env, hogql)) as { results?: unknown };
    const mapped = mapPosthogQueryRows(payload.results);
    return { rows: mapped.rows, skippedCount: mapped.skippedCount, cursor: null };
  }
}

const ADAPTERS: Partial<Record<AnalyticsDataSourceKind, AnalyticsConnectorAdapter>> = {
  POSTHOG: new PosthogConnectorAdapter(),
};

export function getConnectorAdapter(
  kind: AnalyticsDataSourceKind,
): AnalyticsConnectorAdapter | null {
  return ADAPTERS[kind] ?? null;
}

export function connectorCapabilitiesFor(kind: AnalyticsDataSourceKind): ConnectorCapabilities {
  const adapter = getConnectorAdapter(kind);
  if (adapter) return adapter.capabilities();
  return { kind, supportsSync: false, supportsDiscovery: false, supportsIncremental: false };
}
