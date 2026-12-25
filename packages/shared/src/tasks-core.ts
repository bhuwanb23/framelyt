import { z } from "zod";

// ---------------------------------------------------------------------------
// Stage 3.10 — AI Task Management & Execution Studio shared contracts.
// Native execution tasks are the source of truth for execution state
// (blueprint 3.10 Arch §3: no Jira/Linear sync). Product Brain TASK entities
// remain knowledge records; execution tasks link to them via source links.
// ---------------------------------------------------------------------------

export const TASK_KIND_VALUES = ["EPIC", "TASK", "SUBTASK"] as const;
export type TaskKind = (typeof TASK_KIND_VALUES)[number];

export const TASK_STATUS_VALUES = [
  "BACKLOG",
  "READY",
  "IN_PROGRESS",
  "BLOCKED",
  "IN_REVIEW",
  "DONE",
  "CANCELLED",
] as const;
export type TaskStatus = (typeof TASK_STATUS_VALUES)[number];

export const TASK_PRIORITY_VALUES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type TaskPriority = (typeof TASK_PRIORITY_VALUES)[number];

export const TASK_TYPE_VALUES = [
  "FEATURE_IMPLEMENTATION",
  "BUG_FIX",
  "RESEARCH",
  "DESIGN",
  "TECHNICAL_INVESTIGATION",
  "TESTING",
  "DOCUMENTATION",
  "RELEASE_PREPARATION",
  "OPERATIONAL",
  "CUSTOM",
] as const;
export type TaskType = (typeof TASK_TYPE_VALUES)[number];

export const ESTIMATE_UNIT_VALUES = ["HOURS", "DAYS", "POINTS"] as const;
export type EstimateUnit = (typeof ESTIMATE_UNIT_VALUES)[number];

export const DEPENDENCY_TYPE_VALUES = ["BLOCKS", "RELATES_TO", "DUPLICATES", "SUPERSEDES"] as const;
export type DependencyType = (typeof DEPENDENCY_TYPE_VALUES)[number];

export const VERIFICATION_METHOD_VALUES = [
  "TEST",
  "MANUAL_REVIEW",
  "DEMO",
  "QA_CHECKLIST",
  "EXTERNAL_LINK",
  "CUSTOM",
] as const;
export type VerificationMethod = (typeof VERIFICATION_METHOD_VALUES)[number];

export const TASK_VERIFICATION_RESULT_VALUES = [
  "NOT_STARTED",
  "PENDING",
  "PASSED",
  "FAILED",
  "WAIVED",
] as const;

/**
 * 3.10.9 evidence rule: a result only counts when evidence is recorded.
 * WAIVED additionally requires an authorized reviewer (the waiver reason is
 * recorded in the evidence text). Returns an error message or null.
 */
export function checkVerificationRecord(input: {
  result: TaskVerificationResult;
  evidence: string;
  reviewerId?: string | null;
}): string | null {
  if (!input.evidence.trim()) return "Verification evidence is required";
  if (input.result === "WAIVED" && !input.reviewerId?.trim()) {
    return "A waived verification requires a reviewer (and the waiver reason in the evidence)";
  }
  return null;
}
export type TaskVerificationResult = (typeof TASK_VERIFICATION_RESULT_VALUES)[number];

// Source link kinds: generic artifact references into existing surfaces.
export const TASK_SOURCE_KIND_VALUES = [
  "REQUIREMENT",
  "PRD",
  "RESEARCH_FINDING",
  "DOCUMENT",
  "CANVAS_ELEMENT",
  "CONVERSATION",
  "PRODUCT_ENTITY",
  "DECISION",
  "MILESTONE",
  "ROADMAP_ITEM",
  "MANUAL",
] as const;
export type TaskSourceKind = (typeof TASK_SOURCE_KIND_VALUES)[number];

export const taskSourceLinkSchema = z.object({
  kind: z.enum(TASK_SOURCE_KIND_VALUES),
  id: z.string().min(1),
  label: z.string().max(500).optional(),
});
export type TaskSourceLink = z.infer<typeof taskSourceLinkSchema>;

export const taskEstimateSchema = z.object({
  value: z.number().positive().optional(),
  unit: z.enum(ESTIMATE_UNIT_VALUES).default("HOURS"),
  uncertain: z.boolean().default(false),
});
export type TaskEstimateInput = z.infer<typeof taskEstimateSchema>;

// --- Default lifecycle workflow (3.10.7) -----------------------------------
export const DEFAULT_TASK_WORKFLOW = {
  states: [...TASK_STATUS_VALUES],
  initialState: "BACKLOG" as TaskStatus,
  transitions: {
    BACKLOG: ["READY", "CANCELLED"],
    READY: ["BACKLOG", "IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["BLOCKED", "IN_REVIEW", "READY", "CANCELLED"],
    BLOCKED: ["IN_PROGRESS", "CANCELLED"],
    IN_REVIEW: ["IN_PROGRESS", "DONE", "CANCELLED"],
    DONE: ["IN_PROGRESS"],
    CANCELLED: ["BACKLOG"],
  } as Record<TaskStatus, TaskStatus[]>,
};
export type TaskWorkflowConfig = typeof DEFAULT_TASK_WORKFLOW;

export function isValidTransition(
  workflow: TaskWorkflowConfig,
  from: TaskStatus,
  to: TaskStatus,
): boolean {
  if (from === to) return true;
  return (workflow.transitions[from] ?? []).includes(to);
}

export interface TransitionGateTask {
  status: TaskStatus;
  acceptanceCriteria: string[];
  estimateValue: number | null;
}

export type TransitionGateResult = { ok: true } | { ok: false; error: string; unmet: string[] };

/**
 * 3.10.7 lifecycle gate: transition table + required-field checks.
 * BACKLOG → READY needs acceptance criteria and an estimate (or an explicit
 * estimate exception); CANCELLED needs a reason. DONE ≠ VERIFIED — this
 * gate never touches verification state.
 */
export function checkTransitionGate(
  workflow: TaskWorkflowConfig,
  task: TransitionGateTask,
  toStatus: TaskStatus,
  opts: { reason?: string; estimateException?: boolean } = {},
): TransitionGateResult {
  const from = task.status;
  if (from === toStatus) return { ok: true };
  if (!isValidTransition(workflow, from, toStatus)) {
    return {
      ok: false,
      error: `Invalid transition ${from} -> ${toStatus}`,
      unmet: [`Transition ${from} -> ${toStatus} is not allowed by the workflow`],
    };
  }
  const unmet: string[] = [];
  if (from === "BACKLOG" && toStatus === "READY") {
    if (task.acceptanceCriteria.filter((c) => c.trim()).length === 0) {
      unmet.push("Acceptance criteria are required before READY");
    }
    if (task.estimateValue == null && !opts.estimateException) {
      unmet.push("An estimate (or an explicit estimate exception) is required before READY");
    }
  }
  if (toStatus === "CANCELLED" && !opts.reason?.trim()) {
    unmet.push("A cancellation reason is required");
  }
  if (unmet.length > 0) {
    return { ok: false, error: unmet.join("; "), unmet };
  }
  return { ok: true };
}

export const updateWorkflowRequestSchema = z.object({
  states: z.array(z.enum(TASK_STATUS_VALUES)).min(1).optional(),
  transitions: z.record(z.enum(TASK_STATUS_VALUES), z.array(z.enum(TASK_STATUS_VALUES))).optional(),
});
export type UpdateWorkflowRequest = z.infer<typeof updateWorkflowRequestSchema>;

// --- Domain events (3.10.1 contract) ---------------------------------------
export const TASK_EVENT_VALUES = [
  "task.created",
  "task.updated",
  "task.assigned",
  "task.status_changed",
  "task.blocked",
  "task.unblocked",
  "task.completed",
  "task.verified",
  "task.reopened",
  "task.archived",
  "task.dependency_changed",
  "task.commented",
] as const;
export type TaskEvent = (typeof TASK_EVENT_VALUES)[number];

// --- DTOs -------------------------------------------------------------------
export const taskDtoSchema = z.object({
  id: z.string(),
  key: z.string(),
  projectId: z.string(),
  workspaceId: z.string(),
  kind: z.enum(TASK_KIND_VALUES),
  title: z.string(),
  description: z.string().nullable(),
  type: z.enum(TASK_TYPE_VALUES),
  status: z.enum(TASK_STATUS_VALUES),
  priority: z.enum(TASK_PRIORITY_VALUES),
  priorityRank: z.number(),
  parentId: z.string().nullable(),
  assigneeId: z.string().nullable(),
  estimateValue: z.number().nullable(),
  estimateUnit: z.enum(ESTIMATE_UNIT_VALUES),
  estimateUncertain: z.boolean(),
  dueDate: z.string().nullable(),
  startDate: z.string().nullable(),
  sprintId: z.string().nullable(),
  acceptanceCriteria: z.array(z.string()),
  sourceLinks: z.array(taskSourceLinkSchema),
  archivedAt: z.string().nullable(),
  verified: z.boolean(),
  version: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TaskDto = z.infer<typeof taskDtoSchema>;

export const createTaskRequestSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().max(20000).optional(),
  kind: z.enum(TASK_KIND_VALUES).default("TASK"),
  parentId: z.string().optional(),
  type: z.enum(TASK_TYPE_VALUES).default("FEATURE_IMPLEMENTATION"),
  priority: z.enum(TASK_PRIORITY_VALUES).default("MEDIUM"),
  status: z.enum(TASK_STATUS_VALUES).optional(),
  assigneeId: z.string().optional(),
  estimate: taskEstimateSchema.optional(),
  dueDate: z.string().datetime().optional(),
  startDate: z.string().datetime().optional(),
  sprintId: z.string().optional(),
  acceptanceCriteria: z.array(z.string().max(1000)).max(100).optional(),
  sourceLinks: z.array(taskSourceLinkSchema).max(50).optional(),
  template: z.string().max(100).optional(),
});
export type CreateTaskRequest = z.infer<typeof createTaskRequestSchema>;

export const updateTaskRequestSchema = createTaskRequestSchema.partial().extend({
  version: z.number().int().min(0),
  // Stage 3.15.10: field values the client read (for disjoint-field
  // merge on version mismatch). Optional — absent means strict OCC.
  base: z.record(z.string(), z.unknown()).optional(),
  parentId: z.string().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
  clearDueDate: z.boolean().optional(),
  clearStartDate: z.boolean().optional(),
});
export type UpdateTaskRequest = z.infer<typeof updateTaskRequestSchema>;

export const transitionTaskRequestSchema = z.object({
  toStatus: z.enum(TASK_STATUS_VALUES),
  version: z.number().int().min(0),
  reason: z.string().max(2000).optional(),
  estimateException: z.boolean().optional(),
});
export type TransitionTaskRequest = z.infer<typeof transitionTaskRequestSchema>;

export const taskDependencyDtoSchema = z.object({
  id: z.string(),
  fromTaskId: z.string(),
  toTaskId: z.string(),
  type: z.enum(DEPENDENCY_TYPE_VALUES),
  createdById: z.string(),
  createdAt: z.string(),
});
export type TaskDependencyDto = z.infer<typeof taskDependencyDtoSchema>;

export const createDependencyRequestSchema = z.object({
  toTaskId: z.string().min(1),
  type: z.enum(DEPENDENCY_TYPE_VALUES).default("BLOCKS"),
});
export type CreateDependencyRequest = z.infer<typeof createDependencyRequestSchema>;

export const taskVerificationDtoSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  method: z.enum(VERIFICATION_METHOD_VALUES),
  evidence: z.string(),
  reviewerId: z.string().nullable(),
  result: z.enum(TASK_VERIFICATION_RESULT_VALUES),
  criteriaSnapshot: z.array(z.string()),
  createdById: z.string(),
  createdAt: z.string(),
});
export type TaskVerificationDto = z.infer<typeof taskVerificationDtoSchema>;

export const createVerificationRequestSchema = z.object({
  method: z.enum(VERIFICATION_METHOD_VALUES).default("MANUAL_REVIEW"),
  evidence: z.string().min(1).max(10000),
  reviewerId: z.string().optional(),
  result: z.enum(TASK_VERIFICATION_RESULT_VALUES).default("PENDING"),
});
export type CreateVerificationRequest = z.infer<typeof createVerificationRequestSchema>;

export const taskCommentDtoSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  authorId: z.string(),
  parentId: z.string().nullable(),
  body: z.string(),
  createdAt: z.string(),
});
export type TaskCommentDto = z.infer<typeof taskCommentDtoSchema>;

export const taskActivityDtoSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  actorId: z.string(),
  action: z.string(),
  beforeJson: z.unknown().nullable(),
  afterJson: z.unknown().nullable(),
  createdAt: z.string(),
});
export type TaskActivityDto = z.infer<typeof taskActivityDtoSchema>;

export const memberProfileSchema = z.object({
  userId: z.string(),
  capacityHoursPerWeek: z.number().min(0).max(200).optional().nullable(),
  skills: z.array(z.string().max(100)).max(50).optional(),
  unavailableDays: z.array(z.string().max(100)).max(31).optional(),
});
export type MemberProfileInput = z.infer<typeof memberProfileSchema>;

export const reorderBacklogRequestSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1).max(5000),
});
export type ReorderBacklogRequest = z.infer<typeof reorderBacklogRequestSchema>;
