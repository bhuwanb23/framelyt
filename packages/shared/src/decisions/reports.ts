import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.21 (part 2) decision reports. Every section is derived
 * from recorded state (decision records, revisions, frozen impact
 * reports, applied change requests, drift/detection queues) —
 * reports never invent approvals or completed actions. External
 * distribution is export-only (?format=md download).
 */

export const decisionReportKindSchema = z.enum([
  "RECORD",
  "COMPARISON",
  "IMPACT",
  "HISTORY",
  "SCOPE_CHANGE",
  "ROADMAP_IMPACT",
  "DIGEST",
]);
export type DecisionReportKind = z.infer<typeof decisionReportKindSchema>;

export const decisionReportSectionSchema = z
  .object({
    heading: z.string().trim().min(1).max(300),
    lines: z.array(z.string().max(2000)).max(500),
  })
  .strict();
export type DecisionReportSection = z.infer<typeof decisionReportSectionSchema>;

export const decisionReportSchema = z
  .object({
    kind: decisionReportKindSchema,
    projectId: idSchema,
    subjectId: idSchema.nullable(),
    title: z.string().trim().min(1).max(500),
    generatedAt: timestampSchema,
    sections: z.array(decisionReportSectionSchema).max(50),
    facts: z.record(z.unknown()),
  })
  .strict();
export type DecisionReport = z.infer<typeof decisionReportSchema>;

export const pendingReviewItemSchema = z
  .object({
    decisionId: idSchema,
    decisionKey: z.string().trim().max(30).nullable(),
    title: z.string().trim().max(500),
    status: z.string().trim().min(1).max(50),
    reviewerId: idSchema.nullable(),
    reviewDueAt: timestampSchema.nullable(),
    pendingReviewCount: z.number().int().min(0),
  })
  .strict();
export type PendingReviewItem = z.infer<typeof pendingReviewItemSchema>;

/** Pure markdown rendering for export (download-only distribution). */
export function renderDecisionReportMarkdown(report: DecisionReport): string {
  const lines: string[] = [
    `# ${report.title}`,
    "",
    `Kind: ${report.kind} · Generated: ${report.generatedAt}` +
      (report.subjectId ? ` · Subject: ${report.subjectId}` : ""),
    "",
  ];
  for (const section of report.sections) {
    lines.push(`## ${section.heading}`, "");
    for (const line of section.lines) lines.push(`- ${line}`);
    lines.push("");
  }
  lines.push("_Generated from recorded decision state; no approvals or actions are implied._");
  return lines.join("\n");
}
