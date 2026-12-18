import { describe, expect, it } from "vitest";
import { validateReportCitations } from "./citation-validator.js";
import { buildReportDocument } from "./doc-builder.js";
import { buildReportSections, reportTitle, type TemplateFinding } from "./report-templates.js";
import { summarizeAnalysis } from "./report.service.js";

/**
 * 3.5.16: synthesis gate — a completed investigation produces a structured
 * document with valid citations and clearly stated limitations. Unsupported
 * or unverifiable claims are flagged, never silently dropped or promoted.
 */

const finding = (overrides: Partial<TemplateFinding>): TemplateFinding => ({
  id: "finding-1",
  statement: "Activation fell after the paywall change.",
  status: "SUPPORTED",
  sourceIds: ["source-1"],
  ...overrides,
});

describe("validateReportCitations (3.5.16)", () => {
  it("strips ids that do not resolve in the session", () => {
    const out = validateReportCitations(
      [
        {
          key: "key-findings",
          title: "Key findings",
          paragraphs: ["Something was found."],
          findingIds: ["finding-1", "ghost-finding"],
          sourceIds: ["source-1", "ghost-source"],
        },
      ],
      { findingIds: new Set(["finding-1"]), sourceIds: new Set(["source-1"]) },
    );
    expect(out.sections[0]?.findingIds).toEqual(["finding-1"]);
    expect(out.sections[0]?.sourceIds).toEqual(["source-1"]);
    expect(out.strippedFindingIds).toEqual(["ghost-finding"]);
    expect(out.strippedSourceIds).toEqual(["ghost-source"]);
    expect(out.limitations).toEqual([]);
  });

  it("records a limitation when a claim-bearing section has no valid citation", () => {
    const out = validateReportCitations(
      [
        {
          key: "risks",
          title: "Risks",
          paragraphs: ["An uncited claim."],
          findingIds: ["ghost"],
          sourceIds: [],
        },
      ],
      { findingIds: new Set(), sourceIds: new Set() },
    );
    expect(out.limitations.join(" ")).toContain('Section "Risks"');
    expect(out.limitations.join(" ")).toContain("without a valid evidence link");
  });

  it("does not flag empty sections", () => {
    const out = validateReportCitations(
      [{ key: "sources", title: "Sources", paragraphs: [], findingIds: [], sourceIds: [] }],
      { findingIds: new Set(), sourceIds: new Set() },
    );
    expect(out.limitations).toEqual([]);
  });
});

describe("buildReportSections (3.5.16)", () => {
  const base = {
    type: "RESEARCH_BRIEF" as const,
    question: "Why did activation fall?",
    scope: "Small service businesses in India",
    capability: "MARKET",
    sourceCount: 3,
    claimCount: 9,
    engineSummaries: [],
  };

  it("groups findings by evidence status and never promotes assumptions", () => {
    const { sections, limitations } = buildReportSections({
      ...base,
      findings: [
        finding({ id: "f-sup", status: "SUPPORTED" }),
        finding({ id: "f-con", status: "CONTRADICTED", statement: "The opposite was reported." }),
        finding({ id: "f-ass", status: "ASSUMPTION", statement: "Users probably want templates." }),
        finding({ id: "f-unv", status: "UNVERIFIED", statement: "Pricing tolerance is unknown." }),
      ],
    });
    const byKey = new Map(sections.map((s) => [s.key, s]));
    expect(byKey.get("key-findings")?.findingIds).toEqual(["f-sup"]);
    expect(byKey.get("contradictory-findings")?.findingIds).toEqual(["f-con"]);
    expect(byKey.get("opportunities")?.findingIds).toEqual(["f-ass"]);
    expect(byKey.get("risks")?.findingIds).toEqual(["f-unv"]);
    expect(limitations.join(" ")).toContain("ASSUMPTION");
    expect(limitations.join(" ")).toContain("UNVERIFIED");
    // Mandatory blueprint sections are always present.
    for (const key of [
      "objective",
      "scope",
      "methodology",
      "key-findings",
      "recommendations",
      "next-steps",
    ]) {
      expect(byKey.has(key)).toBe(true);
    }
  });

  it("states a limitation instead of findings on an empty evidence base", () => {
    const { sections, limitations } = buildReportSections({ ...base, findings: [] });
    expect(limitations.join(" ")).toContain("no recorded findings");
    const keyFindings = sections.find((s) => s.key === "key-findings");
    expect(keyFindings?.paragraphs.join(" ")).toContain("No supported findings");
  });
});

describe("reportTitle + summarizeAnalysis (3.5.16)", () => {
  it("builds a typed title from the question", () => {
    expect(reportTitle("MARKET_REPORT", "CRM market in India?")).toBe(
      "Market Report — CRM market in India?",
    );
  });

  it("copies verbatim summary lines from an engine snapshot", () => {
    const json = JSON.stringify({
      landscape: "The market is fragmented across many small vendors serving vertical niches.",
      segments: [
        { name: "Retail", description: "Point-of-sale adjacent tools dominate retail workflows." },
      ],
      ignored: "x",
    });
    const lines = summarizeAnalysis("MARKET", json);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines[0]).toContain("[MARKET]");
    expect(lines[0]).toContain("fragmented");
  });

  it("returns no lines for malformed JSON", () => {
    expect(summarizeAnalysis("MARKET", "not json")).toEqual([]);
  });
});

describe("buildReportDocument (3.5.16)", () => {
  it("renders headings, limitations, sources, and Brain citation chips only when resolvable", () => {
    const doc = JSON.parse(
      buildReportDocument(
        {
          id: "report-1",
          sessionId: "session-1",
          projectId: "project-1",
          type: "RESEARCH_BRIEF",
          title: "Research Brief — Test",
          objective: "Q?",
          scope: "Scoped.",
          methodology: "Method.",
          sections: [
            {
              key: "key-findings",
              title: "Key findings",
              paragraphs: ["A finding."],
              findingIds: ["f-sup", "f-nobrain"],
              sourceIds: ["source-1"],
            },
          ],
          limitations: ["One limitation."],
          sources: [{ id: "source-1", title: "Activation review", url: null, trust: "PRIMARY" }],
          createdBy: "user-1",
          createdAt: "2026-12-18T00:00:00.000Z",
          updatedAt: "2026-12-18T00:00:00.000Z",
        },
        new Map([["f-sup", "brain-entity-1"]]),
      ),
    ) as {
      content: { type: string; attrs?: Record<string, unknown>; content?: { text?: string }[] }[];
    };

    const types = doc.content.map((n) => n.type);
    expect(types).toContain("heading");
    const chips = doc.content.filter((n) => n.type === "reference");
    expect(chips).toHaveLength(1);
    expect(chips[0]?.attrs?.entityId).toBe("brain-entity-1");
    const texts = doc.content.flatMap((n) => (n.content ?? []).map((c) => c.text ?? ""));
    expect(texts.join(" ")).toContain("One limitation.");
    expect(texts.join(" ")).toContain("Activation review");
    expect(texts.join(" ")).toContain("Sources: Activation review");
  });
});
