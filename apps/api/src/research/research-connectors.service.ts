import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { HttpException, HttpStatus } from "@nestjs/common";
import { getLogger } from "@onesource/observability";
import type {
  ResearchConnectorHealth,
  ResearchConnectorInfo,
  ResearchConnectorKind,
} from "@onesource/shared";
import { WebResearchService } from "../agent/web-research.service.js";

/**
 * Stage 3.5.5: external research connectors.
 *
 * One registry over existing guarded adapters: the configured search
 * endpoint and the guarded page fetcher from 3.2.8. Credentials are read
 * from server env only and never returned or logged. Errors are normalized
 * to stable codes; transient upstream failures retry once; every call is
 * logged with connector, action, outcome, and duration only.
 */

/** Safe, normalized connector error. Messages never include credentials. */
export interface ConnectorErrorBody {
  code: string;
  message: string;
}

export class ConnectorError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string) {
    super({ code, message } satisfies ConnectorErrorBody, status);
  }
}

export interface ConnectorSearchResponse {
  connectorId: string;
  query: string;
  results: {
    title: string;
    url: string;
    snippet: string;
    retrievedAt: string;
    untrusted: true;
  }[];
  retrievedAt: string;
  provider: string;
  attempts: number;
}

export interface ConnectorFetchResponse {
  connectorId: string;
  url: string;
  title: string;
  text: string;
  retrievedAt: string;
  contentType: string;
  truncated: boolean;
  injectionFlags: string[];
  untrusted: true;
  attempts: number;
}

type ConnectorDescriptor = Omit<ResearchConnectorInfo, "configured" | "status"> & {
  /** Env var NAMES checked for configuration (values never exposed). */
  envKeys: string[];
  /** Always available without credentials (e.g. direct guarded fetch). */
  alwaysAvailable?: boolean;
};

const DESCRIPTORS: ConnectorDescriptor[] = [
  {
    id: "web-search",
    label: "Web search",
    kind: "WEB_SEARCH",
    description:
      "Search the public web through the server-configured JSON search endpoint. Results are untrusted external content with citations.",
    capabilities: { search: true, fetch: false },
    requires: ["WEB_SEARCH_API_URL", "WEB_SEARCH_API_KEY"],
    envKeys: ["WEB_SEARCH_API_URL"],
    rateLimitPerMin: null,
  },
  {
    id: "web-fetch",
    label: "Web fetch (direct pages)",
    kind: "WEB_FETCH",
    description:
      "Fetch one public HTTPS page behind SSRF, redirect, size, timeout, and allowlist guards. Content is untrusted.",
    capabilities: { search: false, fetch: true },
    requires: [],
    envKeys: [],
    alwaysAvailable: true,
    rateLimitPerMin: null,
  },
  {
    id: "user-upload",
    label: "User uploads",
    kind: "USER_UPLOAD",
    description:
      "Manual source capture into a research session (add source in the workspace). Automated parsing and indexing arrive in 3.5.6.",
    capabilities: { search: false, fetch: false },
    requires: [],
    envKeys: [],
    alwaysAvailable: true,
    rateLimitPerMin: null,
  },
  {
    id: "news-search",
    label: "News search",
    kind: "NEWS_SEARCH",
    description:
      "Recent developments and news. No licensed news provider is configured; candidate providers need verified pricing and coverage first.",
    capabilities: { search: true, fetch: false },
    requires: [],
    envKeys: [],
    rateLimitPerMin: null,
  },
  {
    id: "official-websites",
    label: "Official websites",
    kind: "OFFICIAL_WEBSITE",
    description:
      "Primary company and product information via guarded page fetch (web-fetch connector).",
    capabilities: { search: false, fetch: true },
    requires: [],
    envKeys: [],
    alwaysAvailable: true,
    rateLimitPerMin: null,
  },
  {
    id: "documentation",
    label: "Documentation",
    kind: "DOCUMENTATION",
    description:
      "Technical specifications and API docs via guarded page fetch (web-fetch connector).",
    capabilities: { search: false, fetch: true },
    requires: [],
    envKeys: [],
    alwaysAvailable: true,
    rateLimitPerMin: null,
  },
  {
    id: "research-repositories",
    label: "Research repositories",
    kind: "RESEARCH_REPOSITORY",
    description:
      "Academic and industry publications (for example Crossref or Semantic Scholar). No repository provider is configured.",
    capabilities: { search: true, fetch: false },
    requires: [],
    envKeys: [],
    rateLimitPerMin: null,
  },
];

function rateLimitPerMin(): number {
  const parsed = Number(process.env.WEB_RESEARCH_RATE_PER_MIN ?? "");
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 20;
}

function envConfigured(keys: string[]): boolean {
  if (keys.length === 0) return false;
  return keys.every((key) => (process.env[key] ?? "").trim().length > 0);
}

/**
 * Normalize any adapter failure to a coded connector error. Raw exception
 * text is not passed through, so an upstream body with a key cannot leak.
 */
function normalizeError(error: unknown): ConnectorError {
  if (error instanceof ConnectorError) return error;
  if (error instanceof ServiceUnavailableException) {
    return new ConnectorError(
      HttpStatus.SERVICE_UNAVAILABLE,
      "CONNECTOR_NOT_CONFIGURED",
      "This connector is not configured on the server.",
    );
  }
  if (error instanceof HttpException) {
    if (error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
      return new ConnectorError(
        HttpStatus.TOO_MANY_REQUESTS,
        "CONNECTOR_RATE_LIMITED",
        "Connector rate limit reached. Wait a minute and try again.",
      );
    }
    if (error.getStatus() === HttpStatus.BAD_REQUEST) {
      return new ConnectorError(
        HttpStatus.BAD_REQUEST,
        "CONNECTOR_BLOCKED_URL",
        "The connector refused that URL or request.",
      );
    }
    return new ConnectorError(
      HttpStatus.BAD_GATEWAY,
      "CONNECTOR_UNAVAILABLE",
      "The connector could not reach its provider.",
    );
  }
  if (error instanceof BadRequestException) {
    return new ConnectorError(
      HttpStatus.BAD_REQUEST,
      "CONNECTOR_BLOCKED_URL",
      "The connector refused that URL or request.",
    );
  }
  if (error instanceof BadGatewayException) {
    return new ConnectorError(
      HttpStatus.BAD_GATEWAY,
      "CONNECTOR_UNAVAILABLE",
      "The connector could not reach its provider.",
    );
  }
  return new ConnectorError(
    HttpStatus.BAD_GATEWAY,
    "CONNECTOR_FAILED",
    "The connector failed unexpectedly.",
  );
}

function isTransient(error: unknown): boolean {
  const normalized = normalizeError(error);
  return normalized.getStatus() === HttpStatus.BAD_GATEWAY;
}

@Injectable()
export class ResearchConnectorsService {
  private readonly logger = getLogger("framelyt-api");
  constructor(@Inject(WebResearchService) private readonly web: WebResearchService) {}

  private resolve(descriptor: ConnectorDescriptor, _userId: string): ResearchConnectorInfo {
    const configured = descriptor.alwaysAvailable === true || envConfigured(descriptor.envKeys);
    return {
      id: descriptor.id,
      label: descriptor.label,
      kind: descriptor.kind as ResearchConnectorKind,
      description: descriptor.description,
      capabilities: descriptor.capabilities,
      configured,
      status: configured ? "ready" : "not_configured",
      requires: descriptor.requires,
      rateLimitPerMin: rateLimitPerMin(),
    };
  }

  listConnectors(userId: string): ResearchConnectorInfo[] {
    if (!userId) {
      throw new ConnectorError(
        HttpStatus.UNAUTHORIZED,
        "AUTHENTICATION_REQUIRED",
        "Sign in to use research connectors.",
      );
    }
    return DESCRIPTORS.map((d) => this.resolve(d, userId));
  }

  health(userId: string): ResearchConnectorHealth {
    return {
      checkedAt: new Date().toISOString(),
      connectors: this.listConnectors(userId),
    };
  }

  private async retryOnTransient<T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<{ value: T; attempts: number }> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        return { value: await fn(), attempts: attempt };
      } catch (error) {
        lastError = error;
        if (attempt >= 2 || !isTransient(error)) {
          this.logger.warn(
            { connector: label, attempt, code: normalizeError(error).getResponse() },
            "research connector call failed",
          );
          break;
        }
      }
    }
    throw normalizeError(lastError);
  }

  async search(
    userId: string,
    connectorId: string,
    query: string,
    limit: number,
  ): Promise<ConnectorSearchResponse> {
    const descriptor = DESCRIPTORS.find((d) => d.id === connectorId);
    if (!descriptor || !descriptor.capabilities.search) {
      throw new ConnectorError(
        HttpStatus.NOT_FOUND,
        "CONNECTOR_NOT_FOUND",
        "That connector does not support search.",
      );
    }
    const info = this.resolve(descriptor, userId);
    if (!info.configured) {
      this.logger.warn(
        { connector: connectorId, action: "search", outcome: "not_configured" },
        "research connector not configured",
      );
      throw new ConnectorError(
        HttpStatus.SERVICE_UNAVAILABLE,
        "CONNECTOR_NOT_CONFIGURED",
        "This connector is not configured on the server.",
      );
    }
    const startedAt = Date.now();
    try {
      if (connectorId !== "web-search") {
        // Other search kinds (news, repositories) have no adapter yet.
        throw new ConnectorError(
          HttpStatus.SERVICE_UNAVAILABLE,
          "CONNECTOR_NOT_CONFIGURED",
          "This connector has no adapter configured yet.",
        );
      }
      const { value, attempts } = await this.retryOnTransient(connectorId, () =>
        this.web.search(userId, query, limit),
      );
      this.logger.info(
        {
          connector: connectorId,
          action: "search",
          outcome: "ok",
          resultCount: value.results.length,
          durationMs: Date.now() - startedAt,
          attempts,
        },
        "research connector call",
      );
      return {
        connectorId,
        query,
        results: value.results,
        retrievedAt: value.retrievedAt,
        provider: value.provider,
        attempts,
      };
    } catch (error) {
      const normalized = normalizeError(error);
      this.logger.warn(
        {
          connector: connectorId,
          action: "search",
          outcome: "error",
          durationMs: Date.now() - startedAt,
        },
        "research connector call failed",
      );
      throw normalized;
    }
  }

  async fetch(userId: string, connectorId: string, url: string): Promise<ConnectorFetchResponse> {
    const descriptor = DESCRIPTORS.find((d) => d.id === connectorId);
    if (!descriptor || !descriptor.capabilities.fetch) {
      throw new ConnectorError(
        HttpStatus.NOT_FOUND,
        "CONNECTOR_NOT_FOUND",
        "That connector does not support fetch.",
      );
    }
    const info = this.resolve(descriptor, userId);
    if (!info.configured) {
      throw new ConnectorError(
        HttpStatus.SERVICE_UNAVAILABLE,
        "CONNECTOR_NOT_CONFIGURED",
        "This connector is not configured on the server.",
      );
    }
    const startedAt = Date.now();
    try {
      const { value, attempts } = await this.retryOnTransient(connectorId, () =>
        this.web.fetchPage(userId, url),
      );
      this.logger.info(
        {
          connector: connectorId,
          action: "fetch",
          outcome: "ok",
          truncated: value.truncated,
          flagCount: value.injectionFlags.length,
          durationMs: Date.now() - startedAt,
          attempts,
        },
        "research connector call",
      );
      return {
        connectorId,
        url: value.url,
        title: value.title,
        text: value.text,
        retrievedAt: value.retrievedAt,
        contentType: value.contentType,
        truncated: value.truncated,
        injectionFlags: value.injectionFlags,
        untrusted: true,
        attempts,
      };
    } catch (error) {
      const normalized = normalizeError(error);
      this.logger.warn(
        {
          connector: connectorId,
          action: "fetch",
          outcome: "error",
          durationMs: Date.now() - startedAt,
        },
        "research connector call failed",
      );
      throw normalized;
    }
  }
}
