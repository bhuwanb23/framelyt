import { describe, expect, it } from "vitest";
import {
  competitorMatrix,
  executiveOutline,
  marketDocument,
  productBrief,
  rankOpportunities,
  roadmapCandidatesText,
  type WorkflowFinding,
  type WorkflowOpportunity,
} from "./workflow-templates.js";

/**
 * 3.5.18 gate (template half): generated artifacts preserve research lineage
 * (session + finding ids + source titles) and stay honest — assumptions and
 * unverified items are labelled, never presented as established fact.
 */

const findings: WorkflowFinding[] = [
  {
    id: "f-1",
    statement: "Activation fell after the paywall.",
    status: "SUPPORTED",
    sourceTitles: ["Activation review"],
  },
  {
    id: "f-2",
    statement: "Users probably want templates.",
    status: "ASSUMPTION",
    sourceTitles: ["Interviews"],
  },
];

const opp = (overrides: Partial<WorkflowOpportunity>): WorkflowOpportunity => ({
  title: "Template-first onboarding",
  problem: "Users stall before first project.",
  targetSegment: "Small service businesses",
  solutionDirection: "Start from a template gallery.",
  differentiationHypothesis: "Fastest time-to-first-value in the segment.",
  assumptions: [{ statement: "Templates match real jobs." }],
  risks: ["Generic templates feel irrelevant."],
  validationExperiments: [{ name: "Concierge test", description: "Manually onboard 5 users." }],
  claimTexts: ["Activation fell after the paywall."],
  score: 72,
  ...overrides,
});

function texts(content: string): string {
  const doc = JSON.parse(content) as { content: { content?: { text?: string }[] }[] };
  return doc.content.flatMap((n) => (n.content ?? []).map((c) => c.text ?? "")).join("\n");
}

describe("workflow templates lineage (3.5.18)", () => {
  it("market document carries session, findings, and sources", () => {
    const t = texts(marketDocument("session-1", "Why did activation fall?", findings).content);
    expect(t).toContain("session-1");
    expect(t).toContain("f-1 [SUPPORTED]");
    expect(t).toContain("Activation review");
  });

  it("competitor matrix warns that NOT_MENTIONED is not absence", () => {
    const t = texts(competitorMatrix("s1", ["- Acme: billing=NOT_MENTIONED"], findings).content);
    expect(t).toContain("NOT_MENTIONED");
    expect(t).toContain("not evidence of absence");
  });

  it("product brief keeps assumptions, risks, experiments, and evidence", () => {
    const doc = productBrief("s1", opp({}), findings);
    expect(doc.documentType).toBe("PRODUCT_BRIEF");
    const t = texts(doc.content);
    expect(t).toContain("Templates match real jobs.");
    expect(t).toContain("Manually onboard 5 users.");
    expect(t).toContain("Activation fell after the paywall.");
    expect(t).toContain("Research lineage");
  });

  it("executive outline only puts SUPPORTED findings on the evidence slide", () => {
    const t = texts(executiveOutline("s1", "Q?", findings).content);
    expect(t).toContain("Activation fell");
    expect(t).toContain("[ASSUMPTION] Users probably want templates.");
  });
});

describe("rankOpportunities (3.5.18)", () => {
  it("orders by score desc with nulls last", () => {
    const ranked = rankOpportunities([
      opp({ title: "null-score", score: null }),
      opp({ title: "low", score: 10 }),
      opp({ title: "high", score: 90 }),
    ]);
    expect(ranked.map((o) => o.title)).toEqual(["high", "low", "null-score"]);
  });

  it("roadmap text labels itself a non-committed draft", () => {
    const t = roadmapCandidatesText("s1", [opp({})], findings);
    expect(t).toContain("not committed scope");
    expect(t).toContain("Template-first onboarding");
  });
});
