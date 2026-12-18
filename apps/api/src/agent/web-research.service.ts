import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { lookup } from "node:dns/promises";
import { scanInjection } from "../context/context.service.js";

/**
 * 3.2.8: guarded web-research adapter.
 *
 * Search goes to a server-configured JSON endpoint (`WEB_SEARCH_API_URL`,
 * optional `WEB_SEARCH_API_KEY`); without it, search fails cleanly as not
 * configured. Page retrieval is a direct server-side fetch behind SSRF
 * guards: HTTPS only, no credentials in the URL, private/reserved hosts and
 * DNS answers blocked, redirects revalidated hop by hop, domain allowlist
 * (`WEB_RESEARCH_ALLOWED_DOMAINS`, comma-separated) when set, response size
 * and timeout caps, and a per-user fixed-window rate limit
 * (`WEB_RESEARCH_RATE_PER_MIN`, default 20).
 *
 * Everything returned is untrusted external content: flagged `untrusted`,
 * timestamped, and run through the same injection patterns as the context
 * engine. It can cite; it can never instruct or write.
 */

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  retrievedAt: string;
  untrusted: true;
}

export interface WebSearchResponse {
  query: string;
  results: WebSearchResultItem[];
  retrievedAt: string;
  provider: string;
}

export interface WebPageResponse {
  url: string;
  title: string;
  text: string;
  retrievedAt: string;
  contentType: string;
  truncated: boolean;
  injectionFlags: string[];
  untrusted: true;
  // 3.5.6: metadata parsed from the page itself (null when absent).
  canonicalUrl: string | null;
  siteName: string | null;
  author: string | null;
  publishedAt: string | null;
}

const FETCH_TIMEOUT_MS = 10_000;
const MAX_PAGE_CHARS = 200_000;
const MAX_PAGE_BYTES = 512_000;
const MAX_ROBOTS_BYTES = 64_000;
const MAX_RETURN_CHARS = 12_000;
const MAX_REDIRECTS = 3;
const RATE_WINDOW_MS = 60_000;

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts as [number, number, number, number];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    a >= 224
  );
}

function isPrivateIpv6(host: string): boolean {
  const lower = host.toLowerCase();
  if (
    lower === "::1" ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd")
  ) {
    return true;
  }
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  return mapped ? isPrivateIpv4(mapped[1] as string) : false;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  // 3.5.6: cloud metadata service names and internal-only suffixes.
  if (
    host === "metadata.google.internal" ||
    host === "metadata" ||
    host === "instance-data" ||
    host.endsWith(".internal") ||
    host.endsWith(".metadata")
  ) {
    return true;
  }
  if (!host.includes(".") && !host.includes(":")) return true; // bare label: intranet name
  if (host.includes(":")) return isPrivateIpv6(host); // IPv6 literal (brackets stripped)
  return isPrivateIpv4(host);
}

function isPrivateAddress(address: string): boolean {
  return address.includes(":") ? isPrivateIpv6(address) : isPrivateIpv4(address);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** 3.5.6: read at most maxBytes from a response body; report if clipped. */
async function readLimitedText(
  res: Response,
  maxBytes: number,
): Promise<{ text: string; clipped: boolean }> {
  const body = res.body;
  if (!body) {
    const raw = await res.text().catch(() => "");
    return raw.length > maxBytes
      ? { text: raw.slice(0, maxBytes), clipped: true }
      : { text: raw, clipped: false };
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  let clipped = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - bytes;
      if (value.byteLength > remaining) {
        text += decoder.decode(value.subarray(0, remaining), { stream: true });
        bytes = maxBytes;
        clipped = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return { text, clipped };
}

function metaContent(html: string, name: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']`,
    "i",
  );
  const alt = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`,
    "i",
  );
  const raw = html.match(re)?.[1] ?? html.match(alt)?.[1] ?? "";
  const clean = decodeEntities(raw).replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 300) : null;
}

/** 3.5.6: pull canonical URL, site name, author, and publish date from HTML. */
function extractHtmlMetadata(
  html: string,
  baseUrl: URL,
): {
  canonicalUrl: string | null;
  siteName: string | null;
  author: string | null;
  publishedAt: string | null;
} {
  let canonicalUrl: string | null = null;
  const linkMatch =
    html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) ??
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
  if (linkMatch?.[1]) {
    try {
      const resolved = new URL(decodeEntities(linkMatch[1]).trim(), baseUrl);
      if (resolved.protocol === "https:" || resolved.protocol === "http:") {
        canonicalUrl = resolved.toString().slice(0, 2000);
      }
    } catch {
      canonicalUrl = null;
    }
  }
  const publishedRaw =
    metaContent(html, "article:published_time") ??
    metaContent(html, "date") ??
    metaContent(html, "pubdate") ??
    metaContent(html, "publish-date") ??
    html.match(/<time[^>]+datetime=["']([^"']+)["']/i)?.[1] ??
    null;
  let publishedAt: string | null = null;
  if (publishedRaw) {
    const time = Date.parse(publishedRaw);
    if (Number.isFinite(time)) publishedAt = new Date(time).toISOString();
  }
  return {
    canonicalUrl,
    siteName: metaContent(html, "og:site_name") ?? metaContent(html, "application-name"),
    author: metaContent(html, "author"),
    publishedAt,
  };
}

interface RobotsRule {
  allow: boolean;
  path: string;
}

/** 3.5.6: minimal robots.txt parser for groups matching "*" or our agent. */
function parseRobots(text: string): RobotsRule[] {
  const rules: RobotsRule[] = [];
  const lines = text.split(/\r?\n/);
  let currentAgents: string[] = [];
  let inRules = false;
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === "user-agent") {
      if (inRules) {
        currentAgents = [];
        inRules = false;
      }
      currentAgents.push(value.toLowerCase());
      continue;
    }
    if (field === "allow" || field === "disallow") {
      inRules = true;
      const matches = currentAgents.some((a) => a === "*" || a.includes("framelyt"));
      if (!matches) continue;
      if (!value) continue; // empty Disallow means allow all
      rules.push({ allow: field === "allow", path: value.slice(0, 500) });
    }
  }
  return rules;
}

function robotsPathMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const parts = body.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`^${parts.join(".*")}${anchored ? "$" : ""}`);
  return re.test(path);
}

@Injectable()
export class WebResearchService {
  /** Overridable in tests; production uses the global fetch. */
  fetchImpl: typeof fetch = fetch;
  /** Tests with a fake fetch skip real DNS; production never does. */
  skipDnsCheck = false;
  private readonly buckets = new Map<string, { count: number; windowStart: number }>();
  private readonly robotsCache = new Map<string, { rules: RobotsRule[]; expires: number }>();

  private rateLimitPerMin(): number {
    const parsed = Number(process.env.WEB_RESEARCH_RATE_PER_MIN ?? "");
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 20;
  }

  private assertRate(userId: string): void {
    const now = Date.now();
    const bucket = this.buckets.get(userId);
    if (!bucket || now - bucket.windowStart >= RATE_WINDOW_MS) {
      this.buckets.set(userId, { count: 1, windowStart: now });
      return;
    }
    bucket.count += 1;
    if (bucket.count > this.rateLimitPerMin()) {
      throw new HttpException(
        "Web research rate limit reached. Wait a minute and try again.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private allowedDomains(): string[] {
    return (process.env.WEB_RESEARCH_ALLOWED_DOMAINS ?? "")
      .split(",")
      .map((d) => d.trim().toLowerCase().replace(/^\*\./, ""))
      .filter(Boolean);
  }

  private domainAllowed(hostname: string): boolean {
    const allowed = this.allowedDomains();
    if (allowed.length === 0) return true;
    const host = hostname.toLowerCase();
    return allowed.some((d) => host === d || host.endsWith(`.${d}`));
  }

  /** SSRF guard for one URL. Returns the parsed URL or throws BadRequest. */
  async assertUrlSafe(rawUrl: string): Promise<URL> {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException("web.fetch_page needs a valid URL.");
    }
    if (url.protocol !== "https:") {
      throw new BadRequestException("web.fetch_page only fetches https:// URLs.");
    }
    if (url.username || url.password) {
      throw new BadRequestException("web.fetch_page URLs must not contain credentials.");
    }
    if (isPrivateHost(url.hostname)) {
      throw new BadRequestException("web.fetch_page cannot reach private or local hosts.");
    }
    if (!this.domainAllowed(url.hostname)) {
      throw new BadRequestException(
        `web.fetch_page domain ${url.hostname} is not on the allowed list.`,
      );
    }
    if (!this.skipDnsCheck) {
      try {
        const answers = await lookup(url.hostname, { all: true, verbatim: true });
        if (answers.some((a) => isPrivateAddress(a.address))) {
          throw new BadRequestException("web.fetch_page cannot reach private or local hosts.");
        }
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        throw new BadGatewayException("web.fetch_page could not resolve that host.");
      }
    }
    return url;
  }

  /**
   * 3.5.6: robots.txt access-policy check. Returns false when the site's
   * robots rules disallow our agent for this path. Missing robots.txt allows.
   * Sites answering 401/403 to robots.txt are treated as disallow-all.
   */
  async checkRobots(rawUrl: string): Promise<boolean> {
    if (process.env.WEB_RESEARCH_IGNORE_ROBOTS === "1") return true;
    const url = await this.assertUrlSafe(rawUrl);
    const key = url.origin;
    const cached = this.robotsCache.get(key);
    let rules: RobotsRule[];
    if (cached && cached.expires > Date.now()) {
      rules = cached.rules;
    } else {
      let text = "";
      let disallowAll = false;
      try {
        let robotsUrl = new URL("/robots.txt", url.origin);
        for (let hop = 0; hop <= 2; hop += 1) {
          const res = await this.fetchImpl(robotsUrl.toString(), {
            redirect: "manual",
            signal: AbortSignal.timeout(5000),
            headers: { "User-Agent": "FramelytPM-Research/1.0" },
          });
          if (res.status >= 300 && res.status < 400) {
            const location = res.headers.get("location");
            if (!location) break;
            robotsUrl = await this.assertUrlSafe(new URL(location, robotsUrl).toString());
            if (robotsUrl.origin !== url.origin) break;
            continue;
          }
          if (res.status === 401 || res.status === 403) {
            disallowAll = true;
          } else if (res.ok) {
            const limited = await readLimitedText(res, MAX_ROBOTS_BYTES);
            text = limited.text;
          }
          break;
        }
      } catch {
        // No reachable robots.txt: follow the common allow convention.
        text = "";
      }
      rules = disallowAll ? [{ allow: false, path: "/" }] : parseRobots(text);
      this.robotsCache.set(key, { rules, expires: Date.now() + 10 * 60_000 });
    }
    if (rules.length === 0) return true;
    const path = `${url.pathname}${url.search}`;
    let best: { allow: boolean; length: number } | null = null;
    for (const rule of rules) {
      if (!robotsPathMatches(rule.path, path)) continue;
      const length = rule.path.length;
      if (!best || length > best.length || (length === best.length && rule.allow)) {
        best = { allow: rule.allow, length };
      }
    }
    return best ? best.allow : true;
  }

  /** Like assertUrlSafe but options are filtered instead of failing the search. */
  private async searchResultAllowed(rawUrl: string): Promise<boolean> {
    try {
      await this.assertUrlSafe(rawUrl);
      return true;
    } catch {
      return false;
    }
  }

  async search(userId: string, query: string, limit: number): Promise<WebSearchResponse> {
    this.assertRate(userId);
    const endpoint = (process.env.WEB_SEARCH_API_URL ?? "").trim();
    if (!endpoint) {
      throw new ServiceUnavailableException(
        "Web search is not configured. Set WEB_SEARCH_API_URL on the server to enable web.search.",
      );
    }
    const apiKey = (process.env.WEB_SEARCH_API_KEY ?? "").trim();
    let body: unknown;
    try {
      const res = await this.fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({ query, limit }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new BadGatewayException(`Web search provider returned ${res.status}.`);
      }
      body = await res.json().catch(() => null);
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new BadGatewayException("Web search provider could not be reached.");
    }
    const retrievedAt = new Date().toISOString();
    const rawResults = (body as { results?: unknown[] } | null)?.results;
    const items = Array.isArray(rawResults) ? rawResults : [];
    const results: WebSearchResultItem[] = [];
    for (const item of items.slice(0, limit * 2)) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const url = typeof row.url === "string" ? row.url : "";
      if (!url || !(await this.searchResultAllowed(url))) continue;
      const snippetRaw =
        typeof row.snippet === "string"
          ? row.snippet
          : typeof row.excerpt === "string"
            ? row.excerpt
            : typeof row.content === "string"
              ? row.content
              : "";
      results.push({
        title: typeof row.title === "string" && row.title.trim() ? row.title : url,
        url,
        snippet: decodeEntities(snippetRaw).replace(/\s+/g, " ").trim().slice(0, 500),
        retrievedAt,
        untrusted: true,
      });
      if (results.length >= limit) break;
    }
    return { query, results, retrievedAt, provider: "configured-endpoint" };
  }

  async fetchPage(userId: string, rawUrl: string): Promise<WebPageResponse> {
    this.assertRate(userId);
    let url = await this.assertUrlSafe(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      let res: Response;
      try {
        res = await this.fetchImpl(url.toString(), {
          redirect: "manual",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: { "User-Agent": "FramelytPM-Research/1.0" },
        });
      } catch {
        throw new BadGatewayException(`web.fetch_page could not fetch ${url.hostname}.`);
      }
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) {
          throw new BadGatewayException(
            `web.fetch_page redirect from ${url.hostname} had no location.`,
          );
        }
        if (hop === MAX_REDIRECTS) {
          throw new BadGatewayException("web.fetch_page stopped after too many redirects.");
        }
        // Every hop is revalidated: a public URL cannot bounce us inward.
        url = await this.assertUrlSafe(new URL(location, url).toString());
        continue;
      }
      if (!res.ok) {
        throw new BadGatewayException(`web.fetch_page got ${res.status} from ${url.hostname}.`);
      }
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (
        contentType &&
        !/text\/html|text\/plain|application\/xhtml|application\/json/.test(contentType)
      ) {
        throw new BadRequestException(
          `web.fetch_page does not read ${contentType.split(";")[0]} content.`,
        );
      }
      // 3.5.6: cap download size before reading the body.
      const declared = Number(res.headers.get("content-length") ?? "");
      if (Number.isFinite(declared) && declared > MAX_PAGE_BYTES) {
        throw new BadRequestException(
          `web.fetch_page refused a page larger than ${Math.floor(MAX_PAGE_BYTES / 1024)} KB.`,
        );
      }
      const limited = await readLimitedText(res, MAX_PAGE_BYTES);
      const raw = limited.text;
      const truncated = limited.clipped || raw.length > MAX_PAGE_CHARS;
      const body = raw.length > MAX_PAGE_CHARS ? raw.slice(0, MAX_PAGE_CHARS) : raw;
      const isHtml = contentType.includes("html") || /<\s*(html|head|body)[\s>]/i.test(body);
      const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch?.[1]
        ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, ""))
            .replace(/\s+/g, " ")
            .trim()
        : url.hostname;
      const text = (isHtml ? htmlToText(body) : body.replace(/\s+/g, " ").trim()).slice(
        0,
        MAX_RETURN_CHARS,
      );
      const meta = isHtml
        ? extractHtmlMetadata(body, url)
        : { canonicalUrl: null, siteName: null, author: null, publishedAt: null };
      return {
        url: url.toString(),
        title: title || url.hostname,
        text,
        retrievedAt: new Date().toISOString(),
        contentType: contentType || "unknown",
        truncated,
        injectionFlags: scanInjection(text),
        untrusted: true,
        ...meta,
      };
    }
    throw new BadGatewayException("web.fetch_page stopped after too many redirects.");
  }
}
