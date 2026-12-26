// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import type { DependencyType, TaskKind, TaskStatus } from "./tasks-core.js";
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
