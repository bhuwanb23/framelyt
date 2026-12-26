// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import { computeWorkloadHours, estimateHours } from "./tasks-assignment.js";
import { TASK_PRIORITY_VALUES, TASK_STATUS_VALUES } from "./tasks-core.js";
import type {
  EstimateUnit,
  TaskCommentDto,
  TaskKind,
  TaskPriority,
  TaskStatus,
} from "./tasks-core.js";
import { computeRollup, downstreamImpact } from "./tasks-graph.js";
import type { DependencyEdge } from "./tasks-graph.js";
import { computeSprintSummary } from "./tasks-sprints.js";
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
