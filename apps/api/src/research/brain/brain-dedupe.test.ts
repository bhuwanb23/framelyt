import { describe, expect, it } from "vitest";
import { findDedupeMatch, normalizeBrainTitle } from "./brain-dedupe.js";

/**
 * 3.5.17 gate (dedupe half): saving the same finding twice — or two findings
 * with the same statement — must resolve to ONE Brain entity, never two.
 */
describe("normalizeBrainTitle (3.5.17)", () => {
  it("collapses case, punctuation, and whitespace", () => {
    expect(normalizeBrainTitle("Activation fell — after the paywall!")).toBe(
      "activation fell after the paywall",
    );
    expect(normalizeBrainTitle("  CRM   for\tSmall Businesses ")).toBe("crm for small businesses");
  });

  it("keeps unicode letters", () => {
    expect(normalizeBrainTitle("Marché pour PME")).toBe("marché pour pme");
  });
});

describe("findDedupeMatch (3.5.17)", () => {
  const existing = [
    { id: "entity-1", title: "Activation fell after the paywall" },
    { id: "entity-2", title: "Users want templates" },
  ];

  it("matches a re-saved finding to its existing entity", () => {
    expect(findDedupeMatch("Activation fell — after the paywall!", existing)).toBe("entity-1");
  });

  it("returns null for a genuinely new statement", () => {
    expect(findDedupeMatch("Pricing is opaque", existing)).toBeNull();
  });

  it("returns null for empty titles", () => {
    expect(findDedupeMatch("!!!", existing)).toBeNull();
  });
});
