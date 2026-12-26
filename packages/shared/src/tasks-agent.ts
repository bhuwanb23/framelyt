// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import { estimateHours } from "./tasks-assignment.js";
import type { EstimateUnit, TaskPriority, TaskStatus } from "./tasks-core.js";
// --- AI execution agent operations (3.10.15) -------------------------------
export const AGENT_MODE_VALUES = ["ASK", "PLAN", "AGENT"] as const;
export type ExecutionAgentMode = (typeof AGENT_MODE_VALUES)[number];

export const AGENT_TOOL_VALUES = [
  "task.search",
  "task.read",
  "task.create_draft",
  "task.propose_update",
  "task.generate_subtasks",
  "task.analyze_dependencies",
  "task.analyze_blockers",
  "task.suggest_assignment",
  "task.prepare_sprint",
  "task.generate_summary",
  "task.request_review",
] as const;
export type ExecutionAgentTool = (typeof AGENT_TOOL_VALUES)[number];

const AGENT_READ_ONLY_TOOLS: ReadonlySet<ExecutionAgentTool> = new Set([
  "task.search",
  "task.read",
  "task.analyze_dependencies",
  "task.analyze_blockers",
  "task.suggest_assignment",
  "task.generate_summary",
]);

/** Mode matrix (pure): ASK = read-only tools; PLAN = everything except the
 *  persisting draft tool (proposals only, nothing written); AGENT = all
 *  tools, with propose_update still requiring explicit approval to apply. */
export function canAgentToolRun(mode: ExecutionAgentMode, tool: ExecutionAgentTool): boolean {
  if (mode === "ASK") return AGENT_READ_ONLY_TOOLS.has(tool);
  if (mode === "PLAN") return tool !== "task.create_draft";
  return true;
}

export const EXECUTION_AGENT_SUMMARY_MARKER = "EXECUTION_AGENT_SUMMARY_JSON_REQUEST";

export const agentInvokeRequestSchema = z.object({
  tool: z.enum(AGENT_TOOL_VALUES),
  mode: z.enum(AGENT_MODE_VALUES),
  input: z.record(z.string(), z.unknown()).default({}),
});
export type AgentInvokeRequest = z.infer<typeof agentInvokeRequestSchema>;

export const sprintProposalSchema = z.object({
  name: z.string(),
  goal: z.string().nullable(),
  candidateTaskIds: z.array(z.string()),
  candidateKeys: z.array(z.string()),
  skippedBlockedKeys: z.array(z.string()),
  committedHours: z.number(),
  capacityHours: z.number().nullable(),
  overCapacity: z.boolean(),
  rationale: z.array(z.string()),
  risks: z.array(z.string()),
});
export type SprintProposal = z.infer<typeof sprintProposalSchema>;

export const agentInvokeResultSchema = z.object({
  invocationId: z.string(),
  tool: z.enum(AGENT_TOOL_VALUES),
  mode: z.enum(AGENT_MODE_VALUES),
  applied: z.boolean(),
  summary: z.string(),
  data: z.unknown(),
  proposal: sprintProposalSchema.nullable(),
});
export type AgentInvokeResult = z.infer<typeof agentInvokeResultSchema>;

export const executionAgentCallDtoSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  actorId: z.string(),
  mode: z.enum(AGENT_MODE_VALUES),
  tool: z.enum(AGENT_TOOL_VALUES),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown()),
  proposal: sprintProposalSchema.nullable(),
  status: z.string(),
  createdAt: z.string(),
});
export type ExecutionAgentCallDto = z.infer<typeof executionAgentCallDtoSchema>;

export interface SprintCandidateTask {
  id: string;
  key: string;
  status: TaskStatus;
  priority: TaskPriority;
  priorityRank: number;
  estimateValue: number | null;
  estimateUnit: EstimateUnit;
}

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

/** Deterministic sprint candidate selection (pure): READY tasks first by
 *  priority then rank; advisory-blocked tasks are skipped (reported, never
 *  silently included); greedy fill against capacity when one is given.
 *  Unestimated tasks are selected last and add no committed hours. */
export function selectSprintCandidates(
  tasks: SprintCandidateTask[],
  blockedTaskIds: ReadonlySet<string>,
  capacityHours: number | null,
): {
  selected: SprintCandidateTask[];
  skippedBlocked: SprintCandidateTask[];
  committedHours: number;
} {
  const ready = tasks.filter((t) => t.status === "READY");
  const skippedBlocked = ready.filter((t) => blockedTaskIds.has(t.id));
  const candidates = ready
    .filter((t) => !blockedTaskIds.has(t.id))
    .sort((a, b) => {
      const byPriority = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (byPriority !== 0) return byPriority;
      if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
      return a.key.localeCompare(b.key);
    });
  const selected: SprintCandidateTask[] = [];
  let committedHours = 0;
  for (const t of candidates) {
    const h = estimateHours(t.estimateValue, t.estimateUnit);
    if (capacityHours != null && committedHours + h > capacityHours && h > 0) continue;
    selected.push(t);
    committedHours += h;
  }
  return { selected, skippedBlocked, committedHours };
}
