import { afterEach, describe, expect, it } from "vitest";
import {
  canonicalizeUrl,
  containsQuote,
  deriveExcerpt,
  hashContent,
  normalizeClaimText,
  normalizeSourceText,
  publisherFromUrl,
  snapshotMode,
} from "./source-text.js";

/**
 * 3.5.6: pure helpers for the source acquisition pipeline. No network,
 * no database.
 */

const savedMode = process.env.RESEARCH_SNAPSHOT_MODE;

afterEach(() => {
  if (savedMode === undefined) delete process.env.RESEARCH_SNAPSHOT_MODE;
  else process.env.RESEARCH_SNAPSHOT_MODE = savedMode;
});

describe("source acquisition helpers", () => {
  it("canonicalizes URLs for dedupe: no hash, tracking, www, or trailing slash", () => {
    expect(
      canonicalizeUrl("https://WWW.Example.com:443/pricing/?utm_source=news&b=2&a=1#plans"),
    ).toBe("https://example.com/pricing?a=1&b=2");
    expect(canonicalizeUrl("https://example.com/blog/free-tier/")).toBe(
      "https://example.com/blog/free-tier",
    );
    expect(canonicalizeUrl("https://example.com/")).toBe("https://example.com/");
    expect(canonicalizeUrl("not a url")).toBe("not a url");
  });

  it("normalizes text deterministically and hashes the normalized content", () => {
    const a = normalizeSourceText("  Free\u00a0tier\u200b for   small\r\nteams.\u0007  ");
    const b = normalizeSourceText("Free tier for small\nteams.");
    expect(a).toBe(b);
    expect(hashContent(a)).toBe(hashContent(b));
    expect(hashContent(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashContent(a)).not.toBe(hashContent(""));
    expect(hashContent("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("derives a bounded excerpt and publisher host from a URL", () => {
    expect(deriveExcerpt("", 50)).toBeNull();
    expect(deriveExcerpt("   ", 50)).toBeNull();
    expect(deriveExcerpt("word ".repeat(40), 50)?.length).toBeLessThanOrEqual(50);
    expect(deriveExcerpt("Free tier for up to 3 users.")).toBe("Free tier for up to 3 users.");
    expect(publisherFromUrl("https://www.example.com/pricing")).toBe("example.com");
    expect(publisherFromUrl("bad")).toBeNull();
  });

  it("matches quotes only when they appear in the source text (case/space tolerant)", () => {
    const source = "The competitor offers a free tier for up to three users.";
    expect(containsQuote(source, "offers a free   tier")).toBe(true);
    expect(containsQuote(source, "OFFERS A FREE TIER")).toBe(true);
    expect(containsQuote(source, "charges nothing forever")).toBe(false);
    expect(containsQuote(source, "   ")).toBe(false);
  });

  it("normalizes claim text for duplicate detection", () => {
    expect(normalizeClaimText("The competitor offers a FREE tier!")).toBe(
      "the competitor offers a free tier",
    );
    expect(normalizeClaimText("  ")).toBe("");
  });

  it("respects the snapshot retention mode", () => {
    delete process.env.RESEARCH_SNAPSHOT_MODE;
    expect(snapshotMode()).toBe("snapshot");
    process.env.RESEARCH_SNAPSHOT_MODE = "excerpt";
    expect(snapshotMode()).toBe("excerpt");
    process.env.RESEARCH_SNAPSHOT_MODE = "Snapshot";
    expect(snapshotMode()).toBe("snapshot");
  });
});
