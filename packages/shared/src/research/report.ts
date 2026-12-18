import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { researchTrustSchema } from "./source.js";

/**
 * 3.5.16: Research Synthesis Engine contracts.
 *
 * A report is a structured, editable Document Studio artifact assembled from a
 * completed investigation's findings and engine snapshots. Every section that
 * makes a claim carries the finding/source ids behind it; the server-side
 * citation validator strips ids that do not resolve in the session and records
 * a limitation instead of silently dropping the problem.
 */

export const researchReportTypeSchema = z.enum([
  "RESEARCH_BRIEF",
  "MARKET_REPORT",
  "COMPETITOR_COMPARISON",
  "CUSTOMER_INSIGHT",
  "OPPORTUNITY_ASSESSMENT",
  "TECHNICAL_EVALUATION",
  "EXECUTIVE_SUMMARY",
  "DISCOVERY_REPORT",
]);
export type ResearchReportType = z.infer<typeof researchReportTypeSchema>;

export const researchReportSectionSchema = z.object({
  /** Stable section key: objective, scope, methodology, findings, ... */
  key: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(160),
  /** Plain paragraphs, one string per paragraph. No markdown rendering here. */
  paragraphs: z.array(z.string().trim().min(1).max(4000)).max(30).default([]),
  /** Findings this section relies on (must resolve in the session). */
  findingIds: z.array(idSchema).max(100).default([]),
  /** Sources cited by this section (must resolve in the session). */
  sourceIds: z.array(idSchema).max(100).default([]),
});
export type ResearchReportSection = z.infer<typeof researchReportSectionSchema>;

export const researchReportSourceSchema = z.object({
  id: idSchema,
  title: z.string(),
  url: z.string().nullable(),
  trust: researchTrustSchema,
});
export type ResearchReportSource = z.infer<typeof researchReportSourceSchema>;

export const generateResearchReportRequestSchema = z
  .object({
    type: researchReportTypeSchema,
    /** Optional document title; defaults to "<Type> — <session question>". */
    title: z.string().trim().min(1).max(200).optional(),
    /**
     * Optional engine snapshot ids to fold into the report. When omitted the
     * latest snapshot per kind for the session is used.
     */
    analysisIds: z.array(idSchema).max(20).optional(),
  })
  .strict();
export type GenerateResearchReportRequestInput = z.infer<
  typeof generateResearchReportRequestSchema
>;

export const researchReportDtoSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  projectId: idSchema,
  type: researchReportTypeSchema,
  title: z.string(),
  /** Document Studio artifact backing this report (null only if creation failed). */
  artifactId: idSchema.nullable(),
  objective: z.string(),
  scope: z.string(),
  methodology: z.string(),
  sections: z.array(researchReportSectionSchema),
  limitations: z.array(z.string()).default([]),
  sources: z.array(researchReportSourceSchema).default([]),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchReportDto = z.infer<typeof researchReportDtoSchema>;
