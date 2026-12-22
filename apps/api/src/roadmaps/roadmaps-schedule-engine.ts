import type {
  RoadmapSchedule,
  RoadmapScheduleConflict,
  RoadmapScheduleItem,
} from "@onesource/shared";

/**
 * Stage 3.9.12: deterministic CPM scheduling engine (pure, no DB/AI).
 * Forward pass computes earliest starts/finishes over the DEPENDS_ON
 * DAG on a working-day calendar (Mon–Fri minus holidays); backward
 * pass computes latest dates + slack against milestone deadlines and
 * the project finish. Same inputs always produce the same schedule —
 * Wave G scenarios reuse this verbatim on modified in-memory clones.
 */
export interface ScheduleEngineItem {
  id: string;
  title: string;
  itemType: string;
  estimateValue: number | null;
  estimateUnit: string | null;
  /** ISO timestamp or date; only the date part is used. */
  targetDate: string | null;
  committedDate: string | null;
  /** Scenario delay assumptions (3.9.13) add working days here. */
  extraDelayWorkingDays?: number;
}

export interface ScheduleEngineEdge {
  /** source depends on target. */
  sourceId: string;
  targetId: string;
}

export interface ScheduleEngineOptions {
  startDate: string;
  hoursPerDay: number;
  holidays: string[];
}

const datePart = (value: string): string => value.slice(0, 10);

function parseDay(isoDate: string): Date {
  const [y = 0, m = 1, d = 1] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addCalendarDays(isoDate: string, days: number): string {
  const date = parseDay(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDay(date);
}

function isWorkingDay(isoDate: string, holidays: Set<string>): boolean {
  const dow = parseDay(isoDate).getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.has(isoDate);
}

/** First working day on or after the given date. */
function rollForward(isoDate: string, holidays: Set<string>): string {
  let current = isoDate;
  while (!isWorkingDay(current, holidays)) current = addCalendarDays(current, 1);
  return current;
}

/** Shift by n working days (signed); n=0 returns the date unchanged. */
function addWorkingDays(isoDate: string, n: number, holidays: Set<string>): string {
  let current = isoDate;
  const step = n > 0 ? 1 : -1;
  let remaining = Math.abs(n);
  while (remaining > 0) {
    current = addCalendarDays(current, step);
    if (isWorkingDay(current, holidays)) remaining -= 1;
  }
  return current;
}

/** Signed count of working days in (from, to]; negative when to < from. */
function workingDaysBetween(from: string, to: string, holidays: Set<string>): number {
  if (from === to) return 0;
  if (to < from) return -workingDaysBetween(to, from, holidays);
  let count = 0;
  let current = from;
  while (current < to) {
    current = addCalendarDays(current, 1);
    if (isWorkingDay(current, holidays)) count += 1;
  }
  return count;
}

/** Exported for scenario deltas (3.9.13): signed working-day shift. */
export function workingDaysBetweenIso(from: string, to: string, holidays: string[]): number {
  return workingDaysBetween(from, to, new Set(holidays.map(datePart)));
}

function durationOf(
  item: ScheduleEngineItem,
  hoursPerDay: number,
): { days: number; unestimated: boolean } {
  const extra = Math.max(0, Math.floor(item.extraDelayWorkingDays ?? 0));
  if (item.estimateValue === null || item.estimateValue === undefined) {
    return { days: extra, unestimated: true };
  }
  const base =
    item.estimateUnit === "HOURS"
      ? Math.ceil(item.estimateValue / Math.max(hoursPerDay, 1))
      : Math.ceil(item.estimateValue);
  return { days: Math.max(0, base) + extra, unestimated: false };
}

export interface CapacityBucket {
  periodStart: string;
  availability: number;
}

/**
 * Advisory capacity feasibility: per availability period bucket, the
 * scheduled demand (one person-day per active item per working day in
 * the 7 calendar days from periodStart) must not exceed recorded
 * availability (optionally scaled by scenario capacityChangePercent).
 */
export function capacityFeasibilityWarnings(
  scheduled: Array<{
    title: string;
    scheduledStart: string;
    scheduledFinish: string;
    durationWorkingDays: number;
  }>,
  buckets: CapacityBucket[],
  unit: string,
  holidays: Set<string>,
  scale = 1,
): string[] {
  const warnings: string[] = [];
  for (const bucket of buckets) {
    const windowEnd = addCalendarDays(bucket.periodStart, 6);
    let demand = 0;
    for (const item of scheduled) {
      if (item.durationWorkingDays === 0) continue;
      const overlapStart =
        item.scheduledStart > bucket.periodStart ? item.scheduledStart : bucket.periodStart;
      const overlapFinish = item.scheduledFinish < windowEnd ? item.scheduledFinish : windowEnd;
      if (overlapStart > overlapFinish) continue;
      let daysInWindow = 0;
      let current = overlapStart;
      while (current <= overlapFinish) {
        if (isWorkingDay(current, holidays)) daysInWindow += 1;
        current = addCalendarDays(current, 1);
      }
      demand += daysInWindow;
    }
    const capacity = Math.round(bucket.availability * scale * 100) / 100;
    if (demand > capacity) {
      warnings.push(
        `Capacity infeasible in week of ${bucket.periodStart}: scheduled demand ${Math.round(demand * 100) / 100} exceeds availability ${capacity} (${unit}).`,
      );
    }
  }
  return warnings;
}

export function computeSchedule(
  items: ScheduleEngineItem[],
  edges: ScheduleEngineEdge[],
  options: ScheduleEngineOptions,
): Omit<RoadmapSchedule, "roadmapId" | "capacityWarnings"> {
  const holidays = new Set(options.holidays.map(datePart));
  const startDate = rollForward(datePart(options.startDate), holidays);
  const byId = new Map(items.map((i) => [i.id, i]));
  const depsOf = new Map<string, string[]>();
  const dependentsOf = new Map<string, string[]>();
  for (const item of items) {
    depsOf.set(item.id, []);
    dependentsOf.set(item.id, []);
  }
  for (const edge of edges) {
    if (!byId.has(edge.sourceId) || !byId.has(edge.targetId)) continue;
    depsOf.get(edge.sourceId)!.push(edge.targetId);
    dependentsOf.get(edge.targetId)!.push(edge.sourceId);
  }

  // Topological order (Kahn, input-order deterministic).
  const indegree = new Map(items.map((i) => [i.id, depsOf.get(i.id)!.length]));
  const queue = items.filter((i) => (indegree.get(i.id) ?? 0) === 0).map((i) => i.id);
  const topo: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topo.push(id);
    for (const dependent of dependentsOf.get(id) ?? []) {
      const next = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, next);
      if (next === 0) queue.push(dependent);
    }
  }
  const inCycle = new Set(items.map((i) => i.id).filter((id) => !topo.includes(id)));

  const conflicts: RoadmapScheduleConflict[] = [];
  const unestimatedItemIds: string[] = [];
  const durations = new Map<string, number>();
  for (const item of items) {
    const { days, unestimated } = durationOf(item, options.hoursPerDay);
    durations.set(item.id, days);
    if (unestimated) unestimatedItemIds.push(item.id);
  }

  // Forward pass.
  const earliestStart = new Map<string, string>();
  const earliestFinish = new Map<string, string>();
  for (const id of topo) {
    const deps = (depsOf.get(id) ?? []).filter((d) => !inCycle.has(d));
    let start = startDate;
    for (const dep of deps) {
      const candidate = addWorkingDays(earliestFinish.get(dep)!, 1, holidays);
      if (candidate > start) start = candidate;
    }
    earliestStart.set(id, start);
    const days = durations.get(id) ?? 0;
    earliestFinish.set(id, days === 0 ? start : addWorkingDays(start, days - 1, holidays));
  }
  for (const id of inCycle) {
    earliestStart.set(id, startDate);
    earliestFinish.set(id, startDate);
    conflicts.push({
      itemId: id,
      kind: "DEPENDENCY_CYCLE",
      message: `Item "${byId.get(id)?.title ?? id}" is part of a dependency cycle and was not scheduled.`,
    });
  }

  const scheduledIds = topo;
  const projectFinish =
    scheduledIds.length === 0
      ? null
      : scheduledIds.reduce((max, id) => {
          const finish = earliestFinish.get(id)!;
          return finish > max ? finish : max;
        }, earliestFinish.get(scheduledIds[0]!)!);

  // Backward pass.
  const latestFinish = new Map<string, string>();
  const latestStart = new Map<string, string>();
  if (projectFinish) {
    for (const id of topo) latestFinish.set(id, projectFinish);
    for (const id of [...topo].reverse()) {
      const item = byId.get(id)!;
      if (item.itemType === "MILESTONE" || item.itemType === "RELEASE") {
        const deadlineRaw = item.targetDate ?? item.committedDate;
        if (deadlineRaw) {
          const deadline = rollForward(datePart(deadlineRaw), holidays);
          const current = latestFinish.get(id)!;
          if (deadline < current) latestFinish.set(id, deadline);
        }
      }
      const days = durations.get(id) ?? 0;
      const lf = latestFinish.get(id)!;
      latestStart.set(id, days === 0 ? lf : addWorkingDays(lf, -(days - 1), holidays));
      for (const dep of depsOf.get(id) ?? []) {
        if (inCycle.has(dep)) continue;
        const bound = addWorkingDays(latestStart.get(id)!, -1, holidays);
        if (bound < latestFinish.get(dep)!) latestFinish.set(dep, bound);
      }
    }
    // Deadline conflicts (after backward pass so bindings are final).
    const seen = new Set<string>();
    for (const id of topo) {
      const item = byId.get(id)!;
      const ef = earliestFinish.get(id)!;
      if (item.itemType === "MILESTONE" || item.itemType === "RELEASE") {
        if (item.targetDate && ef > rollForward(datePart(item.targetDate), holidays)) {
          if (!seen.has(`${id}:MILESTONE_TARGET`)) {
            seen.add(`${id}:MILESTONE_TARGET`);
            conflicts.push({
              itemId: id,
              kind: "MILESTONE_TARGET",
              message: `Computed finish ${ef} is after target date ${datePart(item.targetDate)} for "${item.title}".`,
            });
          }
        }
      }
      if (item.committedDate) {
        const committed = datePart(item.committedDate);
        if (ef > rollForward(committed, holidays) && !seen.has(`${id}:COMMITTED_DATE`)) {
          seen.add(`${id}:COMMITTED_DATE`);
          conflicts.push({
            itemId: id,
            kind: "COMMITTED_DATE",
            message: `Computed finish ${ef} is after committed date ${committed} for "${item.title}".`,
          });
        }
      }
    }
  }

  // Driving critical chain: walk back from a project-finish item through
  // binding dependencies (dependency finish + 1 working day == start).
  const criticalPath: string[] = [];
  const onCritical = new Set<string>();
  if (projectFinish) {
    const finishItem = scheduledIds.find((id) => earliestFinish.get(id) === projectFinish);
    let current: string | undefined = finishItem;
    const guard = new Set<string>();
    while (current && !guard.has(current)) {
      guard.add(current);
      criticalPath.push(current);
      onCritical.add(current);
      const currentId = current;
      const deps = (depsOf.get(currentId) ?? []).filter(
        (d) =>
          !inCycle.has(d) &&
          addWorkingDays(earliestFinish.get(d)!, 1, holidays) === earliestStart.get(currentId),
      );
      current = deps[0];
    }
  }

  const outItems: RoadmapScheduleItem[] = items.map((item) => {
    const id = item.id;
    if (inCycle.has(id)) {
      return {
        itemId: id,
        title: item.title,
        scheduledStart: startDate,
        scheduledFinish: startDate,
        durationWorkingDays: durations.get(id) ?? 0,
        slackWorkingDays: null,
        onCriticalPath: false,
        unscheduledReason: "DEPENDENCY_CYCLE",
      };
    }
    const slack = projectFinish
      ? workingDaysBetween(earliestStart.get(id)!, latestStart.get(id)!, holidays)
      : null;
    return {
      itemId: id,
      title: item.title,
      scheduledStart: earliestStart.get(id)!,
      scheduledFinish: earliestFinish.get(id)!,
      durationWorkingDays: durations.get(id) ?? 0,
      slackWorkingDays: slack,
      onCriticalPath: onCritical.has(id) || slack === 0,
      unscheduledReason: unestimatedItemIds.includes(id)
        ? "UNESTIMATED — sequenced as zero-duration; add an estimate for a real duration."
        : null,
    };
  });

  return {
    startDate,
    finishDate: projectFinish,
    items: outItems,
    conflicts,
    criticalPath,
    unestimatedItemIds,
  };
}
