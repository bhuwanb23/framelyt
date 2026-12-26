// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import { estimateHours } from "./tasks-assignment.js";
import type { EstimateUnit, TaskStatus } from "./tasks-core.js";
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
