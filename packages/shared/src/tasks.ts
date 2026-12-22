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
] as const;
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
  acceptanceCriteria: z.array(z.string().max(1000)).max(100).optional(),
  sourceLinks: z.array(taskSourceLinkSchema).max(50).optional(),
  template: z.string().max(100).optional(),
});
export type CreateTaskRequest = z.infer<typeof createTaskRequestSchema>;

export const updateTaskRequestSchema = createTaskRequestSchema.partial().extend({
  version: z.number().int().min(0),
  parentId: z.string().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  clearDueDate: z.boolean().optional(),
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
