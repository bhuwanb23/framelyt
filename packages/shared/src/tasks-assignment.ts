// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import { normalizeTaskTitle } from "./tasks-breakdown.js";
import type {
  CreateTaskRequest,
  EstimateUnit,
  TaskActivityDto,
  TaskDependencyDto,
  TaskDto,
  TaskStatus,
  TaskType,
  TransitionTaskRequest,
  UpdateTaskRequest,
} from "./tasks-core.js";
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
