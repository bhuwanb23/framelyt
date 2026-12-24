import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.20 AI agent decision operations contracts.
 *
 * The 14 blueprint tools delegate to the canonical decision/change
 * services. Governance hard gate: there is NO approve tool and NO
 * apply tool — agents can analyze and propose, never approve or
 * apply. Modes mirror the execution agent: ASK (read-only), PLAN
 * (read + compute, nothing persisted), AGENT (drafts/artifacts
 * allowed; every write is a draft or a pre-approval artifact).
 */

export const DECISIONS_AGENT_MODE_VALUES = ["ASK", "PLAN", "AGENT"] as const;
export type DecisionsAgentMode = (typeof DECISIONS_AGENT_MODE_VALUES)[number];

export const DECISIONS_AGENT_TOOL_VALUES = [
  "decision.search",
  "decision.read",
  "decision.create_draft",
  "decision.get_history",
  "decision.get_evidence",
  "decision.compare_alternatives",
  "decision.challenge",
  "decision.propose_change",
  "change.create_request",
  "change.analyze_impact",
  "change.simulate",
  "change.generate_operations",
  "change.submit_review",
  "change.get_status",
] as const;
export type DecisionsAgentTool = (typeof DECISIONS_AGENT_TOOL_VALUES)[number];

/** Tools with no persistent effect (safe in every mode). */
const DECISIONS_AGENT_READ_ONLY_TOOLS: ReadonlySet<DecisionsAgentTool> = new Set([
  "decision.search",
  "decision.read",
  "decision.get_history",
  "decision.get_evidence",
  "decision.compare_alternatives",
  "decision.challenge",
  "change.get_status",
]);

/** Tools that persist drafts/artifacts (AGENT mode only). */
const DECISIONS_AGENT_PERSISTING_TOOLS: ReadonlySet<DecisionsAgentTool> = new Set([
  "decision.create_draft",
  "decision.propose_change",
  "change.create_request",
  "change.analyze_impact",
  "change.simulate",
  "change.generate_operations",
  "change.submit_review",
]);

/**
 * Mode matrix (pure): ASK = read-only; PLAN = read-only + compute
 * (nothing persisted); AGENT = all 14 tools. Approve/apply do not
 * exist as tools at any mode.
 */
export function canDecisionsAgentToolRun(
  mode: DecisionsAgentMode,
  tool: DecisionsAgentTool,
): boolean {
  if (mode === "ASK") return DECISIONS_AGENT_READ_ONLY_TOOLS.has(tool);
  if (mode === "PLAN") return DECISIONS_AGENT_READ_ONLY_TOOLS.has(tool);
  return true;
}

export function isDecisionsAgentPersistingTool(tool: DecisionsAgentTool): boolean {
  return DECISIONS_AGENT_PERSISTING_TOOLS.has(tool);
}

export const decisionsAgentInvokeRequestSchema = z
  .object({
    tool: z.enum(DECISIONS_AGENT_TOOL_VALUES),
    mode: z.enum(DECISIONS_AGENT_MODE_VALUES),
    input: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type DecisionsAgentInvokeRequest = z.infer<typeof decisionsAgentInvokeRequestSchema>;

export const decisionsAgentInvokeResultSchema = z
  .object({
    invocationId: idSchema,
    tool: z.enum(DECISIONS_AGENT_TOOL_VALUES),
    mode: z.enum(DECISIONS_AGENT_MODE_VALUES),
    applied: z.boolean(),
    summary: z.string().trim().min(1).max(2000),
    data: z.unknown(),
  })
  .strict();
export type DecisionsAgentInvokeResult = z.infer<typeof decisionsAgentInvokeResultSchema>;

export const decisionsAgentCallSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    actorId: idSchema,
    mode: z.enum(DECISIONS_AGENT_MODE_VALUES),
    tool: z.enum(DECISIONS_AGENT_TOOL_VALUES),
    input: z.record(z.string(), z.unknown()),
    output: z.record(z.string(), z.unknown()),
    status: z.enum(["COMPLETED", "REJECTED"]),
    createdAt: timestampSchema,
  })
  .strict();
export type DecisionsAgentCallDto = z.infer<typeof decisionsAgentCallSchema>;
