import { describe, expect, it } from "vitest";
import type {
  CompetitorProfile,
  CompetitorReport,
  MarketReport,
  MarketSizingFigure,
} from "@onesource/shared";
import {
  diffCompetitorReports,
  validateCompetitorProfile,
  validateMarketFigure,
  validateMarketReport,
} from "./research-engines.service.js";

/**
 * 3.5.9: server-side provenance enforcement for market sizing figures.
 * Unprovenanced numbers must never survive validation as facts.
 */

const claimIds = new Set(["claim-1", "claim-2"]);
const sourceIds = new Set(["source-1"]);

function figure(overrides: Partial<MarketSizingFigure>): MarketSizingFigure {
  return {
    tier: "TAM",
    label: "Total addressable market",
    type: "PUBLISHED",
    amount: 1250000,
    currency: "USD",
    claimId: "claim-1",
    sourceId: "source-1",
    formula: null,
    inputs: [],
    note: null,
    ...overrides,
  };
}

describe("validateMarketFigure (3.5.9)", () => {
  it("keeps a PUBLISHED figure citing a real session claim", () => {
    const out = validateMarketFigure(figure({}), claimIds, sourceIds);
    expect(out.type).toBe("PUBLISHED");
    expect(out.amount).toBe(1250000);
    expect(out.claimId).toBe("claim-1");
  });

  it("keeps a PUBLISHED figure citing only a real session source", () => {
    const out = validateMarketFigure(figure({ claimId: null }), claimIds, sourceIds);
    expect(out.type).toBe("PUBLISHED");
    expect(out.sourceId).toBe("source-1");
  });

  it("downgrades a fabricated PUBLISHED figure to UNSUPPORTED with amount nulled", () => {
    const out = validateMarketFigure(
      figure({ claimId: "claim-fabricated", sourceId: null }),
      claimIds,
      sourceIds,
    );
    expect(out.type).toBe("UNSUPPORTED");
    expect(out.amount).toBeNull();
    expect(out.claimId).toBeNull();
    expect(out.note).toContain("Downgraded to UNSUPPORTED");
  });

  it("downgrades a PUBLISHED figure without an amount", () => {
    const out = validateMarketFigure(figure({ amount: null }), claimIds, sourceIds);
    expect(out.type).toBe("UNSUPPORTED");
    expect(out.amount).toBeNull();
  });

  it("recomputes a CALCULATED amount as the product of its inputs", () => {
    const out = validateMarketFigure(
      figure({
        type: "CALCULATED",
        amount: 999999,
        claimId: null,
        sourceId: null,
        formula: "businesses × annual spend",
        inputs: [
          { label: "Businesses", value: 10000, kind: "ASSUMPTION", claimId: null, sourceId: null },
          { label: "Annual spend", value: 120, kind: "ASSUMPTION", claimId: null, sourceId: null },
        ],
      }),
      claimIds,
      sourceIds,
    );
    expect(out.type).toBe("CALCULATED");
    expect(out.amount).toBe(1200000);
    expect(out.note).toContain("recomputed");
  });

  it("leaves an exactly-matching CALCULATED amount untouched", () => {
    const out = validateMarketFigure(
      figure({
        type: "CALCULATED",
        amount: 1200,
        claimId: null,
        sourceId: null,
        inputs: [
          { label: "Users", value: 12, kind: "ASSUMPTION", claimId: null, sourceId: null },
          { label: "Spend", value: 100, kind: "ASSUMPTION", claimId: null, sourceId: null },
        ],
      }),
      claimIds,
      sourceIds,
    );
    expect(out.amount).toBe(1200);
    expect(out.note).toBeNull();
  });

  it("downgrades CALCULATED figures with an untraced CLAIM input", () => {
    const out = validateMarketFigure(
      figure({
        type: "CALCULATED",
        amount: 500,
        claimId: null,
        sourceId: null,
        inputs: [
          { label: "Spend", value: 5, kind: "CLAIM", claimId: "claim-unknown", sourceId: null },
          { label: "Users", value: 100, kind: "ASSUMPTION", claimId: null, sourceId: null },
        ],
      }),
      claimIds,
      sourceIds,
    );
    expect(out.type).toBe("UNSUPPORTED");
    expect(out.amount).toBeNull();
  });

  it("accepts CALCULATED inputs traced to real claims", () => {
    const out = validateMarketFigure(
      figure({
        type: "CALCULATED",
        amount: 250,
        claimId: null,
        sourceId: null,
        inputs: [
          { label: "Spend", value: 5, kind: "CLAIM", claimId: "claim-2", sourceId: null },
          { label: "Users", value: 50, kind: "ASSUMPTION", claimId: null, sourceId: null },
        ],
      }),
      claimIds,
      sourceIds,
    );
    expect(out.type).toBe("CALCULATED");
    expect(out.amount).toBe(250);
  });

  it("downgrades CALCULATED figures with no inputs", () => {
    const out = validateMarketFigure(
      figure({ type: "CALCULATED", claimId: null, sourceId: null, inputs: [] }),
      claimIds,
      sourceIds,
    );
    expect(out.type).toBe("UNSUPPORTED");
  });

  it("keeps ASSUMPTION figures as explicitly unverified", () => {
    const out = validateMarketFigure(
      figure({ type: "ASSUMPTION", claimId: null, sourceId: null }),
      claimIds,
      sourceIds,
    );
    expect(out.type).toBe("ASSUMPTION");
    expect(out.amount).toBe(1250000);
  });

  it("forces UNSUPPORTED amounts to null", () => {
    const out = validateMarketFigure(
      figure({ type: "UNSUPPORTED", amount: 777, claimId: null, sourceId: null }),
      claimIds,
      sourceIds,
    );
    expect(out.amount).toBeNull();
  });
});

describe("validateMarketReport (3.5.9)", () => {
  it("filters section claimIds to session claims and normalizes tiers", () => {
    const report: MarketReport = {
      landscape: "Landscape.",
      segments: [
        { name: "SMB", description: "Small businesses.", claimIds: ["claim-1", "claim-bogus"] },
      ],
      geography: [],
      trends: [{ statement: "Growing.", claimIds: ["claim-bogus"] }],
      growthDrivers: [],
      barriers: [],
      regulatory: [],
      opportunity: "Opportunity.",
      sizing: {
        tam: figure({ tier: "SAM" }),
        sam: null,
        som: figure({
          tier: "TAM",
          type: "UNSUPPORTED",
          amount: null,
          claimId: null,
          sourceId: null,
        }),
      },
    };
    const out = validateMarketReport(report, claimIds, sourceIds);
    expect(out.segments[0]?.claimIds).toEqual(["claim-1"]);
    expect(out.trends[0]?.claimIds).toEqual([]);
    expect(out.sizing.tam?.tier).toBe("TAM");
    expect(out.sizing.som?.tier).toBe("SOM");
    expect(out.sizing.som?.type).toBe("UNSUPPORTED");
  });
});

// ---------------------------------------------------------------------------
// 3.5.10: competitor grounding + diff. Absence of evidence must stay
// UNVERIFIED/NOT_MENTIONED — never rewritten as "feature absent".
// ---------------------------------------------------------------------------

const competitorClaims = new Map([
  [
    "claim-1",
    {
      id: "claim-1",
      text: "A rival offers a free plan for teams of up to five people.",
      quote: "A rival offers a free plan for teams of up to five people.",
      sourceId: "source-1",
    },
  ],
]);
const competitorSources = new Map([
  ["source-1", { id: "source-1", retrievedAt: new Date("2026-02-02T00:00:00.000Z") }],
]);
const PLACEHOLDER = "2026-01-01T00:00:00.000Z";

function profile(overrides: Partial<CompetitorProfile>): CompetitorProfile {
  return {
    company: "Rival",
    product: null,
    website: null,
    targetAudience: null,
    positioning: null,
    capabilities: [],
    pricing: [],
    integrations: [],
    strengths: [],
    weaknesses: [],
    sourceIds: ["source-1", "source-bogus"],
    lastVerifiedAt: null,
    ...overrides,
  };
}

describe("validateCompetitorProfile (3.5.10)", () => {
  it("keeps VERIFIED with a quote matching the claim and stamps retrievedAt from the source", () => {
    const out = validateCompetitorProfile(
      profile({
        capabilities: [
          {
            name: "Free plan",
            status: "VERIFIED",
            evidence: [
              {
                claimId: "claim-1",
                quote: "offers a free plan for teams",
                sourceId: "source-1",
                retrievedAt: PLACEHOLDER,
              },
            ],
          },
        ],
      }),
      competitorClaims,
      competitorSources,
    );
    expect(out.capabilities[0]?.status).toBe("VERIFIED");
    expect(out.capabilities[0]?.evidence[0]?.retrievedAt).toBe("2026-02-02T00:00:00.000Z");
    expect(out.lastVerifiedAt).toBe("2026-02-02T00:00:00.000Z");
    expect(out.sourceIds).toEqual(["source-1"]);
  });

  it("downgrades VERIFIED with no evidence to UNVERIFIED (kept, not absent)", () => {
    const out = validateCompetitorProfile(
      profile({
        capabilities: [{ name: "Single sign-on", status: "VERIFIED", evidence: [] }],
      }),
      competitorClaims,
      competitorSources,
    );
    expect(out.capabilities).toHaveLength(1);
    expect(out.capabilities[0]?.status).toBe("UNVERIFIED");
    expect(out.capabilities[0]?.evidence).toEqual([]);
  });

  it("drops fabricated quotes and downgrades to UNVERIFIED", () => {
    const out = validateCompetitorProfile(
      profile({
        capabilities: [
          {
            name: "Teleportation",
            status: "VERIFIED",
            evidence: [
              {
                claimId: "claim-1",
                quote: "The rival ships working teleportation today.",
                sourceId: "source-1",
                retrievedAt: PLACEHOLDER,
              },
            ],
          },
        ],
      }),
      competitorClaims,
      competitorSources,
    );
    expect(out.capabilities[0]?.status).toBe("UNVERIFIED");
    expect(out.capabilities[0]?.evidence).toEqual([]);
    expect(out.lastVerifiedAt).toBeNull();
  });

  it("drops evidence citing the wrong source for the claim", () => {
    const out = validateCompetitorProfile(
      profile({
        capabilities: [
          {
            name: "Free plan",
            status: "VERIFIED",
            evidence: [
              {
                claimId: "claim-1",
                quote: "offers a free plan for teams",
                sourceId: "source-other",
                retrievedAt: PLACEHOLDER,
              },
            ],
          },
        ],
      }),
      competitorClaims,
      competitorSources,
    );
    expect(out.capabilities[0]?.status).toBe("UNVERIFIED");
  });

  it("clears evidence on NOT_MENTIONED capabilities", () => {
    const out = validateCompetitorProfile(
      profile({
        capabilities: [
          {
            name: "Mobile apps",
            status: "NOT_MENTIONED",
            evidence: [
              {
                claimId: "claim-1",
                quote: "offers a free plan for teams",
                sourceId: "source-1",
                retrievedAt: PLACEHOLDER,
              },
            ],
          },
        ],
      }),
      competitorClaims,
      competitorSources,
    );
    expect(out.capabilities[0]?.status).toBe("NOT_MENTIONED");
    expect(out.capabilities[0]?.evidence).toEqual([]);
  });

  it("keeps pricing with a real claim, stamps retrievedAt, drops fabricated pricing", () => {
    const out = validateCompetitorProfile(
      profile({
        pricing: [
          {
            label: "Entry plan",
            amount: 24,
            currency: "USD",
            claimId: "claim-1",
            sourceId: null,
            retrievedAt: PLACEHOLDER,
          },
          {
            label: "Ghost tier",
            amount: 999,
            currency: "USD",
            claimId: "claim-fabricated",
            sourceId: null,
            retrievedAt: PLACEHOLDER,
          },
          {
            label: "Uncited tier",
            amount: 1,
            currency: "USD",
            claimId: null,
            sourceId: null,
            retrievedAt: null,
          },
        ],
      }),
      competitorClaims,
      competitorSources,
    );
    expect(out.pricing).toHaveLength(1);
    expect(out.pricing[0]?.label).toBe("Entry plan");
    expect(out.pricing[0]?.sourceId).toBe("source-1");
    expect(out.pricing[0]?.retrievedAt).toBe("2026-02-02T00:00:00.000Z");
  });
});

describe("diffCompetitorReports (3.5.10)", () => {
  const report = (profiles: CompetitorProfile[]): CompetitorReport => ({
    profiles,
    generatedAt: "2026-02-02T00:00:00.000Z",
  });

  it("reports added/removed profiles, capability status changes, and pricing changes", () => {
    const from = report([
      profile({
        company: "Rival",
        capabilities: [
          { name: "Free plan", status: "VERIFIED", evidence: [] },
          { name: "SSO", status: "UNVERIFIED", evidence: [] },
        ],
        pricing: [
          {
            label: "Entry",
            amount: 24,
            currency: "USD",
            claimId: "claim-1",
            sourceId: "source-1",
            retrievedAt: null,
          },
        ],
      }),
      profile({ company: "OldCo" }),
    ]);
    const to = report([
      profile({
        company: "Rival",
        capabilities: [
          { name: "Free plan", status: "VERIFIED", evidence: [] },
          { name: "SSO", status: "VERIFIED", evidence: [] },
          { name: "Mobile apps", status: "NOT_MENTIONED", evidence: [] },
        ],
        pricing: [
          {
            label: "Entry",
            amount: 29,
            currency: "USD",
            claimId: "claim-1",
            sourceId: "source-1",
            retrievedAt: null,
          },
        ],
      }),
      profile({ company: "NewCo" }),
    ]);
    const diff = diffCompetitorReports("from-id", "to-id", from, to);
    expect(diff.profilesAdded).toEqual(["NewCo"]);
    expect(diff.profilesRemoved).toEqual(["OldCo"]);
    expect(diff.capabilityChanges).toEqual([
      { company: "Rival", capability: "SSO", from: "UNVERIFIED", to: "VERIFIED" },
      { company: "Rival", capability: "Mobile apps", from: null, to: "NOT_MENTIONED" },
    ]);
    expect(diff.pricingChanges).toEqual([
      {
        company: "Rival",
        label: "Entry",
        fromAmount: 24,
        toAmount: 29,
        fromCurrency: "USD",
        toCurrency: "USD",
      },
    ]);
  });

  it("returns empty diffs for identical snapshots", () => {
    const same = report([profile({ company: "Rival" })]);
    const diff = diffCompetitorReports("a", "b", same, same);
    expect(diff.profilesAdded).toEqual([]);
    expect(diff.profilesRemoved).toEqual([]);
    expect(diff.capabilityChanges).toEqual([]);
    expect(diff.pricingChanges).toEqual([]);
  });
});
