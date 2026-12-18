import { createHash } from "node:crypto";

/**
 * 3.5.6: pure text and URL helpers for the source acquisition pipeline.
 * No network, no database: every function is deterministic and testable.
 */

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "ref",
  "ref_src",
  "source",
]);

/** Canonical form used for dedupe and navigation: no hash, tracking, www, or trailing slash. */
export function canonicalizeUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return rawUrl.trim();
  }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  if (
    (url.protocol === "https:" && url.port === "443") ||
    (url.protocol === "http:" && url.port === "80")
  ) {
    url.port = "";
  }
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
      url.searchParams.delete(key);
    }
  }
  const sorted = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  url.search = "";
  for (const [key, value] of sorted) url.searchParams.append(key, value);
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.toString();
}

/** Normalize text for storage and hashing: NFC, no control/zero-width chars, tidy spacing. */
export function normalizeSourceText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function hashContent(normalizedText: string): string {
  return createHash("sha256").update(normalizedText, "utf8").digest("hex");
}

export function deriveExcerpt(normalizedText: string, max = 600): string | null {
  if (!normalizedText) return null;
  const clean = normalizedText.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function publisherFromUrl(rawUrl: string): string | null {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

/** Normalize a claim for duplicate detection: lowercase words without punctuation. */
export function normalizeClaimText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Case-insensitive whitespace-normalized containment check for quotes. */
export function containsQuote(sourceText: string, quote: string): boolean {
  const cleanSource = sourceText.replace(/\s+/g, " ").trim().toLowerCase();
  const cleanQuote = quote.replace(/\s+/g, " ").trim().toLowerCase();
  if (!cleanQuote) return false;
  return cleanSource.includes(cleanQuote);
}

/**
 * Retention policy: "snapshot" (default) stores the sanitized full snapshot,
 * "excerpt" stores only the short excerpt. Env: RESEARCH_SNAPSHOT_MODE.
 */
export function snapshotMode(): "snapshot" | "excerpt" {
  return (process.env.RESEARCH_SNAPSHOT_MODE ?? "").trim().toLowerCase() === "excerpt"
    ? "excerpt"
    : "snapshot";
}
