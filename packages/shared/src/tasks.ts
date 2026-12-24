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

// --- Progress & delivery intelligence (3.10.16) -----------------------------
// Deterministic only. Snapshot counts use current statuses; flow metrics
// (throughput, cycle/lead time, burndown) derive from recorded status
// activities, whose payload is { status, reason } in afterJson.
export interface ProgressTaskInput {
  id: string;
  kind: TaskKind;
  status: TaskStatus;
  estimateValue: number | null;
  estimateUnit: EstimateUnit;
  parentId: string | null;
  sprintId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProgressActivityInput {
  taskId: string;
  action: string;
  afterJson: string | null;
  createdAt: string;
}

export const progressDashboardSchema = z.object({
  totalTasks: z.number(),
  cancelledTasks: z.number(),
  doneTasks: z.number(),
  remainingTasks: z.number(),
  blockedTasks: z.number(),
  wipTasks: z.number(),
  completionRate: z.number(),
  weightedCompletionRate: z.number(),
  throughputPerWeek: z.number(),
  throughputByWeek: z.array(z.object({ weekStart: z.string(), count: z.number() })),
  avgCycleHours: z.number().nullable(),
  avgLeadHours: z.number().nullable(),
  estimatedHours: z.number(),
  actualCycleHours: z.number(),
  sprintProgress: z.array(
    z.object({
      sprintId: z.string(),
      totalTasks: z.number(),
      doneTasks: z.number(),
      progress: z.number(),
    }),
  ),
  epicProgress: z.array(
    z.object({ epicId: z.string(), total: z.number(), done: z.number(), percent: z.number() }),
  ),
  limitations: z.array(z.string()),
});
export type ProgressDashboard = z.infer<typeof progressDashboardSchema>;

function progressAfterStatus(a: ProgressActivityInput): string | null {
  if (!a.afterJson) return null;
  try {
    const v = JSON.parse(a.afterJson) as unknown;
    if (v != null && typeof v === "object" && "status" in v) {
      const s = (v as Record<string, unknown>).status;
      return typeof s === "string" ? s : null;
    }
  } catch {
    return null;
  }
  return null;
}

function mondayWeekStart(iso: string): string {
  const d = new Date(iso);
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

const HOUR_MS = 3_600_000;

export function computeProgressDashboard(
  tasks: ProgressTaskInput[],
  activities: ProgressActivityInput[],
  opts: { from?: string; to?: string } = {},
): ProgressDashboard {
  const fromMs = opts.from ? Date.parse(opts.from) : Number.NEGATIVE_INFINITY;
  const toMs = opts.to ? Date.parse(opts.to) : Number.POSITIVE_INFINITY;
  const inWindow = (iso: string) => {
    const t = Date.parse(iso);
    return t >= fromMs && t <= toMs;
  };

  const cancelledTasks = tasks.filter((t) => t.status === "CANCELLED").length;
  const included = tasks.filter((t) => t.status !== "CANCELLED");
  const doneTasks = included.filter((t) => t.status === "DONE").length;
  const denominator = included.length;
  const completionRate = denominator > 0 ? doneTasks / denominator : 0;

  let weightedDone = 0;
  let weightedTotal = 0;
  let estimatedHours = 0;
  let unestimatedIncluded = 0;
  for (const t of included) {
    const h = estimateHours(t.estimateValue, t.estimateUnit);
    if (t.estimateValue == null) unestimatedIncluded += 1;
    weightedTotal += h;
    estimatedHours += h;
    if (t.status === "DONE") weightedDone += h;
  }
  const weightedCompletionRate = weightedTotal > 0 ? weightedDone / weightedTotal : 0;

  // Per-task status events (in window), chronological.
  const eventsByTask = new Map<string, { status: string; at: number }[]>();
  for (const a of activities) {
    if (!inWindow(a.createdAt)) continue;
    const status = progressAfterStatus(a);
    if (!status) continue;
    const list = eventsByTask.get(a.taskId) ?? [];
    list.push({ status, at: Date.parse(a.createdAt) });
    eventsByTask.set(a.taskId, list);
  }
  for (const list of eventsByTask.values()) list.sort((x, y) => x.at - y.at);

  const doneEvents: { taskId: string; atMs: number; iso: string }[] = [];
  for (const a of activities) {
    if (!inWindow(a.createdAt)) continue;
    if (progressAfterStatus(a) === "DONE") {
      doneEvents.push({ taskId: a.taskId, atMs: Date.parse(a.createdAt), iso: a.createdAt });
    }
  }
  const weekCounts = new Map<string, number>();
  for (const e of doneEvents) {
    const w = mondayWeekStart(e.iso);
    weekCounts.set(w, (weekCounts.get(w) ?? 0) + 1);
  }
  const throughputByWeek = [...weekCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, count]) => ({ weekStart, count }));
  let weeksSpan = 1;
  if (opts.from && opts.to) {
    weeksSpan = Math.max(1, Math.ceil((toMs - fromMs) / (7 * 24 * HOUR_MS)));
  } else if (throughputByWeek.length > 0) {
    const first = Date.parse(throughputByWeek[0]!.weekStart);
    const last = Date.parse(throughputByWeek[throughputByWeek.length - 1]!.weekStart);
    weeksSpan = Math.max(1, Math.round((last - first) / (7 * 24 * HOUR_MS)) + 1);
  }
  const throughputPerWeek = doneEvents.length / weeksSpan;

  let cycleSum = 0;
  let cycleCount = 0;
  let leadSum = 0;
  let leadCount = 0;
  const createdById = new Map(tasks.map((t) => [t.id, Date.parse(t.createdAt)]));
  for (const [taskId, events] of eventsByTask) {
    const firstWip = events.find((e) => e.status === "IN_PROGRESS");
    const firstDone = events.find((e) => e.status === "DONE");
    if (firstWip && firstDone && firstDone.at >= firstWip.at) {
      cycleSum += (firstDone.at - firstWip.at) / HOUR_MS;
      cycleCount += 1;
    }
    if (firstDone) {
      const created = createdById.get(taskId);
      if (created != null && firstDone.at >= created) {
        leadSum += (firstDone.at - created) / HOUR_MS;
        leadCount += 1;
      }
    }
  }

  const sprintGroups = new Map<string, ProgressTaskInput[]>();
  for (const t of tasks) {
    if (!t.sprintId) continue;
    const list = sprintGroups.get(t.sprintId) ?? [];
    list.push(t);
    sprintGroups.set(t.sprintId, list);
  }
  const sprintProgress = [...sprintGroups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sprintId, group]) => {
      const s = computeSprintSummary(group);
      return { sprintId, totalTasks: s.totalTasks, doneTasks: s.doneTasks, progress: s.progress };
    });

  const hierarchyTasks = tasks.map((t) => ({
    id: t.id,
    kind: t.kind,
    parentId: t.parentId,
    status: t.status,
  }));
  const epicProgress = tasks
    .filter((t) => t.kind === "EPIC")
    .map((t) => {
      const r = computeRollup(hierarchyTasks, t.id);
      return { epicId: t.id, total: r.total, done: r.done, percent: r.percent };
    })
    .sort((a, b) => a.epicId.localeCompare(b.epicId));

  const limitations: string[] = [];
  if (cancelledTasks > 0) {
    limitations.push(
      `${cancelledTasks} cancelled task(s) are excluded from completion denominators.`,
    );
  }
  if (unestimatedIncluded > 0) {
    limitations.push(
      `${unestimatedIncluded} included task(s) have no estimate and are excluded from the weighted rate and estimated hours.`,
    );
  }
  const doneWithoutCycle = doneTasks - cycleCount;
  if (doneWithoutCycle > 0) {
    limitations.push(
      `${doneWithoutCycle} completed task(s) have no recorded IN_PROGRESS→DONE span and are excluded from cycle-time averages.`,
    );
  }
  if (denominator === 0) limitations.push("No included tasks in scope.");

  return {
    totalTasks: tasks.length,
    cancelledTasks,
    doneTasks,
    remainingTasks: denominator - doneTasks,
    blockedTasks: tasks.filter((t) => t.status === "BLOCKED").length,
    wipTasks: tasks.filter((t) => t.status === "IN_PROGRESS").length,
    completionRate,
    weightedCompletionRate,
    throughputPerWeek,
    throughputByWeek,
    avgCycleHours: cycleCount > 0 ? cycleSum / cycleCount : null,
    avgLeadHours: leadCount > 0 ? leadSum / leadCount : null,
    estimatedHours,
    actualCycleHours: cycleSum,
    sprintProgress,
    epicProgress,
    limitations,
  };
}

export const sprintBurndownSchema = z.object({
  sprintId: z.string(),
  series: z.array(
    z.object({ date: z.string(), remaining: z.number(), remainingHours: z.number() }),
  ),
});
export type SprintBurndown = z.infer<typeof sprintBurndownSchema>;

/** Remaining-work series per day over the sprint window, reconstructed from
 *  creation + DONE/CANCELLED status activities (deterministic). */
export function computeSprintBurndown(
  sprintId: string,
  startDateIso: string,
  endDateIso: string,
  tasks: ProgressTaskInput[],
  activities: ProgressActivityInput[],
): SprintBurndown {
  const firstDoneAt = new Map<string, number>();
  const firstCancelledAt = new Map<string, number>();
  for (const a of activities) {
    const s = progressAfterStatus(a);
    const at = Date.parse(a.createdAt);
    if (s === "DONE" && !firstDoneAt.has(a.taskId)) firstDoneAt.set(a.taskId, at);
    if (s === "CANCELLED" && !firstCancelledAt.has(a.taskId)) firstCancelledAt.set(a.taskId, at);
  }
  const series: SprintBurndown["series"] = [];
  const startMs = Date.parse(startDateIso.slice(0, 10) + "T00:00:00.000Z");
  const endMs = Date.parse(endDateIso.slice(0, 10) + "T23:59:59.999Z");
  for (let dayMs = startMs; dayMs <= endMs && series.length < 366; dayMs += 24 * HOUR_MS) {
    let remaining = 0;
    let remainingHours = 0;
    for (const t of tasks) {
      if (Date.parse(t.createdAt) > dayMs) continue;
      const doneAt = firstDoneAt.get(t.id);
      if (doneAt != null && doneAt <= dayMs) continue;
      const cancelledAt = firstCancelledAt.get(t.id);
      if (cancelledAt != null && cancelledAt <= dayMs) continue;
      remaining += 1;
      remainingHours += estimateHours(t.estimateValue, t.estimateUnit);
    }
    series.push({ date: new Date(dayMs).toISOString().slice(0, 10), remaining, remainingHours });
  }
  return { sprintId, series };
}

// ---------------------------------------------------------------------------
// Stage 3.10.17: Blocker & Risk Intelligence (deterministic detection)
// ---------------------------------------------------------------------------

export const RISK_SEVERITY_VALUES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type TaskRiskSeverity = (typeof RISK_SEVERITY_VALUES)[number];

/** A BLOCKED task only becomes a blocked-dependency risk at/after this many days blocked. */
export const RISK_BLOCKED_MIN_DAYS = 2;
/** IN_PROGRESS tasks with no activity for this many days are stale. */
export const RISK_STALE_WIP_DAYS = 14;

export interface RiskTaskInput {
  id: string;
  key: string;
  kind: TaskKind;
  status: TaskStatus;
  priority: TaskPriority;
  estimateValue: number | null;
  estimateUnit: EstimateUnit;
  assigneeId: string | null;
  parentId: string | null;
  sprintId: string | null;
  dueDate: string | null;
  acceptanceCriteria: string[];
  updatedAt: string;
}

export interface RiskProfileInput {
  userId: string;
  capacityHours: number | null;
}

export interface RiskSprintInput {
  id: string;
  name: string;
  capacityHours: number | null;
}

export interface DetectedRisk {
  riskKey: string;
  category: string;
  severity: TaskRiskSeverity;
  title: string;
  explanation: string;
  mitigation: string;
  impactedTaskIds: string[];
}

export const taskRiskStateStatusSchema = z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]);
export type TaskRiskStateStatus = z.infer<typeof taskRiskStateStatusSchema>;

export const taskRiskDtoSchema = z.object({
  riskKey: z.string(),
  category: z.string(),
  severity: z.enum(RISK_SEVERITY_VALUES),
  title: z.string(),
  explanation: z.string(),
  mitigation: z.string(),
  impactedTaskIds: z.array(z.string()),
  ownerId: z.string().nullable(),
  status: taskRiskStateStatusSchema,
  note: z.string().nullable(),
});
export type TaskRiskDto = z.infer<typeof taskRiskDtoSchema>;

export const updateTaskRiskRequestSchema = z.object({
  ownerId: z.string().min(1).nullable().optional(),
  status: taskRiskStateStatusSchema.optional(),
  note: z.string().max(2000).nullable().optional(),
});
export type UpdateTaskRiskRequest = z.infer<typeof updateTaskRiskRequestSchema>;

const RISK_SEVERITY_ORDER: Record<TaskRiskSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export function detectRisks(
  tasks: RiskTaskInput[],
  edges: DependencyEdge[],
  activities: ProgressActivityInput[],
  profiles: RiskProfileInput[],
  sprints: RiskSprintInput[],
  nowIso: string,
): DetectedRisk[] {
  const nowMs = Date.parse(nowIso);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const risks: DetectedRisk[] = [];

  // Status events per task, chronological, for blocked-duration + staleness.
  const eventsByTask = new Map<string, { status: string; at: number }[]>();
  const lastActivityAt = new Map<string, number>();
  for (const a of activities) {
    const at = Date.parse(a.createdAt);
    const prev = lastActivityAt.get(a.taskId);
    if (prev == null || at > prev) lastActivityAt.set(a.taskId, at);
    const status = progressAfterStatus(a);
    if (!status) continue;
    const list = eventsByTask.get(a.taskId) ?? [];
    list.push({ status, at });
    eventsByTask.set(a.taskId, list);
  }
  for (const list of eventsByTask.values()) list.sort((x, y) => x.at - y.at);

  function blockedDays(task: RiskTaskInput): number | null {
    if (task.status !== "BLOCKED") return null;
    const evs = eventsByTask.get(task.id) ?? [];
    let since: number | null = null;
    for (let i = evs.length - 1; i >= 0; i -= 1) {
      if (evs[i]!.status === "BLOCKED") since = evs[i]!.at;
      else break;
    }
    if (since == null) return null;
    return (nowMs - since) / (24 * HOUR_MS);
  }

  const active = (t: RiskTaskInput) => t.status !== "DONE" && t.status !== "CANCELLED";

  // 1) Blocked dependencies: one risk per long-blocked task, downstream impacted.
  for (const t of tasks) {
    const days = blockedDays(t);
    if (days == null || days < RISK_BLOCKED_MIN_DAYS) continue;
    const downstream = downstreamImpact(edges, t.id).filter((id) => {
      const d = byId.get(id);
      return d != null && active(d);
    });
    const impacted = downstream.length > 0 ? downstream : [t.id];
    const wholeDays = Math.floor(days);
    risks.push({
      riskKey: `blocked-dependency:${t.id}`,
      category: "blocked-dependency",
      severity: days >= 7 ? "CRITICAL" : days >= 4 ? "HIGH" : "MEDIUM",
      title: `Blocked dependency: ${t.key}`,
      explanation: `${t.key} has been blocked for ${wholeDays} day(s) with ${downstream.length} downstream task(s) waiting on it.`,
      mitigation: "Escalate the blocker, split the waiting work, or re-sequence dependents.",
      impactedTaskIds: impacted,
    });
  }

  // 2) Overloaded assignees: READY+IN_PROGRESS workload above weekly capacity.
  for (const profile of profiles) {
    if (profile.capacityHours == null || profile.capacityHours <= 0) continue;
    const workload = computeWorkloadHours(tasks, profile.userId);
    if (workload <= profile.capacityHours) continue;
    const impacted = tasks
      .filter(
        (t) =>
          t.assigneeId === profile.userId && (t.status === "READY" || t.status === "IN_PROGRESS"),
      )
      .map((t) => t.id);
    risks.push({
      riskKey: `overloaded-assignee:${profile.userId}`,
      category: "overloaded-assignee",
      severity: workload > profile.capacityHours * 1.5 ? "HIGH" : "MEDIUM",
      title: "Assignee overloaded",
      explanation: `Assignee carries ${workload}h of READY/WIP work against a ${profile.capacityHours}h capacity.`,
      mitigation: "Reassign work, defer lower-priority items, or raise capacity explicitly.",
      impactedTaskIds: impacted,
    });
  }

  const readyPlus = (t: RiskTaskInput) =>
    t.status === "READY" ||
    t.status === "IN_PROGRESS" ||
    t.status === "IN_REVIEW" ||
    t.status === "BLOCKED";

  for (const t of tasks) {
    if (!active(t)) continue;
    const highPriority = t.priority === "HIGH" || t.priority === "CRITICAL";
    // 3) Unestimated READY/WIP.
    if ((t.status === "READY" || t.status === "IN_PROGRESS") && t.estimateValue == null) {
      risks.push({
        riskKey: `unestimated:${t.id}`,
        category: "unestimated",
        severity: highPriority ? "HIGH" : "MEDIUM",
        title: `Unestimated: ${t.key}`,
        explanation: `${t.key} is ${t.status} without an estimate, so capacity planning cannot see it.`,
        mitigation: "Estimate the task or record an explicit estimate exception.",
        impactedTaskIds: [t.id],
      });
    }
    // 4) Missing acceptance criteria at READY+.
    if (readyPlus(t) && t.acceptanceCriteria.filter((c) => c.trim()).length === 0) {
      risks.push({
        riskKey: `missing-criteria:${t.id}`,
        category: "missing-criteria",
        severity: "MEDIUM",
        title: `Missing acceptance criteria: ${t.key}`,
        explanation: `${t.key} is ${t.status} but has no acceptance criteria to verify against.`,
        mitigation: "Add verifiable acceptance criteria before further progress.",
        impactedTaskIds: [t.id],
      });
    }
    // 5) Overdue.
    if (t.dueDate != null && Date.parse(t.dueDate) < nowMs) {
      risks.push({
        riskKey: `overdue:${t.id}`,
        category: "overdue",
        severity: highPriority ? "HIGH" : "MEDIUM",
        title: `Overdue: ${t.key}`,
        explanation: `${t.key} was due ${t.dueDate.slice(0, 10)} and is still ${t.status}.`,
        mitigation: "Finish, re-plan the date with stakeholders, or descope.",
        impactedTaskIds: [t.id],
      });
    }
    // 6) Stale WIP.
    if (t.status === "IN_PROGRESS") {
      const last = lastActivityAt.get(t.id) ?? Date.parse(t.updatedAt);
      const idleDays = (nowMs - last) / (24 * HOUR_MS);
      if (idleDays > RISK_STALE_WIP_DAYS) {
        risks.push({
          riskKey: `stale-wip:${t.id}`,
          category: "stale-wip",
          severity: "MEDIUM",
          title: `Stale work in progress: ${t.key}`,
          explanation: `${t.key} has had no activity for ${Math.floor(idleDays)} day(s).`,
          mitigation: "Resume work, split it, or move it back to READY.",
          impactedTaskIds: [t.id],
        });
      }
    }
    // 7) Unassigned HIGH/CRITICAL.
    if (
      highPriority &&
      (t.status === "READY" || t.status === "IN_PROGRESS") &&
      t.assigneeId == null
    ) {
      risks.push({
        riskKey: `unassigned:${t.id}`,
        category: "unassigned",
        severity: "HIGH",
        title: `Unassigned high-priority task: ${t.key}`,
        explanation: `${t.key} is ${t.priority} and ${t.status} but has no assignee.`,
        mitigation: "Assign an owner before pulling it into active work.",
        impactedTaskIds: [t.id],
      });
    }
  }

  // 8) Sprint overcommitment.
  for (const sprint of sprints) {
    if (sprint.capacityHours == null || sprint.capacityHours <= 0) continue;
    const sprintTasks = tasks.filter((t) => t.sprintId === sprint.id && t.status !== "CANCELLED");
    const committed = sprintTasks.reduce(
      (sum, t) => sum + estimateHours(t.estimateValue, t.estimateUnit),
      0,
    );
    if (committed <= sprint.capacityHours) continue;
    risks.push({
      riskKey: `sprint-overcommit:${sprint.id}`,
      category: "sprint-overcommitment",
      severity: committed > sprint.capacityHours * 1.25 ? "HIGH" : "MEDIUM",
      title: `Sprint overcommitted: ${sprint.name}`,
      explanation: `Sprint "${sprint.name}" commits ${committed}h against a ${sprint.capacityHours}h capacity.`,
      mitigation: "Move work to backlog or increase capacity deliberately.",
      impactedTaskIds: sprintTasks.map((t) => t.id),
    });
  }

  // 9) Epic dependency risk: a long-blocked leaf undermines its epic.
  const childrenByParent = new Map<string, RiskTaskInput[]>();
  for (const t of tasks) {
    if (t.parentId == null) continue;
    const list = childrenByParent.get(t.parentId) ?? [];
    list.push(t);
    childrenByParent.set(t.parentId, list);
  }
  function descendants(rootId: string): RiskTaskInput[] {
    const out: RiskTaskInput[] = [];
    const queue = [rootId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const child of childrenByParent.get(cur) ?? []) {
        out.push(child);
        queue.push(child.id);
      }
    }
    return out;
  }
  for (const t of tasks) {
    if (t.kind !== "EPIC") continue;
    const blockedLeaves = descendants(t.id).filter((d) => {
      const days = blockedDays(d);
      return days != null && days >= RISK_BLOCKED_MIN_DAYS;
    });
    if (blockedLeaves.length === 0) continue;
    const worst = Math.max(...blockedLeaves.map((d) => blockedDays(d) ?? 0));
    risks.push({
      riskKey: `epic-dependency:${t.id}`,
      category: "epic-dependency",
      severity: worst >= 4 ? "HIGH" : "MEDIUM",
      title: `Epic at risk from blocked work: ${t.key}`,
      explanation: `${blockedLeaves.length} task(s) under ${t.key} have been blocked for ${Math.floor(worst)}+ day(s).`,
      mitigation: "Unblock the leaf tasks or trim epic scope to match reality.",
      impactedTaskIds: blockedLeaves.map((d) => d.id),
    });
  }

  risks.sort(
    (a, b) =>
      RISK_SEVERITY_ORDER[a.severity] - RISK_SEVERITY_ORDER[b.severity] ||
      a.riskKey.localeCompare(b.riskKey),
  );
  return risks;
}

// ---------------------------------------------------------------------------
// Stage 3.10.18: Product Brain traceability (lean links, read-only)
// ---------------------------------------------------------------------------

export const taskTraceSchema = z.object({
  taskId: z.string(),
  taskKey: z.string(),
  title: z.string(),
  status: z.enum(TASK_STATUS_VALUES),
  requirement: z.object({ id: z.string(), title: z.string(), statement: z.string() }).nullable(),
  decision: z
    .object({
      id: z.string(),
      title: z.string(),
      question: z.string(),
      choice: z.string(),
      rationale: z.string().nullable(),
    })
    .nullable(),
  milestone: z
    .object({
      id: z.string(),
      title: z.string(),
      progress: z.number(),
      totalTasks: z.number(),
      doneTasks: z.number(),
    })
    .nullable(),
  roadmapItem: z.object({ id: z.string(), title: z.string() }).nullable(),
  verifications: z.object({
    total: z.number(),
    passed: z.number(),
    pending: z.number(),
    failed: z.number(),
  }),
  downstream: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      status: z.enum(TASK_STATUS_VALUES),
    }),
  ),
  rationale: z.string().nullable(),
});
export type TaskTrace = z.infer<typeof taskTraceSchema>;

// ---------------------------------------------------------------------------
// Stage 3.10.19: Living Tasks — requirement change impact analysis (pure)
// ---------------------------------------------------------------------------

export interface ImpactTaskInput {
  id: string;
  key: string;
  kind: TaskKind;
  title: string;
  description: string | null;
  parentId: string | null;
  sprintId: string | null;
  sourceLinks: { kind: string; id: string }[];
}

export const proposedTaskChangeSchema = z.object({
  changeId: z.string(),
  taskId: z.string(),
  taskKey: z.string(),
  field: z.enum(["title", "description"]),
  before: z.string(),
  after: z.string(),
  rationale: z.string(),
  confidence: z.number(),
  tier: z.enum(["direct", "possible"]),
  matchedTerms: z.array(z.string()),
  inActiveSprint: z.boolean(),
});
export type ProposedTaskChange = z.infer<typeof proposedTaskChangeSchema>;

export const requirementChangeReportSchema = z.object({
  removedTerms: z.array(z.string()),
  addedTerms: z.array(z.string()),
  directTaskIds: z.array(z.string()),
  possibleTaskIds: z.array(z.string()),
  proposedChanges: z.array(proposedTaskChangeSchema),
  consequences: z.object({
    activeSprintTaskIds: z.array(z.string()),
    milestoneIds: z.array(z.string()),
    warnings: z.array(z.string()),
  }),
});
export type RequirementChangeReport = z.infer<typeof requirementChangeReportSchema>;

export const taskChangeImpactDtoSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  requirementEntityId: z.string(),
  beforeText: z.string(),
  afterText: z.string(),
  status: z.enum(["PENDING", "APPLIED", "REJECTED"]),
  report: requirementChangeReportSchema,
  decidedById: z.string().nullable(),
  decidedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type TaskChangeImpactDto = z.infer<typeof taskChangeImpactDtoSchema>;

export const analyzeImpactRequestSchema = z.object({
  requirementId: z.string().min(1),
  beforeText: z.string().min(1).max(10000),
  afterText: z.string().min(1).max(10000),
});
export type AnalyzeImpactRequest = z.infer<typeof analyzeImpactRequestSchema>;

export const approveImpactRequestSchema = z.object({
  changeIds: z.array(z.string().min(1)).max(200),
});
export type ApproveImpactRequest = z.infer<typeof approveImpactRequestSchema>;

const IMPACT_STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "that",
  "this",
  "from",
  "are",
  "can",
  "users",
  "user",
  "should",
  "must",
  "will",
  "have",
  "has",
  "into",
  "than",
  "then",
  "them",
  "they",
]);

function tokenizeImpactText(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (raw.length >= 3 && !IMPACT_STOPWORDS.has(raw)) tokens.add(raw);
  }
  return tokens;
}

function replaceTerm(text: string, term: string, replacement: string): string {
  const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
  return text.replace(pattern, (match) =>
    match.charAt(0) === match.charAt(0).toUpperCase()
      ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
      : replacement,
  );
}

/**
 * Scope-diff a requirement statement change against project tasks.
 * direct = linked to the requirement and mentions a removed term;
 * possible = linked, no removed-term mention, but shares an epic with a direct
 * task or sits in an ACTIVE sprint. ACTIVE-sprint/milestone effects are
 * warnings only — proposals never touch status or sprint membership.
 */
export function analyzeRequirementChange(
  beforeText: string,
  afterText: string,
  requirementId: string,
  tasks: ImpactTaskInput[],
  activeSprintIds: string[],
): RequirementChangeReport {
  const beforeTokens = tokenizeImpactText(beforeText);
  const afterTokens = tokenizeImpactText(afterText);
  const removedTerms = [...beforeTokens].filter((t) => !afterTokens.has(t)).sort();
  const addedTerms = [...afterTokens].filter((t) => !beforeTokens.has(t)).sort();
  const activeSprints = new Set(activeSprintIds);

  const byId = new Map(tasks.map((t) => [t.id, t]));
  const linked = tasks.filter((t) =>
    t.sourceLinks.some((l) => l.kind === "REQUIREMENT" && l.id === requirementId),
  );

  function epicRootId(task: ImpactTaskInput): string | null {
    let cur: ImpactTaskInput | undefined = task;
    const seen = new Set<string>();
    while (cur && cur.parentId && !seen.has(cur.id)) {
      seen.add(cur.id);
      const parent = byId.get(cur.parentId);
      if (!parent) return null;
      if (parent.kind === "EPIC") return parent.id;
      cur = parent;
    }
    return null;
  }

  const direct: { task: ImpactTaskInput; matched: string[] }[] = [];
  for (const t of linked) {
    const haystack = tokenizeImpactText(`${t.title}\n${t.description ?? ""}`);
    const matched = removedTerms.filter((term) => haystack.has(term));
    if (matched.length > 0) direct.push({ task: t, matched });
  }
  const directIds = new Set(direct.map((d) => d.task.id));
  const directEpicRoots = new Set(
    direct.map((d) => epicRootId(d.task)).filter((v): v is string => v != null),
  );

  const possible = linked.filter((t) => {
    if (directIds.has(t.id)) return false;
    const root = epicRootId(t);
    const sameEpic = root != null && directEpicRoots.has(root);
    const inActiveSprint = t.sprintId != null && activeSprints.has(t.sprintId);
    return sameEpic || inActiveSprint;
  });

  const replacement = addedTerms.length > 0 ? addedTerms[0]! : null;
  const proposedChanges: ProposedTaskChange[] = [];
  const warnings: string[] = [];
  const impactedIds: string[] = [...directIds, ...possible.map((t) => t.id)];

  for (const { task, matched } of direct) {
    const inActiveSprint = task.sprintId != null && activeSprints.has(task.sprintId);
    if (inActiveSprint) {
      warnings.push(
        `${task.key} is in an ACTIVE sprint: any approved change is text-only; sprint commitments are never auto-modified or cancelled.`,
      );
    }
    if (replacement == null) continue;
    const fields: { field: "title" | "description"; text: string; base: number }[] = [
      { field: "title", text: task.title, base: 0.8 },
      ...(task.description
        ? [{ field: "description" as const, text: task.description, base: 0.6 }]
        : []),
    ];
    for (const f of fields) {
      const fieldTokens = tokenizeImpactText(f.text);
      const hit = matched.filter((term) => fieldTokens.has(term));
      if (hit.length === 0) continue;
      let after = f.text;
      for (const term of hit) after = replaceTerm(after, term, replacement);
      proposedChanges.push({
        changeId: `${task.id}#${f.field}`,
        taskId: task.id,
        taskKey: task.key,
        field: f.field,
        before: f.text,
        after,
        rationale: `Requirement no longer mentions "${hit.join('", "')}"; replaced with "${replacement}" from the new statement.`,
        confidence: Math.min(0.95, f.base + (hit.length > 1 ? 0.1 : 0)),
        tier: "direct",
        matchedTerms: hit,
        inActiveSprint,
      });
    }
  }

  const milestoneIds = [
    ...new Set(
      tasks
        .filter((t) => impactedIds.includes(t.id))
        .flatMap((t) => t.sourceLinks.filter((l) => l.kind === "MILESTONE").map((l) => l.id)),
    ),
  ].sort();
  if (milestoneIds.length > 0) {
    warnings.push(
      `${impactedIds.length} impacted task(s) are linked to ${milestoneIds.length} milestone(s); milestone scope is not auto-adjusted.`,
    );
  }

  return {
    removedTerms,
    addedTerms,
    directTaskIds: [...directIds].sort(),
    possibleTaskIds: possible.map((t) => t.id).sort(),
    proposedChanges,
    consequences: {
      activeSprintTaskIds: impactedIds
        .filter((id) => {
          const t = byId.get(id);
          return t?.sprintId != null && activeSprints.has(t.sprintId);
        })
        .sort(),
      milestoneIds,
      warnings,
    },
  };
}

// ---------------------------------------------------------------------------
// Stage 3.10.20: Notifications & Reporting (in-app inbox, derived weekly report)
// ---------------------------------------------------------------------------

export const NOTIFICATION_KIND_VALUES = [
  "task.assigned",
  "task.status_changed",
  "comment.mentioned",
  "risk.detected",
  "impact.pending",
  "agent.completed",
  "report.weekly",
  // Stage 3.11.21 decision kinds (append-only).
  "decision.review_requested",
  "decision.commented",
  "decision.mentioned",
  "decision.status_changed",
  "decision.change_impact_ready",
  "decision.change_applied",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KIND_VALUES)[number];

export const notificationDtoSchema = z.object({
  id: z.string(),
  kind: z.enum(NOTIFICATION_KIND_VALUES),
  title: z.string(),
  body: z.string().nullable(),
  entityKind: z.string(),
  entityId: z.string(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type NotificationDto = z.infer<typeof notificationDtoSchema>;

export const notificationListSchema = z.object({
  items: z.array(notificationDtoSchema),
  unreadCount: z.number(),
});
export type NotificationList = z.infer<typeof notificationListSchema>;

/** Per-kind enable map. Missing kind = enabled (default true). */
export type NotificationPrefs = Partial<Record<NotificationKind, boolean>>;

export const notificationPreferencesSchema = z.object({
  prefs: z.record(z.enum(NOTIFICATION_KIND_VALUES), z.boolean()),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const updateNotificationPreferencesRequestSchema = z.object({
  prefs: z.record(z.enum(NOTIFICATION_KIND_VALUES), z.boolean()),
});
export type UpdateNotificationPreferencesRequest = z.infer<
  typeof updateNotificationPreferencesRequestSchema
>;

/** Preference rule: a kind is suppressed only when explicitly set false. */
export function shouldNotify(
  prefs: NotificationPrefs | null | undefined,
  kind: NotificationKind,
): boolean {
  if (!prefs) return true;
  return prefs[kind] !== false;
}

export interface NotificationDigestEntry {
  kind: NotificationKind;
  count: number;
  latestAt: string;
}

/** Group notifications by kind for digest/report rendering. */
export function groupNotificationsByKind(items: NotificationDto[]): NotificationDigestEntry[] {
  const byKind = new Map<NotificationKind, { count: number; latestAt: string }>();
  for (const item of items) {
    const existing = byKind.get(item.kind);
    if (!existing) {
      byKind.set(item.kind, { count: 1, latestAt: item.createdAt });
    } else {
      existing.count += 1;
      if (item.createdAt > existing.latestAt) existing.latestAt = item.createdAt;
    }
  }
  return [...byKind.entries()]
    .map(([kind, v]) => ({ kind, count: v.count, latestAt: v.latestAt }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

export const WEEKLY_REPORT_MARKER = "WEEKLY_REPORT_JSON_REQUEST";

export const weeklyReportSchema = z.object({
  projectId: z.string(),
  generatedAt: z.string(),
  dashboard: progressDashboardSchema,
  risks: z.object({
    total: z.number(),
    bySeverity: z.record(z.string(), z.number()),
    top: z.array(
      z.object({
        riskKey: z.string(),
        title: z.string(),
        severity: z.enum(RISK_SEVERITY_VALUES),
      }),
    ),
  }),
  digest: z.array(
    z.object({
      kind: z.enum(NOTIFICATION_KIND_VALUES),
      count: z.number(),
      latestAt: z.string(),
    }),
  ),
  summary: z.string(),
  bullets: z.array(z.string()),
});
export type WeeklyReport = z.infer<typeof weeklyReportSchema>;

// ---------------------------------------------------------------------------
// Stage 3.10.21: Collaboration — threaded comments, mentions, attachments,
// bulk edit, saved filters, AI task brief
// ---------------------------------------------------------------------------

export const createTaskCommentRequestSchema = z.object({
  body: z.string().min(1).max(10000),
  parentId: z.string().min(1).optional(),
});
export type CreateTaskCommentRequest = z.infer<typeof createTaskCommentRequestSchema>;

/** Extract @mention candidate ids (6+ word chars) in first-appearance order. */
export function parseMentions(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const match of text.matchAll(/@([A-Za-z0-9_-]{6,})/g)) {
    const id = match[1]!;
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export interface CommentThread {
  comment: TaskCommentDto;
  replies: TaskCommentDto[];
}

/** Assemble flat comments into root threads (deeper replies flatten to root). */
export function buildThreads(comments: TaskCommentDto[]): CommentThread[] {
  const byId = new Map(comments.map((c) => [c.id, c]));
  const roots: CommentThread[] = [];
  const threadByRootId = new Map<string, CommentThread>();
  const sorted = [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const c of sorted) {
    if (!c.parentId || !byId.has(c.parentId)) {
      const thread: CommentThread = { comment: c, replies: [] };
      roots.push(thread);
      threadByRootId.set(c.id, thread);
    }
  }
  for (const c of sorted) {
    if (!c.parentId || !byId.has(c.parentId)) continue;
    // walk to root
    let cur: TaskCommentDto | undefined = byId.get(c.parentId);
    const guard = new Set<string>();
    while (cur && cur.parentId && byId.has(cur.parentId) && !guard.has(cur.id)) {
      guard.add(cur.id);
      cur = byId.get(cur.parentId);
    }
    const thread = cur ? threadByRootId.get(cur.id) : undefined;
    if (thread) thread.replies.push(c);
  }
  return roots;
}

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const taskAttachmentDtoSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  storageKey: z.string(),
  uploadedById: z.string(),
  createdAt: z.string(),
});
export type TaskAttachmentDto = z.infer<typeof taskAttachmentDtoSchema>;

export const createAttachmentRequestSchema = z.object({
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(100),
  sizeBytes: z.number().int().min(0).max(MAX_ATTACHMENT_SIZE_BYTES),
});
export type CreateAttachmentRequest = z.infer<typeof createAttachmentRequestSchema>;

export const bulkEditPatchSchema = z
  .object({
    status: z.enum(TASK_STATUS_VALUES).optional(),
    priority: z.enum(TASK_PRIORITY_VALUES).optional(),
    assigneeId: z.string().min(1).nullable().optional(),
    title: z.string().min(1).max(500).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "At least one patch field is required",
  });
export type BulkEditPatch = z.infer<typeof bulkEditPatchSchema>;

export const bulkEditRequestSchema = z.object({
  taskIds: z.array(z.string().min(1)).min(1).max(100),
  patch: bulkEditPatchSchema,
});
export type BulkEditRequest = z.infer<typeof bulkEditRequestSchema>;

export const bulkEditResultSchema = z.object({
  updated: z.number(),
  taskIds: z.array(z.string()),
});
export type BulkEditResult = z.infer<typeof bulkEditResultSchema>;

export const savedTaskFilterDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  filter: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type SavedTaskFilterDto = z.infer<typeof savedTaskFilterDtoSchema>;

export const createSavedTaskFilterRequestSchema = z.object({
  name: z.string().min(1).max(100),
  filter: z.record(z.string(), z.unknown()),
});
export type CreateSavedTaskFilterRequest = z.infer<typeof createSavedTaskFilterRequestSchema>;

export const TASK_BRIEF_MARKER = "TASK_BRIEF_JSON_REQUEST";

export const taskBriefSchema = z.object({
  taskId: z.string(),
  taskKey: z.string(),
  summary: z.string(),
  bullets: z.array(z.string()),
});
export type TaskBrief = z.infer<typeof taskBriefSchema>;

// --- Stage 3.10.22 import/export + integration contracts (contracts only) ---

export const TASK_EXPORT_FORMAT_VALUES = ["csv", "json", "md"] as const;
export type TaskExportFormat = (typeof TASK_EXPORT_FORMAT_VALUES)[number];

export interface TaskExportRowInput {
  key: string;
  title: string;
  kind: string;
  type: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  dueDate: string | null;
  estimateValue: number | null;
  estimateUnit: string;
  estimateUncertain: boolean;
}

export const TASK_EXPORT_COLUMNS = [
  "key",
  "title",
  "kind",
  "type",
  "status",
  "priority",
  "assigneeId",
  "dueDate",
  "estimateValue",
  "estimateUnit",
  "estimateUncertain",
] as const;
export type TaskExportColumn = (typeof TASK_EXPORT_COLUMNS)[number];

function csvEscapeCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function exportTasks(rows: TaskExportRowInput[], format: TaskExportFormat): string {
  if (format === "json") {
    return JSON.stringify(
      rows.map((r) => {
        const out: Record<string, unknown> = {};
        for (const col of TASK_EXPORT_COLUMNS) out[col] = r[col] ?? null;
        return out;
      }),
      null,
      2,
    );
  }
  if (format === "md") {
    const esc = (v: string) => v.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
    const header = `| ${TASK_EXPORT_COLUMNS.join(" | ")} |`;
    const sep = `| ${TASK_EXPORT_COLUMNS.map(() => "---").join(" | ")} |`;
    const lines = rows.map(
      (r) => `| ${TASK_EXPORT_COLUMNS.map((c) => esc(String(r[c] ?? ""))).join(" | ")} |`,
    );
    return [header, sep, ...lines].join("\n") + "\n";
  }
  const lines = rows.map((r) =>
    TASK_EXPORT_COLUMNS.map((c) => csvEscapeCell(String(r[c] ?? ""))).join(","),
  );
  return [TASK_EXPORT_COLUMNS.join(","), ...lines].join("\n") + "\n";
}

export const taskImportRowSchema = z.object({
  title: z.string(),
  kind: z.enum(TASK_KIND_VALUES).optional(),
  type: z.enum(TASK_TYPE_VALUES).optional(),
  priority: z.enum(TASK_PRIORITY_VALUES).optional(),
  assigneeId: z.string().optional(),
  dueDate: z.string().optional(),
  estimate: z
    .object({
      value: z.number().nonnegative(),
      unit: z.enum(ESTIMATE_UNIT_VALUES),
      uncertain: z.boolean(),
    })
    .optional(),
});
export type TaskImportRow = z.infer<typeof taskImportRowSchema>;

export interface TaskImportError {
  row: number;
  message: string;
}

export interface TaskImportResult {
  rows: TaskImportRow[];
  errors: TaskImportError[];
  totalRows: number;
}

export const taskImportRequestSchema = z.object({
  format: z.enum(TASK_EXPORT_FORMAT_VALUES),
  content: z.string().min(1).max(2_000_000),
});
export type TaskImportRequest = z.infer<typeof taskImportRequestSchema>;

export const taskImportPreviewSchema = z.object({
  format: z.enum(TASK_EXPORT_FORMAT_VALUES),
  totalRows: z.number(),
  validRows: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  rows: z.array(taskImportRowSchema),
});
export type TaskImportPreview = z.infer<typeof taskImportPreviewSchema>;

function recordsFromTable(table: string[][]): Record<string, string>[] {
  if (table.length === 0) return [];
  const header = (table[0] ?? []).map((h) => h.trim());
  return table.slice(1).map((cells) => {
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = (cells[i] ?? "").trim();
    });
    return rec;
  });
}

function recordsFromMarkdown(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|") && l.endsWith("|"));
  if (lines.length === 0) return [];
  const split = (line: string): string[] => {
    const inner = line.slice(1, -1);
    const cells: string[] = [];
    let cur = "";
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i] ?? "";
      if (ch === "\\" && inner[i + 1] === "|") {
        cur += "|";
        i++;
      } else if (ch === "|") {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };
  const header = split(lines[0] ?? "");
  const dataLines = lines
    .slice(1)
    .filter((l) => split(l).some((c) => c !== "" && !/^:?-+:?$/.test(c)));
  return dataLines.map((l) => {
    const cells = split(l);
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = cells[i] ?? "";
    });
    return rec;
  });
}

function normalizeImportRecord(
  rec: Record<string, unknown>,
  rowNum: number,
  errors: TaskImportError[],
): TaskImportRow | null {
  const get = (k: string): string => {
    const v = rec[k];
    return v === undefined || v === null ? "" : String(v).trim();
  };
  const title = get("title");
  if (!title) {
    errors.push({ row: rowNum, message: "title is required" });
    return null;
  }
  const row: TaskImportRow = { title };
  const kind = get("kind");
  if (kind) {
    if ((TASK_KIND_VALUES as readonly string[]).includes(kind))
      row.kind = kind as TaskImportRow["kind"];
    else errors.push({ row: rowNum, message: `invalid kind "${kind}"` });
  }
  const type = get("type");
  if (type) {
    if ((TASK_TYPE_VALUES as readonly string[]).includes(type))
      row.type = type as TaskImportRow["type"];
    else errors.push({ row: rowNum, message: `invalid type "${type}"` });
  }
  const priority = get("priority");
  if (priority) {
    if ((TASK_PRIORITY_VALUES as readonly string[]).includes(priority))
      row.priority = priority as TaskImportRow["priority"];
    else errors.push({ row: rowNum, message: `invalid priority "${priority}"` });
  }
  const status = get("status");
  if (status && !(TASK_STATUS_VALUES as readonly string[]).includes(status)) {
    errors.push({ row: rowNum, message: `invalid status "${status}"` });
  }
  const assigneeId = get("assigneeId");
  if (assigneeId) row.assigneeId = assigneeId;
  const dueDate = get("dueDate");
  if (dueDate) {
    if (/^\d{4}-\d{2}-\d{2}/.test(dueDate)) row.dueDate = dueDate;
    else
      errors.push({ row: rowNum, message: `invalid dueDate "${dueDate}" (expected YYYY-MM-DD)` });
  }
  const estValue = get("estimateValue");
  const estUnit = get("estimateUnit");
  const estUncertain = get("estimateUncertain");
  const nested = rec["estimate"] as
    { value?: unknown; unit?: unknown; uncertain?: unknown } | undefined;
  const rawValue = estValue || (nested ? String(nested.value ?? "") : "");
  const rawUnit = estUnit || (nested ? String(nested.unit ?? "") : "");
  const rawUncertain = estUncertain || (nested ? String(nested.uncertain ?? "") : "");
  if (rawValue !== "") {
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0) {
      errors.push({ row: rowNum, message: `invalid estimateValue "${rawValue}"` });
    } else if (rawUnit && !(ESTIMATE_UNIT_VALUES as readonly string[]).includes(rawUnit)) {
      errors.push({ row: rowNum, message: `invalid estimateUnit "${rawUnit}"` });
    } else {
      row.estimate = {
        value,
        unit: (rawUnit || "HOURS") as TaskImportRow["estimate"] extends
          { unit: infer U } | undefined
          ? U
          : never,
        uncertain: rawUncertain === "true",
      };
    }
  }
  return row;
}

export function parseTaskImport(format: TaskExportFormat, text: string): TaskImportResult {
  const errors: TaskImportError[] = [];
  let records: Record<string, unknown>[] = [];
  if (format === "json") {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        return {
          rows: [],
          errors: [{ row: 0, message: "JSON import must be an array of objects" }],
          totalRows: 0,
        };
      }
      records = parsed.map((r) =>
        r && typeof r === "object" ? (r as Record<string, unknown>) : {},
      );
    } catch (e) {
      return {
        rows: [],
        errors: [
          { row: 0, message: `invalid JSON: ${e instanceof Error ? e.message : "parse error"}` },
        ],
        totalRows: 0,
      };
    }
  } else if (format === "md") {
    records = recordsFromMarkdown(text);
  } else {
    records = recordsFromTable(parseCsvText(text));
  }
  const rows: TaskImportRow[] = [];
  records.forEach((rec, i) => {
    const normalized = normalizeImportRecord(rec, i + 1, errors);
    if (normalized && normalized.title) rows.push(normalized);
  });
  const errorRows = new Set(errors.map((e) => e.row));
  const validRows = rows.filter((_, i) => !errorRows.has(i + 1));
  return { rows: validRows, errors, totalRows: records.length };
}

// --- Integration contracts (3.10.22, contracts only — no live sync) ---

export const INTEGRATION_PROVIDER_VALUES = ["JIRA", "LINEAR", "GITHUB", "CUSTOM"] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDER_VALUES)[number];

export const INTEGRATION_STATE_VALUES = [
  "NOT_CONNECTED",
  "CONNECTING",
  "CONNECTED",
  "SYNCING",
  "ERROR",
  "DISCONNECTED",
] as const;
export type IntegrationState = (typeof INTEGRATION_STATE_VALUES)[number];

const INTEGRATION_TRANSITIONS: Record<IntegrationState, readonly IntegrationState[]> = {
  NOT_CONNECTED: ["CONNECTING"],
  CONNECTING: ["CONNECTED", "ERROR", "DISCONNECTED"],
  CONNECTED: ["SYNCING", "ERROR", "DISCONNECTED"],
  SYNCING: ["CONNECTED", "ERROR", "DISCONNECTED"],
  ERROR: ["CONNECTING", "DISCONNECTED"],
  DISCONNECTED: ["CONNECTING"],
};

export function canTransitionIntegration(from: IntegrationState, to: IntegrationState): boolean {
  if (from === to) return true;
  return (INTEGRATION_TRANSITIONS[from] ?? []).includes(to);
}

export const integrationContractDtoSchema = z.object({
  id: z.string(),
  provider: z.enum(INTEGRATION_PROVIDER_VALUES),
  externalProjectKey: z.string(),
  state: z.enum(INTEGRATION_STATE_VALUES),
  fieldOwnership: z.record(z.string(), z.string()),
  lastSyncedRevision: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IntegrationContractDto = z.infer<typeof integrationContractDtoSchema>;

export const createIntegrationContractRequestSchema = z.object({
  provider: z.enum(INTEGRATION_PROVIDER_VALUES),
  externalProjectKey: z.string().min(1).max(100),
  fieldOwnership: z.record(z.string(), z.string()).optional(),
});
export type CreateIntegrationContractRequest = z.infer<
  typeof createIntegrationContractRequestSchema
>;

export const updateIntegrationContractRequestSchema = z
  .object({
    state: z.enum(INTEGRATION_STATE_VALUES).optional(),
    externalProjectKey: z.string().min(1).max(100).optional(),
    fieldOwnership: z.record(z.string(), z.string()).optional(),
    lastSyncedRevision: z.number().int().nonnegative().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "at least one field is required" });
export type UpdateIntegrationContractRequest = z.infer<
  typeof updateIntegrationContractRequestSchema
>;
