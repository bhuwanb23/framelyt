import type { ResearchReportSection, ResearchReportType } from "@onesource/shared";

/**
 * 3.5.16 deterministic report assembly (pure, unit-tested).
 *
 * Templates never invent content: every paragraph is either session metadata
 * (question/scope/methodology) or a verbatim finding statement grouped by its
 * evidence status. Engine snapshots contribute their validated summaries to
 * the type-specific section. Anything the session cannot support becomes a
 * stated limitation, not prose.
 */

export interface TemplateFinding {
  id: string;
  statement: string;
  status: string; // SUPPORTED | UNVERIFIED | CONTRADICTED | ASSUMPTION
  sourceIds: string[];
}

export interface TemplateInput {
  type: ResearchReportType;
  question: string;
  scope: string | null;
  capability: string;
  findings: TemplateFinding[];
  /** Short validated summary lines from engine snapshots, per kind. */
  engineSummaries: { kind: string; lines: string[] }[];
  sourceCount: number;
  claimCount: number;
}

const TYPE_TITLES: Record<ResearchReportType, string> = {
  RESEARCH_BRIEF: "Research Brief",
  MARKET_REPORT: "Market Report",
  COMPETITOR_COMPARISON: "Competitor Comparison",
  CUSTOMER_INSIGHT: "Customer Insight Report",
  OPPORTUNITY_ASSESSMENT: "Opportunity Assessment",
  TECHNICAL_EVALUATION: "Technical Evaluation",
  EXECUTIVE_SUMMARY: "Executive Summary",
  DISCOVERY_REPORT: "Product Discovery Report",
};

export function reportTitle(type: ResearchReportType, question: string): string {
  const clean = question.trim().replace(/\s+/g, " ");
  const short = clean.length > 90 ? `${clean.slice(0, 90)}…` : clean;
  return `${TYPE_TITLES[type]} — ${short}`;
}

function section(
  key: string,
  title: string,
  paragraphs: string[],
  findings: TemplateFinding[],
): ResearchReportSection {
  return {
    key,
    title,
    paragraphs,
    findingIds: findings.map((f) => f.id),
    sourceIds: [...new Set(findings.flatMap((f) => f.sourceIds))],
  };
}

function bullets(findings: TemplateFinding[]): string[] {
  return findings.map((f) => f.statement);
}

export function buildReportSections(input: TemplateInput): {
  sections: ResearchReportSection[];
  limitations: string[];
} {
  const byStatus = (status: string) => input.findings.filter((f) => f.status === status);
  // Key findings carry SUPPORTED status only. UNVERIFIED items surface under
  // Risks with an explicit warning; ASSUMPTION items under Opportunities.
  const supported = byStatus("SUPPORTED");
  const contradicted = byStatus("CONTRADICTED");
  const assumptions = byStatus("ASSUMPTION");
  const unverified = byStatus("UNVERIFIED");

  const limitations: string[] = [];
  if (input.findings.length === 0) {
    limitations.push(
      "This investigation has no recorded findings yet; sections below describe method and gaps only.",
    );
  }
  if (unverified.length > 0) {
    limitations.push(
      `${unverified.length} finding(s) remain UNVERIFIED and should not be quoted as established fact.`,
    );
  }
  if (assumptions.length > 0) {
    limitations.push(`${assumptions.length} statement(s) are ASSUMPTION, not researched evidence.`);
  }

  const engineLines = input.engineSummaries.flatMap((e) =>
    e.lines.map((line) => `[${e.kind}] ${line}`),
  );

  const sections: ResearchReportSection[] = [
    section("objective", "Research objective", [`Question: ${input.question}`], []),
    section(
      "scope",
      "Scope",
      [
        input.scope?.trim()
          ? `Session scope: ${input.scope.trim()}`
          : "No explicit scope was recorded for this investigation; scope is bounded by the sources captured below.",
        `Capability: ${input.capability}. Sources captured: ${input.sourceCount}. Claims extracted: ${input.claimCount}.`,
      ],
      [],
    ),
    section(
      "methodology",
      "Methodology",
      [
        "Sources were captured through the research connectors and acquisition pipeline, normalised and hashed for deduplication.",
        "Claims were extracted only where a verbatim quote could be grounded in captured source text, then verified and challenged before synthesis (verification and critic snapshots are folded in when present).",
      ],
      [],
    ),
    section("sources", "Sources", [], []),
  ];

  if (engineLines.length > 0 || input.type !== "RESEARCH_BRIEF") {
    sections.push(
      section(
        "engine-analysis",
        "Analysis",
        engineLines.length > 0
          ? engineLines
          : [
              "No engine analysis snapshot was available for this report type; analysis sections stay empty rather than invented.",
            ],
        [],
      ),
    );
  }

  sections.push(
    section(
      "key-findings",
      "Key findings",
      bullets(supported).length > 0
        ? bullets(supported)
        : ["No supported findings are recorded yet."],
      supported,
    ),
    section(
      "contradictory-findings",
      "Contradictory findings",
      bullets(contradicted).length > 0
        ? bullets(contradicted)
        : ["No contradictory findings are recorded for this investigation."],
      contradicted,
    ),
    section(
      "opportunities",
      "Opportunities",
      assumptions.length > 0
        ? [
            ...bullets(assumptions),
            "Each opportunity above still carries ASSUMPTION status until validated with users or market evidence.",
          ]
        : [
            "No opportunity findings are recorded yet; run opportunity analysis before committing scope.",
          ],
      assumptions,
    ),
    section(
      "risks",
      "Risks",
      [
        ...bullets(unverified).map((s) => `Unverified: ${s}`),
        ...(unverified.length === 0 ? ["No unverified findings are open."] : []),
      ],
      unverified,
    ),
    section(
      "recommendations",
      "Recommendations",
      supported.length > 0
        ? [
            "Proceed only on SUPPORTED findings above; keep UNVERIFIED and ASSUMPTION items behind explicit validation steps.",
            "Run the next validation steps below before treating any opportunity as a product decision.",
          ]
        : [
            "Collect and verify evidence first; no recommendation is made on an empty evidence base.",
          ],
      supported,
    ),
    section(
      "next-steps",
      "Next validation steps",
      [
        "Verify open claims against their original sources (Evidence Inspector).",
        "Convert validated problems into candidate requirements for human review.",
        "Re-run synthesis after deeper investigation of any contradicted finding.",
      ],
      [],
    ),
  );

  return { sections, limitations };
}
