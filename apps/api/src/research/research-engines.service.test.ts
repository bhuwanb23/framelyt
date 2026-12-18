import { describe, expect, it } from "vitest";
import type {
  CompetitorProfile,
  CompetitorReport,
  CriticChallenge,
  CustomerReport,
  MarketReport,
  MarketSizingFigure,
  Opportunity,
  OpportunityReport,
  OpportunityScoreInput,
  TechnicalReport,
  VerificationCheck,
} from "@onesource/shared";
import {
  computeOpportunityScore,
  detectCriticChallenges,
  diffCompetitorReports,
  validateCompetitorProfile,
  validateCustomerReport,
  validateMarketFigure,
  validateMarketReport,
  validateCriticChallenges,
  validateOpportunityReport,
  validateTechnicalReport,
  verifySessionEvidence,
  type CriticDetectorInput,
  type VerifiableClaim,
  type VerifiableFinding,
  type VerifiableSource,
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

// ---------------------------------------------------------------------------
// 3.5.11: customer grounding — verbatim quotes, recomputed counts, no
// fabricated participants, small samples flagged instead of generalized.
// ---------------------------------------------------------------------------

const customerClaims = new Map([
  [
    "claim-1",
    {
      id: "claim-1",
      text: "A rival offers a free plan for teams of up to five people.",
      quote: "A rival offers a free plan for teams of up to five people.",
      sourceId: "source-1",
    },
  ],
  [
    "claim-2",
    {
      id: "claim-2",
      text: "Paid pricing starts at twenty four dollars per user each month.",
      quote: "Paid pricing starts at twenty four dollars per user each month.",
      sourceId: "source-1",
    },
  ],
]);
const customerSources = new Set(["source-1"]);
const customerAuthors = new Set(["Jane Doe"]);

function customerReport(overrides: Partial<CustomerReport>): CustomerReport {
  return {
    sampleSize: { sources: 999, claims: 999, participantsReported: 999 },
    themes: [],
    painPoints: [],
    jobsToBeDone: [],
    segments: [],
    contradictions: [],
    gaps: [],
    generalizationWarning: null,
    generatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("validateCustomerReport (3.5.11)", () => {
  it("recomputes counts and sample size, keeps verbatim quotes, strips fabricated participants", () => {
    const out = validateCustomerReport(
      customerReport({
        themes: [
          {
            name: "Free tier value",
            statement: "Customers value the free plan.",
            sentiment: "POSITIVE",
            claimIds: ["claim-1", "claim-1", "claim-bogus"],
            supportingObservations: 999,
            quotes: [
              {
                claimId: "claim-1",
                quote: "offers a free plan for teams",
                sourceId: "source-1",
                participantName: "Fabricated Person",
              },
              {
                claimId: "claim-2",
                quote: "Paid pricing starts at twenty four dollars",
                sourceId: "source-1",
                participantName: "Jane Doe",
              },
            ],
          },
        ],
        gaps: [
          {
            area: "Enterprise segment",
            reason: "No evidence yet.",
            claimIds: [],
            observations: 7,
          },
        ],
      }),
      customerClaims,
      customerSources,
      customerAuthors,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.sampleSize).toEqual({ sources: 1, claims: 2, participantsReported: 1 });
    expect(out.themes[0]?.supportingObservations).toBe(2);
    expect(out.themes[0]?.claimIds).toEqual(["claim-1"]);
    expect(out.themes[0]?.quotes[0]?.participantName).toBeNull();
    expect(out.themes[0]?.quotes[1]?.participantName).toBe("Jane Doe");
    expect(out.gaps[0]?.observations).toBe(0);
    expect(out.generalizationWarning).toContain("Small sample");
    expect(out.generatedAt).toBe("2026-02-02T00:00:00.000Z");
  });

  it("drops themes whose quotes are fabricated and whose claimIds are invalid", () => {
    const out = validateCustomerReport(
      customerReport({
        themes: [
          {
            name: "Teleportation",
            statement: "Customers demand teleportation.",
            sentiment: "POSITIVE",
            claimIds: ["claim-bogus"],
            supportingObservations: 5,
            quotes: [
              {
                claimId: "claim-1",
                quote: "we ship working teleportation today",
                sourceId: "source-1",
                participantName: null,
              },
            ],
          },
        ],
        painPoints: [{ statement: "Bogus pain.", claimIds: ["claim-bogus"] }],
      }),
      customerClaims,
      customerSources,
      customerAuthors,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.themes).toEqual([]);
    expect(out.painPoints).toEqual([]);
  });

  it("does not warn on larger samples and preserves a gateway warning", () => {
    const manyClaims = new Map(customerClaims);
    for (let i = 3; i <= 6; i++) {
      manyClaims.set(`claim-${i}`, {
        id: `claim-${i}`,
        text: `Additional customer observation number ${i} about onboarding.`,
        quote: `Additional customer observation number ${i} about onboarding.`,
        sourceId: "source-1",
      });
    }
    const out = validateCustomerReport(
      customerReport({ generalizationWarning: "Gateway caution." }),
      manyClaims,
      customerSources,
      customerAuthors,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.sampleSize.claims).toBe(6);
    expect(out.generalizationWarning).toBe("Gateway caution.");
  });
});

/**
 * 3.5.12: the opportunity gate + server-computed evidence strength and scores.
 * AI-proposed numbers never survive; ungated opportunities are dropped.
 */

function scoreInput(key: string, value: number): OpportunityScoreInput {
  return { key, value, origin: "AI_PROPOSED" };
}

function opportunity(overrides: Partial<Opportunity>): Opportunity {
  return {
    title: "Fix pricing transparency",
    problem: "Buyers cannot tell what the product costs.",
    targetSegment: "Self-serve teams",
    claimIds: ["claim-1"],
    alternatives: ["Hide pricing behind sales calls"],
    solutionDirection: "Publish usage-based pricing.",
    differentiationHypothesis: "Transparent pricing wins comparisons.",
    assumptions: [{ statement: "Buyers prefer published prices.", claimId: "claim-1" }],
    risks: ["Competitors undercut the published price."],
    validationExperiments: [
      {
        name: "Pricing page A/B test",
        hypothesis: "Published pricing lifts signup conversion.",
        metric: "Signup conversion rate",
        claimIds: ["claim-1"],
      },
    ],
    feasibility: { notes: ["Requires billing page work."], claimIds: ["claim-1"] },
    evidenceStrength: { score: 99, supportingClaims: 9, contradictingClaims: 9 },
    scoreInputs: {
      framework: "RICE",
      inputs: [
        scoreInput("reach", 1000),
        scoreInput("impact", 2),
        scoreInput("confidence", 50),
        scoreInput("effort", 1),
      ],
    },
    score: 9999,
    ...overrides,
  };
}

function opportunityReport(opportunities: Opportunity[]): OpportunityReport {
  return {
    opportunities,
    droppedCount: 42,
    generatedAt: "2026-02-02T00:00:00.000Z",
  };
}

const oppClaimStatuses = new Map<string, string>([
  ["claim-1", "SUPPORTED"],
  ["claim-2", "CONTRADICTED"],
  ["claim-3", "UNVERIFIED"],
]);

describe("computeOpportunityScore (3.5.12)", () => {
  it("computes RICE as Reach x Impact x (Confidence/100) / Effort", () => {
    expect(
      computeOpportunityScore("RICE", [
        scoreInput("reach", 1000),
        scoreInput("impact", 2),
        scoreInput("confidence", 50),
        scoreInput("effort", 1),
      ]),
    ).toBe(1000);
  });

  it("computes ICE as Impact x Confidence x Ease", () => {
    expect(
      computeOpportunityScore("ICE", [
        scoreInput("impact", 3),
        scoreInput("confidence", 80),
        scoreInput("ease", 2),
      ]),
    ).toBe(480);
  });

  it("sums CUSTOM inputs and returns null for empty/missing-key inputs", () => {
    expect(
      computeOpportunityScore("CUSTOM", [scoreInput("impact", 2), scoreInput("reach", 3)]),
    ).toBe(5);
    expect(computeOpportunityScore("CUSTOM", [])).toBeNull();
    expect(
      computeOpportunityScore("RICE", [scoreInput("reach", 10), scoreInput("impact", 1)]),
    ).toBeNull();
  });

  it("returns null when effort is zero or a value is non-finite", () => {
    expect(
      computeOpportunityScore("RICE", [
        scoreInput("reach", 10),
        scoreInput("impact", 1),
        scoreInput("confidence", 100),
        scoreInput("effort", 0),
      ]),
    ).toBeNull();
    expect(
      computeOpportunityScore("ICE", [
        scoreInput("impact", Number.POSITIVE_INFINITY),
        scoreInput("confidence", 1),
        scoreInput("ease", 1),
      ]),
    ).toBeNull();
  });
});

describe("validateOpportunityReport (3.5.12)", () => {
  it("recomputes score and evidence strength server-side, ignoring gateway values", () => {
    const out = validateOpportunityReport(
      opportunityReport([opportunity({})]),
      oppClaimStatuses,
      {},
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.droppedCount).toBe(0);
    expect(out.opportunities).toHaveLength(1);
    expect(out.opportunities[0]?.score).toBe(1000);
    expect(out.opportunities[0]?.evidenceStrength).toEqual({
      score: 100,
      supportingClaims: 1,
      contradictingClaims: 0,
    });
  });

  it("drops opportunities failing any gate leg and counts them", () => {
    const out = validateOpportunityReport(
      opportunityReport([
        opportunity({ title: "Fabricated evidence", claimIds: ["claim-bogus"] }),
        opportunity({ title: "No assumptions", assumptions: [] }),
        opportunity({ title: "No risks", risks: [] }),
        opportunity({
          title: "Experiment without valid claims",
          validationExperiments: [
            { name: "Weak test", hypothesis: "H", metric: "M", claimIds: ["claim-bogus"] },
          ],
        }),
        opportunity({}),
      ]),
      oppClaimStatuses,
      {},
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.droppedCount).toBe(4);
    expect(out.opportunities.map((o) => o.title)).toEqual(["Fix pricing transparency"]);
  });

  it("nulls invalid assumption claimIds and filters experiment claimIds", () => {
    const out = validateOpportunityReport(
      opportunityReport([
        opportunity({
          assumptions: [{ statement: "Linked to nothing real.", claimId: "claim-bogus" }],
          validationExperiments: [
            {
              name: "Mixed test",
              hypothesis: "H",
              metric: "M",
              claimIds: ["claim-bogus", "claim-1"],
            },
          ],
        }),
      ]),
      oppClaimStatuses,
      {},
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.opportunities).toHaveLength(1);
    expect(out.opportunities[0]?.assumptions[0]?.claimId).toBeNull();
    expect(out.opportunities[0]?.validationExperiments[0]?.claimIds).toEqual(["claim-1"]);
  });

  it("weights evidence strength from claim statuses (mix and unverified)", () => {
    const mixed = validateOpportunityReport(
      opportunityReport([opportunity({ claimIds: ["claim-1", "claim-2"] })]),
      oppClaimStatuses,
      {},
      "2026-02-02T00:00:00.000Z",
    );
    expect(mixed.opportunities[0]?.evidenceStrength).toEqual({
      score: 25,
      supportingClaims: 1,
      contradictingClaims: 1,
    });

    const unverified = validateOpportunityReport(
      opportunityReport([opportunity({ claimIds: ["claim-3"] })]),
      oppClaimStatuses,
      {},
      "2026-02-02T00:00:00.000Z",
    );
    expect(unverified.opportunities[0]?.evidenceStrength.score).toBe(25);
  });

  it("lets human-entered inputs override gateway inputs per key with HUMAN_ENTERED origin", () => {
    const human = new Map([
      [
        "Fix pricing transparency",
        [
          { key: "reach", value: 10 },
          { key: "impact", value: 1 },
          { key: "confidence", value: 100 },
          { key: "effort", value: 2 },
        ],
      ],
    ]);
    const out = validateOpportunityReport(
      opportunityReport([opportunity({})]),
      oppClaimStatuses,
      { humanScores: human },
      "2026-02-02T00:00:00.000Z",
    );
    const kept = out.opportunities[0];
    expect(kept?.score).toBe(5);
    expect(kept?.scoreInputs.inputs.every((i) => i.origin === "HUMAN_ENTERED")).toBe(true);
  });

  it("keeps unmatched gateway inputs when the human supplies only some keys", () => {
    const human = new Map([["Fix pricing transparency", [{ key: "effort", value: 4 }]]]);
    const out = validateOpportunityReport(
      opportunityReport([opportunity({})]),
      oppClaimStatuses,
      { humanScores: human },
      "2026-02-02T00:00:00.000Z",
    );
    const kept = out.opportunities[0];
    expect(kept?.score).toBe(250);
    const origins = Object.fromEntries(
      kept?.scoreInputs.inputs.map((i) => [i.key, i.origin]) ?? [],
    );
    expect(origins).toEqual({
      reach: "AI_PROPOSED",
      impact: "AI_PROPOSED",
      confidence: "AI_PROPOSED",
      effort: "HUMAN_ENTERED",
    });
  });

  it("applies a framework override over the gateway framework", () => {
    const out = validateOpportunityReport(
      opportunityReport([
        opportunity({
          scoreInputs: {
            framework: "RICE",
            inputs: [scoreInput("impact", 3), scoreInput("confidence", 80), scoreInput("ease", 2)],
          },
        }),
      ]),
      oppClaimStatuses,
      { framework: "ICE" },
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.opportunities[0]?.scoreInputs.framework).toBe("ICE");
    expect(out.opportunities[0]?.score).toBe(480);
  });

  it("ranks by computed score desc, unscored last, strength as tiebreak", () => {
    const out = validateOpportunityReport(
      opportunityReport([
        opportunity({ title: "Unscored", scoreInputs: { framework: "RICE", inputs: [] } }),
        opportunity({
          title: "Low score",
          scoreInputs: {
            framework: "CUSTOM",
            inputs: [scoreInput("impact", 1)],
          },
        }),
        opportunity({
          title: "Tied but weaker evidence",
          claimIds: ["claim-3"],
        }),
        opportunity({}),
      ]),
      oppClaimStatuses,
      {},
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.opportunities.map((o) => o.title)).toEqual([
      "Fix pricing transparency",
      "Tied but weaker evidence",
      "Low score",
      "Unscored",
    ]);
    expect(out.opportunities[3]?.score).toBeNull();
  });
});

/**
 * 3.5.13: technical validation — claim filtering everywhere, benchmark
 * forcing for unevidenced uncertainties, workload demotion, and the
 * recommendation gate (real option + valid claim support).
 */

const techClaimIds = new Set(["claim-1", "claim-2"]);

function technicalReport(overrides: Partial<TechnicalReport>): TechnicalReport {
  return {
    workloadAssumptions: [
      { statement: "500 concurrent sessions.", origin: "CLAIM", claimId: "claim-1" },
      { statement: "Traffic grows tenfold.", origin: "CLAIM", claimId: "claim-bogus" },
      { statement: "Team has two DBAs.", origin: "ASSUMPTION", claimId: null },
    ],
    options: [
      {
        name: "PostgreSQL",
        summary: "Relational database.",
        criteria: [
          {
            criterion: "Relational fit",
            assessment: "Strong fit.",
            operationalComplexity: "Low",
            licensingNotes: "Permissive license.",
            securityNotes: "Role-based access.",
            claimIds: ["claim-1", "claim-bogus"],
          },
        ],
        costEstimates: [
          { label: "Managed PG", amount: 250, currency: "USD", basis: "List pricing." },
        ],
      },
      {
        name: "Graph database",
        summary: "Connected-data store.",
        criteria: [
          {
            criterion: "Traversal",
            assessment: "Strong traversal.",
            operationalComplexity: "Medium",
            licensingNotes: "Commercial license.",
            securityNotes: "Fine-grained access control.",
            claimIds: ["claim-2"],
          },
        ],
        costEstimates: [],
      },
    ],
    uncertainties: [
      { statement: "Peak write throughput unproven.", requiresBenchmark: false, claimIds: [] },
      {
        statement: "Migration effort uncertain.",
        requiresBenchmark: false,
        claimIds: ["claim-1", "claim-bogus"],
      },
    ],
    benchmarks: [
      {
        name: "Load test",
        setup: "Replay production patterns.",
        measures: "p95 latency",
        claimIds: ["claim-bogus", "claim-2"],
      },
    ],
    recommendation: {
      optionName: "PostgreSQL",
      rationale: "Matches the relational workload.",
      claimIds: ["claim-1"],
    },
    generatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("validateTechnicalReport (3.5.13)", () => {
  it("filters invalid claimIds in criteria, uncertainties, and benchmarks", () => {
    const out = validateTechnicalReport(
      technicalReport({}),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.options[0]?.criteria[0]?.claimIds).toEqual(["claim-1"]);
    expect(out.uncertainties[1]?.claimIds).toEqual(["claim-1"]);
    expect(out.benchmarks[0]?.claimIds).toEqual(["claim-2"]);
    expect(out.generatedAt).toBe("2026-02-02T00:00:00.000Z");
  });

  it("forces requiresBenchmark for uncertainties with no valid supporting claim", () => {
    const out = validateTechnicalReport(
      technicalReport({
        uncertainties: [
          {
            statement: "Fabricated backing.",
            requiresBenchmark: false,
            claimIds: ["claim-bogus"],
          },
          {
            statement: "Grounded uncertainty.",
            requiresBenchmark: false,
            claimIds: ["claim-2"],
          },
        ],
      }),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.uncertainties[0]).toEqual({
      statement: "Fabricated backing.",
      requiresBenchmark: true,
      claimIds: [],
    });
    expect(out.uncertainties[1]?.requiresBenchmark).toBe(false);
  });

  it("demotes CLAIM workload assumptions without a valid claim to ASSUMPTION", () => {
    const out = validateTechnicalReport(
      technicalReport({}),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.workloadAssumptions).toEqual([
      { statement: "500 concurrent sessions.", origin: "CLAIM", claimId: "claim-1" },
      { statement: "Traffic grows tenfold.", origin: "ASSUMPTION", claimId: null },
      { statement: "Team has two DBAs.", origin: "ASSUMPTION", claimId: null },
    ]);
  });

  it("keeps a recommendation naming a real option with valid claim support", () => {
    const out = validateTechnicalReport(
      technicalReport({}),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.recommendation).toEqual({
      optionName: "PostgreSQL",
      rationale: "Matches the relational workload.",
      claimIds: ["claim-1"],
    });
  });

  it("nulls a recommendation naming an option that is not in the matrix", () => {
    const out = validateTechnicalReport(
      technicalReport({
        recommendation: {
          optionName: "Oracle",
          rationale: "Enterprise-grade.",
          claimIds: ["claim-1"],
        },
      }),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(out.recommendation).toBeNull();
  });

  it("nulls a recommendation whose rationale cites no valid claim, and keeps null null", () => {
    const unsupported = validateTechnicalReport(
      technicalReport({
        recommendation: {
          optionName: "PostgreSQL",
          rationale: "Just a feeling.",
          claimIds: ["claim-bogus"],
        },
      }),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(unsupported.recommendation).toBeNull();
    const none = validateTechnicalReport(
      technicalReport({ recommendation: null }),
      techClaimIds,
      "2026-02-02T00:00:00.000Z",
    );
    expect(none.recommendation).toBeNull();
  });
});

/**
 * 3.5.14: seeded-fabrication suite for the deterministic checker. Fabricated
 * citations, wrong quotations, and unsupported numbers must be detected by
 * construction — no model is involved.
 */

const verifyNow = new Date("2026-06-01T00:00:00.000Z");

const pricingSource: VerifiableSource = {
  id: "source-1",
  snapshot:
    "Paid pricing starts at 24 dollars per user each month. A rival offers a free plan for teams of up to 5 people.",
  excerpt: null,
  publishedAt: new Date("2026-01-15T00:00:00.000Z"),
  retrievedAt: new Date("2026-01-16T00:00:00.000Z"),
};

const staleSource: VerifiableSource = {
  ...pricingSource,
  id: "source-stale",
  publishedAt: new Date("2020-01-01T00:00:00.000Z"),
  retrievedAt: null,
};

function verifiableClaim(overrides: Partial<VerifiableClaim>): VerifiableClaim {
  return {
    id: "claim-1",
    text: "Paid pricing starts at 24 dollars per user each month.",
    quote: "Paid pricing starts at 24 dollars per user each month.",
    sourceId: "source-1",
    status: "UNVERIFIED",
    ...overrides,
  };
}

function checkOf(
  result: { checks: VerificationCheck[] },
  kind: string,
): VerificationCheck | undefined {
  return result.checks.find((check) => check.kind === kind);
}

describe("verifySessionEvidence (3.5.14)", () => {
  it("verifies a clean claim and a finding that links only clean claims", () => {
    const finding: VerifiableFinding = { id: "finding-1", claimIds: ["claim-1"] };
    const out = verifySessionEvidence([verifiableClaim({})], [pricingSource], [finding], verifyNow);
    expect(out.scope).toEqual({ claimsChecked: 1, findingsChecked: 1 });
    const claim = out.results.find((r) => r.subjectType === "CLAIM");
    const found = out.results.find((r) => r.subjectType === "FINDING");
    expect(claim?.status).toBe("VERIFIED");
    expect(claim?.checks.every((c) => c.outcome === "PASS")).toBe(true);
    expect(found?.status).toBe("VERIFIED");
    expect(out.counts.VERIFIED).toBe(2);
  });

  it("detects a fabricated citation (source not in session)", () => {
    const out = verifySessionEvidence(
      [
        verifiableClaim({
          text: "Buyers love the free plan.",
          quote: "Buyers love the free plan.",
          sourceId: "source-ghost",
        }),
      ],
      [pricingSource],
      [],
      verifyNow,
    );
    const claim = out.results[0];
    expect(checkOf(claim!, "CITATION_EXISTS")?.outcome).toBe("FAIL");
    expect(checkOf(claim!, "QUOTE_MATCH")?.outcome).toBe("FAIL");
    expect(claim?.status).toBe("UNSUPPORTED");
  });

  it("detects a wrong quotation that never appears in the source", () => {
    const out = verifySessionEvidence(
      [
        verifiableClaim({
          text: "Rival pricing is described in glowing terms.",
          quote: "Prose that never appears anywhere in the captured source text.",
        }),
      ],
      [pricingSource],
      [],
      verifyNow,
    );
    const claim = out.results[0];
    expect(checkOf(claim!, "QUOTE_MATCH")?.outcome).toBe("FAIL");
    expect(claim?.status).toBe("UNSUPPORTED");
  });

  it("detects an unsupported number absent from the cited source", () => {
    const out = verifySessionEvidence(
      [
        verifiableClaim({
          text: "Pricing starts at 99 dollars per user each month.",
          quote: "Paid pricing starts at 24 dollars per user each month.",
        }),
      ],
      [pricingSource],
      [],
      verifyNow,
    );
    const claim = out.results[0];
    const numeric = checkOf(claim!, "NUMERIC_MATCH");
    expect(numeric?.outcome).toBe("FAIL");
    expect(numeric?.detail).toContain("99");
    expect(claim?.status).toBe("UNSUPPORTED");
  });

  it("warns on stale sources and downgrades the claim to partially supported", () => {
    const finding: VerifiableFinding = { id: "finding-1", claimIds: ["claim-1"] };
    const out = verifySessionEvidence(
      [verifiableClaim({ sourceId: "source-stale" })],
      [staleSource],
      [finding],
      verifyNow,
    );
    const claim = out.results.find((r) => r.subjectType === "CLAIM");
    expect(checkOf(claim!, "FRESHNESS")?.outcome).toBe("WARN");
    expect(claim?.status).toBe("PARTIALLY_SUPPORTED");
    expect(out.results.find((r) => r.subjectType === "FINDING")?.status).toBe(
      "PARTIALLY_SUPPORTED",
    );
  });

  it("marks contradicted claims and their findings as conflicting", () => {
    const finding: VerifiableFinding = { id: "finding-1", claimIds: ["claim-1"] };
    const out = verifySessionEvidence(
      [verifiableClaim({ status: "CONTRADICTED" })],
      [pricingSource],
      [finding],
      verifyNow,
    );
    const claim = out.results.find((r) => r.subjectType === "CLAIM");
    expect(checkOf(claim!, "CONTRADICTION")?.outcome).toBe("FAIL");
    expect(claim?.status).toBe("CONFLICTING");
    expect(out.results.find((r) => r.subjectType === "FINDING")?.status).toBe("CONFLICTING");
    expect(out.counts.CONFLICTING).toBe(2);
  });

  it("requires review for findings that link no claims", () => {
    const out = verifySessionEvidence(
      [],
      [pricingSource],
      [{ id: "finding-orphan", claimIds: [] }],
      verifyNow,
    );
    expect(out.scope).toEqual({ claimsChecked: 0, findingsChecked: 1 });
    expect(out.results[0]?.status).toBe("REQUIRES_REVIEW");
    expect(out.counts.REQUIRES_REVIEW).toBe(1);
  });

  it("aggregates mixed linked claims: any unsupported finding claim sinks the finding", () => {
    const claims = [
      verifiableClaim({ id: "claim-1" }),
      verifiableClaim({
        id: "claim-2",
        text: "Pricing starts at 99 dollars per user each month.",
        quote: "Paid pricing starts at 24 dollars per user each month.",
      }),
    ];
    const finding: VerifiableFinding = { id: "finding-1", claimIds: ["claim-1", "claim-2"] };
    const out = verifySessionEvidence(claims, [pricingSource], [finding], verifyNow);
    expect(out.results.find((r) => r.subjectType === "FINDING")?.status).toBe("UNSUPPORTED");
    expect(out.counts).toEqual({
      VERIFIED: 1,
      PARTIALLY_SUPPORTED: 0,
      CONFLICTING: 0,
      UNSUPPORTED: 2,
      REQUIRES_REVIEW: 0,
    });
  });
});

/**
 * 3.5.15: deterministic critic detectors. Seeded weak evidence (thin sample,
 * overclaimed finding, missing competitor snapshot) must produce the
 * specific challenge kinds; healthy evidence produces none.
 */

function criticInput(overrides: Partial<CriticDetectorInput>): CriticDetectorInput {
  return {
    capability: "MARKET",
    claims: [
      { id: "claim-1", status: "UNVERIFIED" },
      { id: "claim-2", status: "UNVERIFIED" },
    ],
    findings: [
      {
        id: "finding-1",
        statement: "The whole market prefers annual billing",
        claimIds: ["claim-1", "claim-2"],
      },
    ],
    hasCompetitorAnalysis: false,
    marketAnalysisId: "market-1",
    marketFigures: [],
    topOpportunity: null,
    ...overrides,
  };
}

describe("detectCriticChallenges (3.5.15)", () => {
  it("names the seeded overclaim: selection bias, overgeneralization, unsupported assumption, missing competitor", () => {
    const out = detectCriticChallenges(criticInput({}));
    const kinds = out.map((challenge) => challenge.kind);
    expect(kinds).toContain("SELECTION_BIAS");
    expect(kinds).toContain("OVERGENERALIZATION");
    expect(kinds).toContain("UNSUPPORTED_ASSUMPTION");
    expect(kinds).toContain("MISSING_COMPETITOR");
    const unsupported = out.find((challenge) => challenge.kind === "UNSUPPORTED_ASSUMPTION");
    expect(unsupported?.targetType).toBe("FINDING");
    expect(unsupported?.targetId).toBe("finding-1");
    expect(unsupported?.severity).toBe("HIGH");
    expect(unsupported?.evidenceClaimIds.sort()).toEqual(["claim-1", "claim-2"]);
    const over = out.find((challenge) => challenge.kind === "OVERGENERALIZATION");
    expect(over?.targetId).toBe("finding-1");
  });

  it("flags contradicted claims as contradictory evidence", () => {
    const out = detectCriticChallenges(
      criticInput({
        claims: [{ id: "claim-1", status: "CONTRADICTED" }],
        findings: [],
      }),
    );
    const challenge = out.find((c) => c.kind === "CONTRADICTORY_EVIDENCE");
    expect(challenge?.targetType).toBe("CLAIM");
    expect(challenge?.targetId).toBe("claim-1");
    expect(challenge?.severity).toBe("HIGH");
  });

  it("produces no challenges for healthy evidence", () => {
    const claims = Array.from({ length: 6 }, (_, i) => ({
      id: `claim-${i + 1}`,
      status: "SUPPORTED",
    }));
    const out = detectCriticChallenges(
      criticInput({
        claims,
        findings: [
          {
            id: "finding-1",
            statement: "Observed segment prefers annual billing",
            claimIds: ["claim-1", "claim-2"],
          },
        ],
        hasCompetitorAnalysis: true,
        marketFigures: [{ label: "TAM", tier: "TAM", type: "PUBLISHED", claimId: "claim-1" }],
        topOpportunity: { title: "Annual billing", evidenceStrengthScore: 80 },
      }),
    );
    expect(out).toEqual([]);
  });

  it("flags assumption figures as weak market gaps, TAM at high severity", () => {
    const out = detectCriticChallenges(
      criticInput({
        findings: [],
        marketFigures: [
          { label: "TAM", tier: "TAM", type: "ASSUMPTION", claimId: null },
          { label: "SAM", tier: "SAM", type: "PUBLISHED", claimId: null },
          { label: "SOM", tier: "SOM", type: "PUBLISHED", claimId: "claim-1" },
        ],
      }),
    );
    const gaps = out.filter((c) => c.kind === "WEAK_MARKET_GAP");
    expect(gaps).toHaveLength(2);
    expect(gaps.find((g) => g.statement.includes("TAM"))?.severity).toBe("HIGH");
    expect(gaps.find((g) => g.statement.includes("SAM"))?.severity).toBe("MEDIUM");
    expect(gaps.every((g) => g.targetId === "market-1")).toBe(true);
  });

  it("challenges a top-ranked opportunity whose evidence strength is weak", () => {
    const weak = detectCriticChallenges(
      criticInput({ topOpportunity: { title: "Teleport teams", evidenceStrengthScore: 25 } }),
    );
    const challenge = weak.find((c) => c.kind === "RANKING_CHALLENGE");
    expect(challenge?.targetType).toBe("OPPORTUNITY");
    expect(challenge?.targetId).toBe("Teleport teams");

    const strong = detectCriticChallenges(
      criticInput({ topOpportunity: { title: "Teleport teams", evidenceStrengthScore: 40 } }),
    );
    expect(strong.some((c) => c.kind === "RANKING_CHALLENGE")).toBe(false);
  });

  it("uses verification outcomes when present: unsupported verification sinks supported-looking claims", () => {
    const out = detectCriticChallenges(
      criticInput({
        claims: [
          { id: "claim-1", status: "SUPPORTED" },
          { id: "claim-2", status: "SUPPORTED" },
        ],
        verificationByClaimId: new Map([
          ["claim-1", "UNSUPPORTED"],
          ["claim-2", "UNSUPPORTED"],
        ]),
      }),
    );
    expect(out.some((c) => c.kind === "UNSUPPORTED_ASSUMPTION")).toBe(true);
  });

  it("challenges findings the verification snapshot marked unsupported even without weak statuses", () => {
    const out = detectCriticChallenges(
      criticInput({
        claims: [
          { id: "claim-1", status: "SUPPORTED" },
          { id: "claim-2", status: "SUPPORTED" },
        ],
        verificationByFindingId: new Map([["finding-1", "UNSUPPORTED"]]),
      }),
    );
    const challenge = out.find((c) => c.kind === "UNSUPPORTED_ASSUMPTION");
    expect(challenge?.targetId).toBe("finding-1");
    expect(challenge?.evidenceClaimIds.sort()).toEqual(["claim-1", "claim-2"]);
  });

  it("does not overgeneralize-flag market-wide findings on adequate samples", () => {
    const claims = Array.from({ length: 6 }, (_, i) => ({
      id: `claim-${i + 1}`,
      status: "SUPPORTED",
    }));
    const out = detectCriticChallenges(criticInput({ claims }));
    expect(out.some((c) => c.kind === "OVERGENERALIZATION")).toBe(false);
    expect(out.some((c) => c.kind === "SELECTION_BIAS")).toBe(false);
  });
});

describe("validateCriticChallenges (3.5.15)", () => {
  const validClaims = new Set(["claim-1", "claim-2"]);
  const targets = new Set(["finding-1", "claim-1"]);

  function challenge(overrides: Partial<CriticChallenge>): CriticChallenge {
    return {
      kind: "ALTERNATIVE_EXPLANATION",
      targetType: "SESSION",
      targetId: null,
      statement: "A challenge.",
      evidenceClaimIds: ["claim-1"],
      severity: "LOW",
      recommendedExperiment: null,
      ...overrides,
    };
  }

  it("keeps grounded challenges and drops fabricated evidence or targets", () => {
    const out = validateCriticChallenges(
      [
        challenge({ statement: "Kept." }),
        challenge({
          kind: "SELECTION_BIAS",
          evidenceClaimIds: ["claim-fabricated"],
          statement: "Dropped: fabricated evidence.",
        }),
        challenge({
          targetType: "FINDING",
          targetId: "finding-ghost",
          statement: "Dropped: fabricated target.",
        }),
        challenge({
          targetType: "FINDING",
          targetId: "finding-1",
          statement: "Kept: real target.",
        }),
      ],
      validClaims,
      targets,
    );
    expect(out.map((c) => c.statement)).toEqual(["Kept.", "Kept: real target."]);
  });

  it("dedupes by (kind, targetId) keeping the first", () => {
    const out = validateCriticChallenges(
      [
        challenge({ statement: "First." }),
        challenge({ statement: "Duplicate kind+target." }),
        challenge({ kind: "SELECTION_BIAS", statement: "Different kind." }),
      ],
      validClaims,
      targets,
    );
    expect(out.map((c) => c.statement)).toEqual(["First.", "Different kind."]);
  });
});
