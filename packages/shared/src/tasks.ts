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

// --- Creation templates (3.10.4) -------------------------------------------
export interface TaskTemplate {
  id: string;
  label: string;
  type: TaskType;
  acceptanceCriteria: string[];
  estimate?: { value: number; unit: EstimateUnit; uncertain: boolean };
}

export const TASK_TEMPLATES: TaskTemplate[] = [
  {
    id: "feature",
    label: "Feature implementation",
    type: "FEATURE_IMPLEMENTATION",
    acceptanceCriteria: ["Acceptance criteria defined", "Verified with evidence"],
    estimate: { value: 16, unit: "HOURS", uncertain: true },
  },
  {
    id: "bug-fix",
    label: "Bug fix",
    type: "BUG_FIX",
    acceptanceCriteria: ["Reproduced", "Fix verified", "Regression covered"],
    estimate: { value: 4, unit: "HOURS", uncertain: true },
  },
  {
    id: "testing",
    label: "Testing / verification",
    type: "TESTING",
    acceptanceCriteria: ["Test evidence recorded", "Result recorded"],
  },
  {
    id: "documentation",
    label: "Documentation",
    type: "DOCUMENTATION",
    acceptanceCriteria: ["Document written", "Reviewed"],
    estimate: { value: 4, unit: "HOURS", uncertain: false },
  },
  {
    id: "research",
    label: "Research / investigation",
    type: "RESEARCH",
    acceptanceCriteria: ["Findings summarized", "Decision recorded"],
    estimate: { value: 8, unit: "HOURS", uncertain: true },
  },
  {
    id: "release",
    label: "Release preparation",
    type: "RELEASE_PREPARATION",
    acceptanceCriteria: ["Release checklist complete", "Rollback noted"],
  },
];

export function findTaskTemplate(id: string | undefined): TaskTemplate | undefined {
  return TASK_TEMPLATES.find((t) => t.id === id);
}

export function normalizeTaskTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.]+$/, "");
}

export const createFromArtifactRequestSchema = z.object({
  sourceKind: z.enum(
    TASK_SOURCE_KIND_VALUES.filter((k) => k !== "MANUAL") as [
      Exclude<TaskSourceKind, "MANUAL">,
      ...Exclude<TaskSourceKind, "MANUAL">[],
    ],
  ),
  sourceId: z.string().min(1),
  title: z.string().min(1).max(500).optional(),
  template: z.string().max(100).optional(),
  parentId: z.string().optional(),
  priority: z.enum(TASK_PRIORITY_VALUES).optional(),
});
export type CreateFromArtifactRequest = z.infer<typeof createFromArtifactRequestSchema>;

// --- AI decomposition (3.10.5) ----------------------------------------------
export const TASK_DECOMPOSITION_MARKER = "TASK_DECOMPOSITION_JSON_REQUEST";

export const decomposePreviewRequestSchema = z.object({
  sourceKind: z.enum(TASK_SOURCE_KIND_VALUES).optional(),
  sourceId: z.string().min(1).optional(),
  requirementText: z.string().min(1).max(10000).optional(),
  title: z.string().max(500).optional(),
});
export type DecomposePreviewRequest = z.infer<typeof decomposePreviewRequestSchema>;

export const taskDecompositionProposalSchema = z.object({
  title: z.string(),
  type: z.enum(TASK_TYPE_VALUES),
  estimate: taskEstimateSchema.optional(),
  acceptanceCriteria: z.array(z.string()),
  required: z.boolean(),
  uncertainEstimate: z.boolean(),
  duplicateOfKey: z.string().nullable(),
  notes: z.array(z.string()),
});
export type TaskDecompositionProposal = z.infer<typeof taskDecompositionProposalSchema>;

export const decomposeConfirmRequestSchema = z.object({
  proposals: z
    .array(
      z.object({
        title: z.string().min(1).max(500),
        type: z.enum(TASK_TYPE_VALUES).default("FEATURE_IMPLEMENTATION"),
        estimate: taskEstimateSchema.optional(),
        acceptanceCriteria: z.array(z.string().max(1000)).max(100).optional(),
        sourceLinks: z.array(taskSourceLinkSchema).max(50).optional(),
        required: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(100),
});
export type DecomposeConfirmRequest = z.infer<typeof decomposeConfirmRequestSchema>;

export interface DecompositionContext {
  sourceLink?: TaskSourceLink;
  existingOpen: { key: string; title: string; sourceLinks: TaskSourceLink[] }[];
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/**
 * Pure server-side validation of AI decomposition output (3.10.5):
 * invented owners/deadlines are stripped, uncertain estimates flagged,
 * duplicates against open tasks marked, required vs suggested preserved.
 * Never throws — unusable items are dropped with an assumption note.
 */
export function validateTaskDecomposition(
  raw: unknown,
  ctx: DecompositionContext,
): { proposals: TaskDecompositionProposal[]; assumptions: string[] } {
  const root = asRecord(raw);
  const items: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray(root.tasks)
      ? (root.tasks as unknown[])
      : [];
  const assumptions: string[] = [];
  const proposals: TaskDecompositionProposal[] = [];

  for (const item of items) {
    const r = asRecord(item);
    const title = str(r.title);
    if (!title) {
      assumptions.push("Dropped a proposed task without a title.");
      continue;
    }
    const notes: string[] = [];
    if (r.assigneeId ?? r.assignee ?? r.owner ?? r.ownerId) {
      notes.push("Ignored AI-invented owner (owners are assigned by humans).");
    }
    if (r.dueDate ?? r.deadline) {
      notes.push("Ignored AI-invented due date.");
    }
    const rawType = str(r.type);
    const type = (TASK_TYPE_VALUES as readonly string[]).includes(rawType ?? "")
      ? (rawType as TaskType)
      : "FEATURE_IMPLEMENTATION";

    const estValue = typeof r.estimateValue === "number" ? r.estimateValue : undefined;
    const estObj = asRecord(r.estimate);
    const value =
      estValue ?? (typeof estObj.value === "number" ? (estObj.value as number) : undefined);
    const unitRaw = str(r.estimateUnit) ?? str(estObj.unit);
    const unit = (ESTIMATE_UNIT_VALUES as readonly string[]).includes(unitRaw ?? "")
      ? (unitRaw as EstimateUnit)
      : "HOURS";
    const uncertain = r.estimateUncertain === true || estObj.uncertain === true || value == null;
    if (value == null) notes.push("No estimate proposed — marked uncertain.");
    else if (uncertain) notes.push("Estimate flagged uncertain by the proposer.");

    const criteria = Array.isArray(r.acceptanceCriteria)
      ? (r.acceptanceCriteria as unknown[]).filter((c): c is string => typeof c === "string")
      : [];

    let duplicateOfKey: string | null = null;
    const wanted = normalizeTaskTitle(title);
    for (const open of ctx.existingOpen) {
      if (normalizeTaskTitle(open.title) !== wanted) continue;
      const overlap =
        !ctx.sourceLink ||
        open.sourceLinks.some(
          (l) => l.kind === ctx.sourceLink!.kind && l.id === ctx.sourceLink!.id,
        );
      if (overlap) {
        duplicateOfKey = open.key;
        notes.push(`Duplicates open task ${open.key}.`);
        break;
      }
    }

    proposals.push({
      title,
      type,
      estimate: value != null ? { value, unit, uncertain } : undefined,
      acceptanceCriteria: criteria,
      required: r.required !== false,
      uncertainEstimate: uncertain,
      duplicateOfKey,
      notes,
    });
  }

  const hasVerification = proposals.some(
    (p) => p.type === "TESTING" || /verif|test/i.test(p.title),
  );
  if (!hasVerification) {
    assumptions.push("No verification task was proposed — add one before confirming.");
  }
  for (const p of proposals) assumptions.push(...p.notes);
  return { proposals, assumptions };
}

// --- Hierarchy (3.10.6) -------------------------------------------------------
export interface HierarchyTask {
  id: string;
  kind: TaskKind;
  parentId: string | null;
  status?: TaskStatus;
}

const CHILD_KIND_FOR_PARENT: Record<TaskKind, TaskKind | null> = {
  EPIC: "TASK",
  TASK: "SUBTASK",
  SUBTASK: null,
};

/**
 * Pure hierarchy-move validation. Returns an error message or null.
 * Parent/child links are strictly separate from dependencies (blueprint rule).
 */
export function validateHierarchyMove(
  tasks: HierarchyTask[],
  taskId: string | undefined,
  kind: TaskKind,
  newParentId: string | null,
): string | null {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  if (taskId && newParentId === taskId) return "A task cannot be its own parent";
  if (newParentId) {
    const parent = byId.get(newParentId);
    if (!parent) return "Parent task not found";
    if (taskId) {
      let cursor: HierarchyTask | undefined = parent;
      const seen = new Set<string>();
      while (cursor) {
        if (cursor.id === taskId) return "Move would create a hierarchy cycle";
        if (seen.has(cursor.id)) break;
        seen.add(cursor.id);
        cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
      }
    }
    const allowedChild = CHILD_KIND_FOR_PARENT[parent.kind];
    if (!allowedChild) return "Subtasks cannot have children (maximum depth reached)";
    if (kind !== allowedChild) {
      return `A ${parent.kind} can only contain ${allowedChild} tasks, not ${kind}`;
    }
  } else if (kind === "SUBTASK") {
    return "Subtasks must have a parent task";
  }
  if (taskId) {
    const expectedChild = CHILD_KIND_FOR_PARENT[kind];
    for (const t of tasks) {
      if (t.parentId !== taskId) continue;
      if (!expectedChild || t.kind !== expectedChild) {
        return `Changing this ${kind} would strand its existing ${t.kind} children`;
      }
    }
  }
  return null;
}

/** Leaf-based progress rollup over a subtree (CANCELLED excluded). */
export function computeRollup(
  tasks: HierarchyTask[],
  rootId: string,
): { percent: number; done: number; total: number } {
  const childrenByParent = new Map<string, HierarchyTask[]>();
  for (const t of tasks) {
    if (!t.parentId) continue;
    const list = childrenByParent.get(t.parentId) ?? [];
    list.push(t);
    childrenByParent.set(t.parentId, list);
  }
  const leaves: HierarchyTask[] = [];
  const visit = (id: string): void => {
    const kids = childrenByParent.get(id) ?? [];
    if (kids.length === 0) {
      const self = tasks.find((t) => t.id === id);
      if (self) leaves.push(self);
      return;
    }
    for (const k of kids) visit(k.id);
  };
  visit(rootId);
  const relevant = leaves.filter((l) => l.status !== "CANCELLED");
  const done = relevant.filter((l) => l.status === "DONE").length;
  return {
    percent: relevant.length === 0 ? 0 : Math.round((done / relevant.length) * 100),
    done,
    total: relevant.length,
  };
}

export const bulkMoveRequestSchema = z.object({
  moves: z
    .array(
      z.object({
        taskId: z.string().min(1),
        parentId: z.string().nullable(),
      }),
    )
    .min(1)
    .max(500),
});
export type BulkMoveRequest = z.infer<typeof bulkMoveRequestSchema>;

// --- Dependencies (3.10.10) ---------------------------------------------------
export interface DependencyEdge {
  fromTaskId: string;
  toTaskId: string;
  type: DependencyType;
}

function blocksAdjacency(edges: DependencyEdge[]): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (e.type !== "BLOCKS") continue;
    const list = adj.get(e.fromTaskId) ?? [];
    list.push(e.toTaskId);
    adj.set(e.fromTaskId, list);
  }
  return adj;
}

/** Returns a BLOCKS cycle (task ids) including the repeated start, or null. */
export function findBlocksCycle(edges: DependencyEdge[]): string[] | null {
  const adj = blocksAdjacency(edges);
  const state = new Map<string, "visiting" | "done">();
  const stack: string[] = [];
  const visit = (node: string): string[] | null => {
    state.set(node, "visiting");
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      if (state.get(next) === "visiting") {
        return [...stack.slice(stack.indexOf(next)), next];
      }
      if (!state.has(next)) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(node, "done");
    return null;
  };
  for (const node of adj.keys()) {
    if (!state.has(node)) {
      const found = visit(node);
      if (found) return found;
    }
  }
  return null;
}

function reverseAdjacency(edges: DependencyEdge[]): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (e.type !== "BLOCKS") continue;
    const list = adj.get(e.toTaskId) ?? [];
    list.push(e.fromTaskId);
    adj.set(e.toTaskId, list);
  }
  return adj;
}

function traverse(adj: Map<string, string[]>, start: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const queue = [...(adj.get(start) ?? [])];
  while (queue.length) {
    const node = queue.shift()!;
    if (seen.has(node)) continue;
    seen.add(node);
    out.push(node);
    queue.push(...(adj.get(node) ?? []));
  }
  return out;
}

/** Tasks that (transitively) block `taskId`: who it is blocked BY. */
export function upstreamBlockers(edges: DependencyEdge[], taskId: string): string[] {
  return traverse(reverseAdjacency(edges), taskId);
}

/** Tasks (transitively) blocked by `taskId`: downstream impact. */
export function downstreamImpact(edges: DependencyEdge[], taskId: string): string[] {
  return traverse(blocksAdjacency(edges), taskId);
}

/** Topological order (blockers first) restricted to the given ids. */
export function readyOrder(edges: DependencyEdge[], ids: string[]): string[] {
  const wanted = new Set(ids);
  const adj = blocksAdjacency(edges);
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const e of edges) {
    if (e.type !== "BLOCKS" || !wanted.has(e.fromTaskId) || !wanted.has(e.toTaskId)) continue;
    indegree.set(e.toTaskId, (indegree.get(e.toTaskId) ?? 0) + 1);
  }
  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0);
  const out: string[] = [];
  while (queue.length) {
    const node = queue.shift()!;
    out.push(node);
    for (const next of adj.get(node) ?? []) {
      if (!wanted.has(next)) continue;
      indegree.set(next, (indegree.get(next) ?? 0) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  return out.length === ids.length ? out : [...ids];
}

/**
 * Advisory blocked propagation: tasks with a BLOCKED upstream blocker.
 * Advisory only — callers must never silently change task status from this.
 */
export function advisoryBlocked(
  edges: DependencyEdge[],
  statusById: Map<string, TaskStatus>,
): { taskId: string; blockedBy: string[] }[] {
  const out: { taskId: string; blockedBy: string[] }[] = [];
  for (const taskId of statusById.keys()) {
    const blockers = upstreamBlockers(edges, taskId).filter(
      (id) => statusById.get(id) === "BLOCKED",
    );
    if (blockers.length) out.push({ taskId, blockedBy: blockers });
  }
  return out;
}

// --- Assignment & capacity (3.10.11) ------------------------------------------
/**
 * Deterministic estimate normalization to hours.
 * Convention (documented, reproducible): HOURS=1, DAYS=8h, POINTS=4h.
 */
export function estimateHours(value: number | null, unit: EstimateUnit): number {
  if (value == null) return 0;
  const factor = unit === "DAYS" ? 8 : unit === "POINTS" ? 4 : 1;
  return value * factor;
}

export interface WorkloadTask {
  assigneeId: string | null;
  status: TaskStatus;
  estimateValue: number | null;
  estimateUnit: EstimateUnit;
}

/** Sum of estimates on READY/IN_PROGRESS assigned tasks, in hours. */
export function computeWorkloadHours(tasks: WorkloadTask[], userId: string): number {
  let total = 0;
  for (const t of tasks) {
    if (t.assigneeId !== userId) continue;
    if (t.status !== "READY" && t.status !== "IN_PROGRESS") continue;
    total += estimateHours(t.estimateValue, t.estimateUnit);
  }
  return total;
}

export const TYPE_SKILLS: Partial<Record<TaskType, string[]>> = {
  TESTING: ["testing", "qa"],
  BUG_FIX: ["debugging"],
  DESIGN: ["design", "ux"],
  DOCUMENTATION: ["writing"],
  RESEARCH: ["research"],
  RELEASE_PREPARATION: ["release"],
};

export interface MemberCapacityProfile {
  userId: string;
  name?: string;
  capacityHoursPerWeek: number | null;
  skills: string[];
  unavailableDays: string[];
  workloadHours: number;
}

export interface AssignmentSuggestion {
  userId: string;
  score: number;
  reasons: string[];
  missingInfo: string[];
  overAllocated: boolean;
}

/**
 * Explainable assignment suggestions (3.10.11). Uses ONLY recorded profile
 * data (skills recorded on the profile, declared capacity, current load) —
 * never inferred competence/availability. Manual assignment stays authoritative:
 * this function never assigns.
 */
export function suggestAssignees(input: {
  taskType: TaskType;
  requiredSkills?: string[];
  profiles: MemberCapacityProfile[];
}): AssignmentSuggestion[] {
  const needed = (
    input.requiredSkills && input.requiredSkills.length
      ? input.requiredSkills
      : (TYPE_SKILLS[input.taskType] ?? [])
  ).map((s) => s.toLowerCase());
  const suggestions = input.profiles.map((p) => {
    const reasons: string[] = [];
    const missingInfo: string[] = [];
    let score = 40;
    const have = p.skills.map((s) => s.toLowerCase());
    const matched = needed.filter((n) => have.includes(n));
    if (needed.length === 0) missingInfo.push("Task has no recorded skill requirements");
    else if (matched.length === 0) missingInfo.push("No recorded skill match for this task");
    if (matched.length) {
      score += Math.min(45, matched.length * 15);
      reasons.push(`Matches recorded skills: ${matched.join(", ")}`);
    }
    if (p.capacityHoursPerWeek == null) {
      missingInfo.push("No recorded weekly capacity");
    } else {
      const free = p.capacityHoursPerWeek - p.workloadHours;
      const overAllocated = free < 0;
      if (overAllocated) {
        score -= 30;
        reasons.push(
          `Over capacity: ${p.workloadHours}h loaded vs ${p.capacityHoursPerWeek}h capacity`,
        );
      } else {
        const ratio = p.capacityHoursPerWeek === 0 ? 0 : free / p.capacityHoursPerWeek;
        score += Math.round(30 * Math.min(1, Math.max(0, ratio)));
        reasons.push(
          `Load ${p.workloadHours}h of ${p.capacityHoursPerWeek}h recorded capacity (${Math.round(free)}h free)`,
        );
      }
      if (p.unavailableDays.length)
        reasons.push(`Has ${p.unavailableDays.length} recorded unavailable day(s)`);
      return {
        userId: p.userId,
        score,
        reasons,
        missingInfo,
        overAllocated,
      } as AssignmentSuggestion;
    }
    reasons.push(`Current recorded load: ${p.workloadHours}h`);
    return {
      userId: p.userId,
      score,
      reasons,
      missingInfo,
      overAllocated: false,
    } as AssignmentSuggestion;
  });
  return suggestions.sort((a, b) => b.score - a.score || a.userId.localeCompare(b.userId));
}

// --- Backlog & Definition of Ready (3.10.12) ----------------------------------
export interface ReadinessTaskInput {
  description: string | null;
  acceptanceCriteria: string[];
  priority: string;
  estimateValue: number | null;
  assigneeId: string | null;
}

export interface ReadinessResult {
  ready: boolean;
  unmet: string[];
  checks: { key: string; label: string; met: boolean }[];
}

/**
 * Definition of Ready (blueprint 3.10.12): clear description, acceptance
 * criteria, priority, dependencies identified, estimate-or-exception,
 * owner-or-assignment-plan. Pure — the caller supplies reviewed inputs.
 */
export function checkDefinitionOfReady(
  task: ReadinessTaskInput,
  opts: {
    dependenciesIdentified?: boolean;
    estimateException?: boolean;
    hasAssignmentPlan?: boolean;
  } = {},
): ReadinessResult {
  const checks = [
    {
      key: "description",
      label: "Clear description",
      met: !!task.description?.trim(),
    },
    {
      key: "criteria",
      label: "Acceptance criteria",
      met: task.acceptanceCriteria.some((c) => c.trim()),
    },
    {
      key: "priority",
      label: "Priority set",
      met: !!task.priority?.trim(),
    },
    {
      key: "dependencies",
      label: "Dependencies identified",
      met: opts.dependenciesIdentified ?? true,
    },
    {
      key: "estimate",
      label: "Estimate or exception",
      met: task.estimateValue != null || !!opts.estimateException,
    },
    {
      key: "owner",
      label: "Owner or assignment plan",
      met: !!task.assigneeId || !!opts.hasAssignmentPlan,
    },
  ];
  const unmet = checks.filter((c) => !c.met).map((c) => c.label);
  return { ready: unmet.length === 0, unmet, checks };
}

/** Normalized-title duplicate clusters (surfaced, never auto-merged). */
export function findDuplicateClusters(
  tasks: { id: string; title: string }[],
): { normalizedTitle: string; taskIds: string[] }[] {
  const byTitle = new Map<string, string[]>();
  for (const t of tasks) {
    const key = normalizeTaskTitle(t.title);
    const list = byTitle.get(key) ?? [];
    list.push(t.id);
    byTitle.set(key, list);
  }
  return [...byTitle.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([normalizedTitle, taskIds]) => ({ normalizedTitle, taskIds }))
    .sort((a, b) => a.normalizedTitle.localeCompare(b.normalizedTitle));
}

// --- Service contract (3.10.1.2 domain boundary) ----------------------------
// Execution Studio task domain owns lifecycle/hierarchy/assignment/
// verification; other domains integrate through these operations only.
export interface TaskServiceContract {
  createTask(projectId: string, actorId: string, input: CreateTaskRequest): Promise<TaskDto>;
  getTask(taskId: string): Promise<TaskDto | null>;
  updateTask(taskId: string, actorId: string, input: UpdateTaskRequest): Promise<TaskDto>;
  transitionTask(taskId: string, actorId: string, input: TransitionTaskRequest): Promise<TaskDto>;
  archiveTask(taskId: string, actorId: string): Promise<TaskDto>;
  getTaskHistory(taskId: string): Promise<TaskActivityDto[]>;
  getTaskDependencies(taskId: string): Promise<TaskDependencyDto[]>;
}

// --- Sprints (3.10.13: optional iterative delivery) ------------------------
// Sprints are purely optional: tasks with sprintId null simply never enter
// sprint flow (Kanban continuous flow / simple task execution keep working).
export const SPRINT_STATUS_VALUES = ["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"] as const;
export type SprintStatus = (typeof SPRINT_STATUS_VALUES)[number];

export const sprintDtoSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  workspaceId: z.string(),
  name: z.string(),
  goal: z.string().nullable(),
  status: z.enum(SPRINT_STATUS_VALUES),
  startDate: z.string(),
  endDate: z.string(),
  capacityHours: z.number().nullable(),
  retrospective: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SprintDto = z.infer<typeof sprintDtoSchema>;

export const sprintSummaryDtoSchema = z.object({
  sprint: sprintDtoSchema,
  totalTasks: z.number(),
  doneTasks: z.number(),
  cancelledTasks: z.number(),
  committedHours: z.number(),
  completedHours: z.number(),
  progress: z.number(),
});
export type SprintSummaryDto = z.infer<typeof sprintSummaryDtoSchema>;

const sprintDatesRefine = (v: { startDate: string; endDate: string }) =>
  new Date(v.endDate).getTime() >= new Date(v.startDate).getTime();

export const createSprintRequestSchema = z
  .object({
    name: z.string().min(1).max(200),
    goal: z.string().max(5000).optional(),
    startDate: z.string().datetime(),
    endDate: z.string().datetime(),
    capacityHours: z.number().positive().max(100000).optional(),
  })
  .refine(sprintDatesRefine, {
    message: "endDate must be on or after startDate",
    path: ["endDate"],
  });
export type CreateSprintRequest = z.infer<typeof createSprintRequestSchema>;

export const updateSprintRequestSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    goal: z.string().max(5000).nullable().optional(),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
    capacityHours: z.number().positive().max(100000).nullable().optional(),
  })
  .refine(
    (v) =>
      v.startDate === undefined ||
      v.endDate === undefined ||
      sprintDatesRefine(v as { startDate: string; endDate: string }),
    {
      message: "endDate must be on or after startDate",
      path: ["endDate"],
    },
  );
export type UpdateSprintRequest = z.infer<typeof updateSprintRequestSchema>;

export const completeSprintRequestSchema = z.object({
  retrospective: z.string().max(10000).optional(),
});
export type CompleteSprintRequest = z.infer<typeof completeSprintRequestSchema>;

export const addSprintTasksRequestSchema = z.object({
  taskIds: z.array(z.string().min(1)).min(1).max(100),
});
export type AddSprintTasksRequest = z.infer<typeof addSprintTasksRequestSchema>;

export interface SprintSummaryTaskInput {
  status: TaskStatus;
  estimateValue: number | null;
  estimateUnit: EstimateUnit;
}

/** Deterministic sprint progress/capacity math (pure). Cancelled tasks are
 *  excluded from committed hours and from the progress denominator. */
export function computeSprintSummary(tasks: SprintSummaryTaskInput[]): {
  totalTasks: number;
  doneTasks: number;
  cancelledTasks: number;
  committedHours: number;
  completedHours: number;
  progress: number;
} {
  let doneTasks = 0;
  let cancelledTasks = 0;
  let committedHours = 0;
  let completedHours = 0;
  for (const t of tasks) {
    if (t.status === "CANCELLED") {
      cancelledTasks += 1;
      continue;
    }
    const h = estimateHours(t.estimateValue, t.estimateUnit);
    committedHours += h;
    if (t.status === "DONE") {
      doneTasks += 1;
      completedHours += h;
    }
  }
  const denominator = tasks.length - cancelledTasks;
  return {
    totalTasks: tasks.length,
    doneTasks,
    cancelledTasks,
    committedHours,
    completedHours,
    progress: denominator > 0 ? doneTasks / denominator : 0,
  };
}

/** On sprint completion/cancellation: DONE/CANCELLED tasks keep their
 *  sprintId as history; everything else carries over to the backlog. */
export function partitionCarryover(tasks: { id: string; status: TaskStatus }[]): {
  carryoverIds: string[];
  retainedIds: string[];
} {
  const carryoverIds: string[] = [];
  const retainedIds: string[] = [];
  for (const t of tasks) {
    if (t.status === "DONE" || t.status === "CANCELLED") retainedIds.push(t.id);
    else carryoverIds.push(t.id);
  }
  return { carryoverIds, retainedIds };
}

// --- Execution view projections (3.10.14: one canonical task model) --------
export interface TaskFilterInput {
  id: string;
  title: string;
  status: TaskStatus;
  assigneeId: string | null;
  sprintId?: string | null;
  parentId?: string | null;
}

export interface TaskViewFilters {
  statuses?: TaskStatus[];
  assigneeId?: string | null;
  sprintId?: string | null;
  epicId?: string | null;
  search?: string;
}

/** Shared filter applied identically by List/Kanban/Calendar/Timeline/
 *  Sprint Board/My Tasks. epicId matches the epic itself plus direct
 *  children. */
export function filterTasks<T extends TaskFilterInput>(tasks: T[], f: TaskViewFilters): T[] {
  const q = f.search?.trim().toLowerCase();
  return tasks.filter((t) => {
    if (f.statuses && f.statuses.length > 0 && !f.statuses.includes(t.status)) return false;
    if (f.assigneeId !== undefined && f.assigneeId !== null && t.assigneeId !== f.assigneeId)
      return false;
    if (f.sprintId !== undefined && f.sprintId !== null && (t.sprintId ?? null) !== f.sprintId)
      return false;
    if (f.epicId && t.id !== f.epicId && (t.parentId ?? null) !== f.epicId) return false;
    if (q && !t.title.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Calendar projection: tasks bucketed by due-date day (YYYY-MM-DD);
 *  dateless tasks land in the undated bucket, never dropped. */
export function groupTasksByDueDate<T extends { dueDate: string | null }>(
  tasks: T[],
): { byDate: Map<string, T[]>; undated: T[] } {
  const byDate = new Map<string, T[]>();
  const undated: T[] = [];
  for (const t of tasks) {
    if (!t.dueDate) {
      undated.push(t);
      continue;
    }
    const day = t.dueDate.slice(0, 10);
    const list = byDate.get(day) ?? [];
    list.push(t);
    byDate.set(day, list);
  }
  return { byDate, undated };
}

/** Timeline projection for one task: a span when both dates exist, a
 *  due-only marker when only dueDate is set, none when undated. */
export function taskTimelineRange(task: { startDate?: string | null; dueDate: string | null }): {
  start: string | null;
  end: string | null;
  kind: "span" | "due-only" | "none";
} {
  const { startDate, dueDate } = task;
  if (startDate && dueDate) {
    return startDate <= dueDate
      ? { start: startDate, end: dueDate, kind: "span" }
      : { start: dueDate, end: startDate, kind: "span" };
  }
  if (dueDate) return { start: dueDate, end: dueDate, kind: "due-only" };
  if (startDate) return { start: startDate, end: startDate, kind: "due-only" };
  return { start: null, end: null, kind: "none" };
}
