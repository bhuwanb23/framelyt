import { describe, expect, it } from "vitest";
import {
  createResearchFindingInputSchema,
  createResearchInputSchema,
  createResearchSourceInputSchema,
  RESEARCH_EVENT_TYPES,
  researchFindingSchema,
  researchLimitsSchema,
  researchPlanSchema,
  updateResearchRequestSchema,
} from "./index.js";

describe("Stage 3.5.1 research contracts", () => {
  it("accepts a valid research request and fills safe defaults", () => {
    const parsed = createResearchInputSchema.parse({
      projectId: "proj_1",
      question: "Research the CRM market for small businesses in India",
      capability: "MARKET",
    });
    expect(parsed.depth).toBe("standard");
    const limits = researchLimitsSchema.parse({});
    expect(limits.allowExternalActions).toBe(false);
    expect(limits.maxSources).toBe(30);
    expect(limits.maxToolCalls).toBe(60);
  });

  it("rejects empty questions, unknown capabilities, and external actions", () => {
    expect(
      createResearchInputSchema.safeParse({ projectId: "p", question: "", capability: "MARKET" })
        .success,
    ).toBe(false);
    expect(
      createResearchInputSchema.safeParse({
        projectId: "p",
        question: "Q",
        capability: "SEMANTIC",
      }).success,
    ).toBe(false);
    expect(researchLimitsSchema.safeParse({ allowExternalActions: true }).success).toBe(false);
  });

  it("validates plans: known tools only, at least one step", () => {
    const step = {
      id: "step_1",
      objective: "Find competitor pricing pages",
      capability: "COMPETITOR",
      requiredTools: ["web.search"],
      expectedOutput: "Pricing evidence table",
      completionCondition: "At least two primary sources captured",
    };
    expect(
      researchPlanSchema.safeParse({
        summary: "Competitor scan",
        inScope: ["CRM competitors in India"],
        outOfScope: ["Enterprise-only vendors"],
        missingInformation: ["Budget range"],
        steps: [step],
      }).success,
    ).toBe(true);
    expect(
      researchPlanSchema.safeParse({
        summary: "Bad tool",
        inScope: [],
        outOfScope: [],
        missingInformation: [],
        steps: [{ ...step, requiredTools: ["unknown.tool"] }],
      }).success,
    ).toBe(false);
    expect(
      researchPlanSchema.safeParse({
        summary: "No steps",
        inScope: [],
        outOfScope: [],
        missingInformation: [],
        steps: [],
      }).success,
    ).toBe(false);
  });

  it("requires evidence source ids and an explicit finding status", () => {
    const base = {
      id: "find_1",
      sessionId: "sess_1",
      capability: "MARKET",
      statement: "Three interviewed customers could not find the restart button",
      sourceIds: ["src_1", "src_2"],
      notes: null,
      brainEntityId: null,
      createdBy: "user_1",
      createdAt: "2026-12-18T10:00:00.000Z",
      updatedAt: "2026-12-18T10:00:00.000Z",
    };
    expect(researchFindingSchema.safeParse({ ...base, status: "SUPPORTED" }).success).toBe(true);
    expect(researchFindingSchema.safeParse({ ...base, status: "FACT" }).success).toBe(false);
    expect(RESEARCH_EVENT_TYPES).toContain("research.source.captured");
    expect(RESEARCH_EVENT_TYPES).toContain("research.run.completed");
  });
});

describe("Stage 3.5.3 research session input contracts", () => {
  it("accepts scoped session metadata and trims string fields", () => {
    const parsed = createResearchInputSchema.parse({
      projectId: "proj_1",
      title: "  India CRM market  ",
      question: "  Which segments are underserved?  ",
      capability: "MARKET",
      geographicScope: "India",
      industryScope: "CRM",
      timeScope: "2024-2026",
      scope: "Small businesses only",
    });
    expect(parsed.title).toBe("India CRM market");
    expect(parsed.question).toBe("Which segments are underserved?");
    expect(parsed.geographicScope).toBe("India");
    expect(parsed.industryScope).toBe("CRM");
    expect(parsed.timeScope).toBe("2024-2026");
    expect(parsed.scope).toBe("Small businesses only");
  });

  it("PATCH request accepts nullable scopes and strict keys only", () => {
    expect(updateResearchRequestSchema.safeParse({ status: "APPROVED" }).success).toBe(true);
    expect(
      updateResearchRequestSchema.safeParse({ geographicScope: null, title: "Renamed" }).success,
    ).toBe(true);
    expect(updateResearchRequestSchema.safeParse({ status: "INVENTED" }).success).toBe(false);
    expect(updateResearchRequestSchema.safeParse({ unknownKey: 1 }).success).toBe(false);
  });

  it("source and finding inputs have safe defaults and bounds", () => {
    const source = createResearchSourceInputSchema.parse({ title: "Pricing page" });
    expect(source.kind).toBe("UPLOAD");
    expect(source.trust).toBe("UNVERIFIED");
    expect(
      createResearchSourceInputSchema.safeParse({ title: "Bad", url: "not-a-url" }).success,
    ).toBe(false);
    const finding = createResearchFindingInputSchema.parse({ statement: "Users want SSO" });
    expect(finding.status).toBe("UNVERIFIED");
    expect(finding.sourceIds).toEqual([]);
    expect(createResearchFindingInputSchema.safeParse({ statement: "" }).success).toBe(false);
    expect(
      createResearchFindingInputSchema.safeParse({
        statement: "Claim",
        status: "SUPPORTED",
        sourceIds: Array.from({ length: 21 }, (_, i) => `s${i}`),
      }).success,
    ).toBe(false);
  });
});
