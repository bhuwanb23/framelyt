import { describe, expect, it } from "vitest";
import type { MarketReport, MarketSizingFigure } from "@onesource/shared";
import { validateMarketFigure, validateMarketReport } from "./research-engines.service.js";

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
