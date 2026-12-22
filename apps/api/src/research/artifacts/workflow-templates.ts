import type { DocumentType } from "@onesource/shared";

/**
 * 3.5.18 workflow templates (pure, unit-tested).
 *
 * Each template turns already-validated research outputs into an editable
 * draft document body. Templates copy finding statements and snapshot fields
 * verbatim — they never invent content — and every document ends with a
 * Research lineage section naming the session, findings, and sources.
 */

export interface WorkflowFinding {
  id: string;
  statement: string;
  status: string;
  sourceTitles: string[];
}

export interface WorkflowOpportunity {
  title: string;
  problem: string;
  targetSegment: string;
  solutionDirection: string;
  differentiationHypothesis: string;
  assumptions: { statement: string }[];
  risks: string[];
  validationExperiments: { name: string; description: string }[];
  claimTexts: string[];
  score: number | null;
}

export interface WorkflowDocument {
  title: string;
  documentType: DocumentType;
  content: string;
}

type PmNode = Record<string, unknown>;
const heading = (level: 1 | 2, text: string): PmNode => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }],
});
const para = (text: string): PmNode => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "codeBlock",
]);
// 3.5.22: Document Studio requires stable attrs.id on block nodes.
const docJson = (nodes: PmNode[]): string =>
  JSON.stringify({
    type: "doc",
    content: nodes.map((node, i) =>
      BLOCK_TYPES.has(String(node["type"]))
        ? {
            ...node,
            attrs: {
              ...((node["attrs"] as Record<string, unknown> | undefined) ?? {}),
              id: `block-${i + 1}`,
            },
          }
        : node,
    ),
  });

function lineage(sessionId: string, findings: WorkflowFinding[]): PmNode[] {
  const sources = [...new Set(findings.flatMap((f) => f.sourceTitles))];
  return [
    heading(2, "Research lineage"),
    para(`Research session: ${sessionId}`),
    para(
      findings.length > 0
        ? `Findings: ${findings.map((f) => `${f.id} [${f.status}]`).join("; ")}`
        : "Findings: none linked.",
    ),
    para(sources.length > 0 ? `Sources: ${sources.join("; ")}` : "Sources: none captured."),
  ];
}

function findingLines(findings: WorkflowFinding[]): PmNode[] {
  if (findings.length === 0) return [para("No findings are recorded for this session yet.")];
  return findings.map((f) => para(`- [${f.status}] ${f.statement}`));
}

export function marketDocument(
  sessionId: string,
  question: string,
  findings: WorkflowFinding[],
): WorkflowDocument {
  return {
    title: `Market research — ${truncate(question, 80)}`,
    documentType: "RESEARCH_REPORT",
    content: docJson([
      heading(1, "Market research document"),
      para(`Research question: ${question}`),
      heading(2, "Findings"),
      ...findingLines(findings),
      ...lineage(sessionId, findings),
    ]),
  };
}

export function competitorMatrix(
  sessionId: string,
  lines: string[],
  findings: WorkflowFinding[],
): WorkflowDocument {
  return {
    title: "Competitor comparison matrix",
    documentType: "COMPETITOR_ANALYSIS",
    content: docJson([
      heading(1, "Competitor comparison matrix"),
      para(
        lines.length > 0
          ? "Each line cites its snapshotted capability status; NOT_MENTIONED means the captured sources did not mention it — it is not evidence of absence."
          : "No competitor analysis snapshot exists yet for this session.",
      ),
      ...lines.map((l) => para(`- ${l}`)),
      ...lineage(sessionId, findings),
    ]),
  };
}

export function opportunityMap(
  sessionId: string,
  opportunities: WorkflowOpportunity[],
  findings: WorkflowFinding[],
): WorkflowDocument {
  const nodes: PmNode[] = [heading(1, "Opportunity map")];
  if (opportunities.length === 0) {
    nodes.push(para("No opportunities are recorded yet; run opportunity analysis first."));
  }
  for (const o of opportunities) {
    nodes.push(heading(2, `${o.title}${o.score !== null ? ` (score ${o.score})` : ""}`));
    nodes.push(para(`Problem: ${o.problem}`));
    nodes.push(para(`Segment: ${o.targetSegment}`));
    nodes.push(para(`Direction: ${o.solutionDirection}`));
  }
  nodes.push(...lineage(sessionId, findings));
  return { title: "Opportunity map", documentType: "PRODUCT_STRATEGY", content: docJson(nodes) };
}

export function productBrief(
  sessionId: string,
  opportunity: WorkflowOpportunity,
  findings: WorkflowFinding[],
): WorkflowDocument {
  const nodes: PmNode[] = [
    heading(1, `Product brief — ${opportunity.title}`),
    heading(2, "Problem"),
    para(opportunity.problem),
    heading(2, "Target segment"),
    para(opportunity.targetSegment),
    heading(2, "Solution direction"),
    para(opportunity.solutionDirection),
    heading(2, "Differentiation hypothesis"),
    para(opportunity.differentiationHypothesis),
    heading(2, "Assumptions to validate"),
    ...(opportunity.assumptions.length > 0
      ? opportunity.assumptions.map((a) => para(`- ${a.statement}`))
      : [para("No assumptions recorded.")]),
    heading(2, "Risks"),
    ...(opportunity.risks.length > 0
      ? opportunity.risks.map((r) => para(`- ${r}`))
      : [para("No risks recorded.")]),
    heading(2, "Validation experiments"),
    ...(opportunity.validationExperiments.length > 0
      ? opportunity.validationExperiments.map((v) => para(`- ${v.name}: ${v.description}`))
      : [para("No validation experiments proposed yet.")]),
    heading(2, "Supporting evidence"),
    ...(opportunity.claimTexts.length > 0
      ? opportunity.claimTexts.map((c) => para(`- ${c}`))
      : [para("No claim evidence linked to this opportunity.")]),
    ...lineage(sessionId, findings),
  ];
  return {
    title: `Product brief — ${truncate(opportunity.title, 120)}`,
    documentType: "PRODUCT_BRIEF",
    content: docJson(nodes),
  };
}

export function technicalProposal(
  sessionId: string,
  lines: string[],
  findings: WorkflowFinding[],
): WorkflowDocument {
  return {
    title: "Architecture decision proposal (research)",
    documentType: "TECHNICAL_SPEC",
    content: docJson([
      heading(1, "Architecture decision proposal"),
      para(
        "Draft proposal generated from technical research. Review the evidence before treating any option as a decision.",
      ),
      ...lines.map((l) => para(`- ${l}`)),
      ...findingLines(findings),
      ...lineage(sessionId, findings),
    ]),
  };
}

export function executiveOutline(
  sessionId: string,
  question: string,
  findings: WorkflowFinding[],
): WorkflowDocument {
  const supported = findings.filter((f) => f.status === "SUPPORTED");
  return {
    title: "Executive summary outline",
    documentType: "EXECUTIVE_SUMMARY",
    content: docJson([
      heading(1, "Executive summary outline"),
      para(`Question: ${question}`),
      heading(2, "Slide 1 — The question"),
      para(question),
      heading(2, "Slide 2 — What the evidence says"),
      ...(supported.length > 0
        ? supported.map((f) => para(`- ${f.statement}`))
        : [para("No SUPPORTED findings yet; this deck outline stays a skeleton.")]),
      heading(2, "Slide 3 — Risks and open assumptions"),
      ...findings
        .filter((f) => f.status === "ASSUMPTION" || f.status === "UNVERIFIED")
        .map((f) => para(`- [${f.status}] ${f.statement}`)),
      heading(2, "Slide 4 — Recommended next steps"),
      para("Validate ASSUMPTION items and resolve CONTRADICTED findings before committing."),
      ...lineage(sessionId, findings),
    ]),
  };
}

export function roadmapCandidatesText(
  sessionId: string,
  opportunities: WorkflowOpportunity[],
  findings: WorkflowFinding[],
): string {
  const lines = [
    "Roadmap candidates (research draft — not committed scope)",
    `Research session: ${sessionId}`,
    "",
  ];
  if (opportunities.length === 0) {
    lines.push("No scored opportunities yet; run opportunity analysis first.");
  }
  for (const o of opportunities) {
    lines.push(
      `- ${o.title}${o.score !== null ? ` (score ${o.score})` : ""} — ${o.problem} [segment: ${o.targetSegment}]`,
    );
  }
  lines.push("", "Findings:");
  for (const f of findings) lines.push(`- [${f.status}] ${f.statement}`);
  return lines.join("\n");
}

/** Sort opportunities by server-computed score desc (nulls last), stable. */
export function rankOpportunities(opportunities: WorkflowOpportunity[]): WorkflowOpportunity[] {
  return [...opportunities].sort((a, b) => {
    if (a.score === null && b.score === null) return 0;
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    return b.score - a.score;
  });
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
