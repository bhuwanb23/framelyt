import { describe, expect, it } from "vitest";
import {
  createTaskRequestSchema,
  advisoryBlocked,
  checkTransitionGate,
  checkDefinitionOfReady,
  computeWorkloadHours,
  estimateHours,
  findDuplicateClusters,
  suggestAssignees,
  checkVerificationRecord,
  DEFAULT_TASK_WORKFLOW,
  downstreamImpact,
  findBlocksCycle,
  readyOrder,
  upstreamBlockers,
  computeRollup,
  isValidTransition,
  validateHierarchyMove,
  validateTaskDecomposition,
  createSprintRequestSchema,
  computeSprintSummary,
  partitionCarryover,
  filterTasks,
  groupTasksByDueDate,
  taskTimelineRange,
  canAgentToolRun,
  selectSprintCandidates,
  computeProgressDashboard,
  detectRisks,
  analyzeRequirementChange,
  shouldNotify,
  groupNotificationsByKind,
  parseMentions,
  buildThreads,
  exportTasks,
  parseTaskImport,
  canTransitionIntegration,
  type TaskExportRowInput,
  type TaskCommentDto,
  type NotificationDto,
  type ImpactTaskInput,
  type RiskTaskInput,
  type ProgressActivityInput as RiskActivityInput,
  computeSprintBurndown,
  type ProgressTaskInput,
  type ProgressActivityInput,
  type HierarchyTask,
  type SprintSummaryTaskInput,
} from "@onesource/shared";

describe("Stage 3.10.1 task contracts", () => {
  it("applies create defaults (kind TASK, type, priority, estimate unit)", () => {
    const parsed = createTaskRequestSchema.parse({ title: "Ship it" });
    expect(parsed.kind).toBe("TASK");
    expect(parsed.type).toBe("FEATURE_IMPLEMENTATION");
    expect(parsed.priority).toBe("MEDIUM");
  });

  it("default workflow: BACKLOG cannot jump to DONE, IN_REVIEW can complete", () => {
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "BACKLOG", "DONE")).toBe(false);
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "IN_REVIEW", "DONE")).toBe(true);
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "DONE", "IN_PROGRESS")).toBe(true);
    expect(isValidTransition(DEFAULT_TASK_WORKFLOW, "READY", "READY")).toBe(true);
  });
});

describe("Stage 3.10.5 decomposition validation", () => {
  const link = { kind: "REQUIREMENT" as const, id: "req-1" };

  it("strips invented owner/deadline, flags uncertain estimates, marks duplicates", () => {
    const { proposals, assumptions } = validateTaskDecomposition(
      {
        tasks: [
          {
            title: "Users can reset passwords",
            type: "FEATURE_IMPLEMENTATION",
            assigneeId: "invented-1",
            dueDate: "2030-01-01T00:00:00.000Z",
            estimateValue: 8,
            estimateUnit: "HOURS",
            estimateUncertain: false,
          },
          { title: "Build UI", type: "DESIGN" },
          { title: "Add automated tests", type: "TESTING", required: false },
        ],
      },
      {
        sourceLink: link,
        existingOpen: [
          { key: "TASK-001", title: "users can reset passwords", sourceLinks: [link] },
        ],
      },
    );
    expect(proposals).toHaveLength(3);
    expect(proposals[0]!.duplicateOfKey).toBe("TASK-001");
    expect(proposals[0]!.notes.join(" ")).toContain("owner");
    expect(proposals[0]!.notes.join(" ")).toContain("due date");
    expect(proposals[1]!.uncertainEstimate).toBe(true);
    expect(proposals[1]!.estimate).toBeUndefined();
    expect(proposals[2]!.required).toBe(false);
    expect(assumptions.length).toBeGreaterThan(0);
  });

  it("flags missing verification work as an assumption (see below)", () => {
    const { assumptions } = validateTaskDecomposition(
      { tasks: [{ title: "Only implementation", type: "FEATURE_IMPLEMENTATION" }] },
      { existingOpen: [] },
    );
    expect(assumptions.some((a) => a.includes("verification"))).toBe(true);
  });
});

describe("Stage 3.10.6 hierarchy", () => {
  const tasks: HierarchyTask[] = [
    { id: "e1", kind: "EPIC", parentId: null, status: "IN_PROGRESS" },
    { id: "t1", kind: "TASK", parentId: "e1", status: "DONE" },
    { id: "t2", kind: "TASK", parentId: "e1", status: "IN_PROGRESS" },
    { id: "s1", kind: "SUBTASK", parentId: "t2", status: "DONE" },
    { id: "s2", kind: "SUBTASK", parentId: "t2", status: "BACKLOG" },
    { id: "s3", kind: "SUBTASK", parentId: "t2", status: "CANCELLED" },
  ];

  it("enforces kind rules, depth, and the reparent cycle guard", () => {
    expect(validateHierarchyMove(tasks, undefined, "SUBTASK", "e1")).toContain("EPIC");
    expect(validateHierarchyMove(tasks, undefined, "SUBTASK", null)).toContain("parent");
    expect(validateHierarchyMove(tasks, undefined, "SUBTASK", "s1")).toContain("depth");
    expect(validateHierarchyMove(tasks, "e1", "EPIC", "t1")).toContain("cycle");
    expect(validateHierarchyMove(tasks, "t1", "TASK", "e1")).toBeNull();
    expect(validateHierarchyMove(tasks, "t2", "EPIC", null)).toContain("children");
  });

  it("rolls up leaf progress excluding cancelled leaves", () => {
    // Leaves under e1: t1 (DONE) + s1 (DONE) + s2 (BACKLOG); s3 cancelled.
    expect(computeRollup(tasks, "e1")).toEqual({ percent: 67, done: 2, total: 3 });
    expect(computeRollup(tasks, "t2")).toEqual({ percent: 50, done: 1, total: 2 });
  });
});

describe("Stage 3.10.7 lifecycle gate", () => {
  const backlog = {
    status: "BACKLOG" as const,
    acceptanceCriteria: [] as string[],
    estimateValue: null,
  };

  it("rejects invalid transitions and unmet READY gates", () => {
    expect(checkTransitionGate(DEFAULT_TASK_WORKFLOW, backlog, "DONE")).toMatchObject({
      ok: false,
    });
    const toReady = checkTransitionGate(DEFAULT_TASK_WORKFLOW, backlog, "READY");
    expect(toReady.ok).toBe(false);
    if (!toReady.ok) expect(toReady.unmet).toHaveLength(2);
    const withCriteria = { ...backlog, acceptanceCriteria: ["Works"] };
    expect(checkTransitionGate(DEFAULT_TASK_WORKFLOW, withCriteria, "READY")).toMatchObject({
      ok: false,
    });
    expect(
      checkTransitionGate(DEFAULT_TASK_WORKFLOW, withCriteria, "READY", {
        estimateException: true,
      }),
    ).toEqual({ ok: true });
    expect(
      checkTransitionGate(DEFAULT_TASK_WORKFLOW, { ...withCriteria, estimateValue: 4 }, "READY"),
    ).toEqual({ ok: true });
  });

  it("requires a cancellation reason and allows the happy path", () => {
    expect(checkTransitionGate(DEFAULT_TASK_WORKFLOW, backlog, "CANCELLED")).toMatchObject({
      ok: false,
    });
    expect(
      checkTransitionGate(DEFAULT_TASK_WORKFLOW, backlog, "CANCELLED", { reason: "Duplicate" }),
    ).toEqual({ ok: true });
    const inReview = { status: "IN_REVIEW" as const, acceptanceCriteria: ["x"], estimateValue: 2 };
    expect(checkTransitionGate(DEFAULT_TASK_WORKFLOW, inReview, "DONE")).toEqual({ ok: true });
    expect(
      checkTransitionGate(
        DEFAULT_TASK_WORKFLOW,
        { ...inReview, status: "DONE" as const },
        "IN_PROGRESS",
      ),
    ).toEqual({ ok: true });
  });
});

describe("Stage 3.10.9 verification evidence rule", () => {
  it("requires evidence for any result and a reviewer for WAIVED", () => {
    expect(checkVerificationRecord({ result: "PASSED", evidence: "  " })).toContain("evidence");
    expect(checkVerificationRecord({ result: "PASSED", evidence: "CI run #42 green" })).toBeNull();
    expect(
      checkVerificationRecord({ result: "WAIVED", evidence: "Risk accepted by PM" }),
    ).toContain("reviewer");
    expect(
      checkVerificationRecord({ result: "WAIVED", evidence: "Risk accepted", reviewerId: "u1" }),
    ).toBeNull();
    expect(checkVerificationRecord({ result: "PENDING", evidence: "Awaiting QA" })).toBeNull();
  });
});

describe("Stage 3.10.10 dependency graph", () => {
  const edges = [
    { fromTaskId: "a", toTaskId: "b", type: "BLOCKS" as const },
    { fromTaskId: "b", toTaskId: "c", type: "BLOCKS" as const },
    { fromTaskId: "c", toTaskId: "d", type: "RELATES_TO" as const },
  ];

  it("traverses upstream blockers and downstream impact transitively", () => {
    expect(upstreamBlockers(edges, "c").sort()).toEqual(["a", "b"]);
    expect(downstreamImpact(edges, "a").sort()).toEqual(["b", "c"]);
    expect(upstreamBlockers(edges, "d")).toEqual([]);
  });

  it("detects BLOCKS cycles and computes ready order", () => {
    expect(findBlocksCycle(edges)).toBeNull();
    const cyclic = [...edges, { fromTaskId: "c", toTaskId: "a", type: "BLOCKS" as const }];
    expect(findBlocksCycle(cyclic)).not.toBeNull();
    const order = readyOrder(edges, ["c", "b", "a"]);
    expect(order.indexOf("a")).toBeLessThan(order.indexOf("b"));
    expect(order.indexOf("b")).toBeLessThan(order.indexOf("c"));
  });

  it("advisory blocked propagation surfaces affected tasks without mutating status", () => {
    const statuses = new Map([
      ["a", "BLOCKED" as const],
      ["b", "IN_PROGRESS" as const],
      ["c", "BACKLOG" as const],
    ]);
    const advisory = advisoryBlocked(edges, statuses);
    expect(advisory.map((x) => x.taskId).sort()).toEqual(["b", "c"]);
    expect(advisory.find((x) => x.taskId === "c")?.blockedBy).toEqual(["a"]);
  });
});

describe("Stage 3.10.11 capacity + suggestions", () => {
  it("normalizes estimates deterministically (HOURS/DAYS=8h/POINTS=4h)", () => {
    expect(estimateHours(5, "HOURS")).toBe(5);
    expect(estimateHours(2, "DAYS")).toBe(16);
    expect(estimateHours(3, "POINTS")).toBe(12);
    expect(estimateHours(null, "HOURS")).toBe(0);
  });

  it("workload counts only READY/IN_PROGRESS assigned tasks", () => {
    const tasks = [
      {
        assigneeId: "u1",
        status: "READY" as const,
        estimateValue: 8,
        estimateUnit: "HOURS" as const,
      },
      {
        assigneeId: "u1",
        status: "IN_PROGRESS" as const,
        estimateValue: 1,
        estimateUnit: "DAYS" as const,
      },
      {
        assigneeId: "u1",
        status: "BACKLOG" as const,
        estimateValue: 40,
        estimateUnit: "HOURS" as const,
      },
      {
        assigneeId: "u2",
        status: "READY" as const,
        estimateValue: 40,
        estimateUnit: "HOURS" as const,
      },
    ];
    expect(computeWorkloadHours(tasks, "u1")).toBe(16);
    expect(computeWorkloadHours(tasks, "u2")).toBe(40);
  });

  it("suggestions are explainable, reproducible, and flag over-allocation/missing info", () => {
    const profiles = [
      {
        userId: "skilled",
        capacityHoursPerWeek: 40,
        skills: ["testing"],
        unavailableDays: [],
        workloadHours: 8,
      },
      {
        userId: "unknown",
        capacityHoursPerWeek: null,
        skills: [],
        unavailableDays: [],
        workloadHours: 0,
      },
      {
        userId: "loaded",
        capacityHoursPerWeek: 10,
        skills: ["testing", "qa"],
        unavailableDays: ["Fri"],
        workloadHours: 16,
      },
    ];
    const out = suggestAssignees({ taskType: "TESTING", profiles });
    expect(out[0]!.userId).toBe("skilled");
    expect(out[0]!.score).toBe(40 + 15 + 24);
    expect(out[0]!.reasons.join(" ")).toContain("testing");
    const unknown = out.find((s) => s.userId === "unknown")!;
    expect(unknown.missingInfo.join(" ")).toContain("capacity");
    const loaded = out.find((s) => s.userId === "loaded")!;
    expect(loaded.overAllocated).toBe(true);
    expect(loaded.reasons.join(" ")).toContain("Over capacity");
    // Deterministic: same input, same output.
    expect(suggestAssignees({ taskType: "TESTING", profiles })).toEqual(out);
  });
});

describe("Stage 3.10.12 Definition of Ready + duplicates", () => {
  it("lists every unmet item, then passes when all are met", () => {
    const bare = checkDefinitionOfReady({
      description: null,
      acceptanceCriteria: [],
      priority: "MEDIUM",
      estimateValue: null,
      assigneeId: null,
    });
    expect(bare.ready).toBe(false);
    expect(bare.unmet).toEqual([
      "Clear description",
      "Acceptance criteria",
      "Estimate or exception",
      "Owner or assignment plan",
    ]);
    const ready = checkDefinitionOfReady(
      {
        description: "Users can reset passwords",
        acceptanceCriteria: ["Token expires"],
        priority: "HIGH",
        estimateValue: 8,
        assigneeId: "u1",
      },
      { dependenciesIdentified: true },
    );
    expect(ready.ready).toBe(true);
    expect(ready.unmet).toEqual([]);
    const exceptionPath = checkDefinitionOfReady(
      {
        description: "Spike",
        acceptanceCriteria: ["Notes shared"],
        priority: "LOW",
        estimateValue: null,
        assigneeId: null,
      },
      { estimateException: true, hasAssignmentPlan: true },
    );
    expect(exceptionPath.ready).toBe(true);
  });

  it("clusters normalized titles without merging", () => {
    const clusters = findDuplicateClusters([
      { id: "1", title: "Reset Password" },
      { id: "2", title: "reset  password" },
      { id: "3", title: "Other" },
    ]);
    expect(clusters).toEqual([{ normalizedTitle: "reset password", taskIds: ["1", "2"] }]);
  });
});

describe("Stage 3.10.13 sprints", () => {
  it("validates sprint dates (end on or after start)", () => {
    expect(
      createSprintRequestSchema.safeParse({
        name: "S1",
        startDate: "2026-01-05T00:00:00.000Z",
        endDate: "2026-01-01T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      createSprintRequestSchema.safeParse({
        name: "S1",
        startDate: "2026-01-01T00:00:00.000Z",
        endDate: "2026-01-05T00:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("computes summary excluding cancelled from committed hours and progress", () => {
    const tasks: SprintSummaryTaskInput[] = [
      { status: "DONE", estimateValue: 2, estimateUnit: "DAYS" },
      { status: "IN_PROGRESS", estimateValue: 10, estimateUnit: "HOURS" },
      { status: "CANCELLED", estimateValue: 5, estimateUnit: "HOURS" },
      { status: "BACKLOG", estimateValue: null, estimateUnit: "POINTS" },
    ];
    const s = computeSprintSummary(tasks);
    expect(s.totalTasks).toBe(4);
    expect(s.doneTasks).toBe(1);
    expect(s.cancelledTasks).toBe(1);
    expect(s.committedHours).toBe(26);
    expect(s.completedHours).toBe(16);
    expect(s.progress).toBeCloseTo(1 / 3);
  });

  it("partitions carryover: unfinished returns to backlog, done/cancelled retained", () => {
    expect(
      partitionCarryover([
        { id: "1", status: "DONE" },
        { id: "2", status: "IN_PROGRESS" },
        { id: "3", status: "CANCELLED" },
        { id: "4", status: "BACKLOG" },
      ]),
    ).toEqual({ carryoverIds: ["2", "4"], retainedIds: ["1", "3"] });
  });

  it("create-task schema accepts startDate and sprintId", () => {
    const p = createTaskRequestSchema.parse({
      title: "X",
      startDate: "2026-01-01T00:00:00.000Z",
      sprintId: "sprint-1",
    });
    expect(p.startDate).toBe("2026-01-01T00:00:00.000Z");
    expect(p.sprintId).toBe("sprint-1");
  });
});

describe("Stage 3.10.14 view projections", () => {
  const vtasks = [
    {
      id: "e1",
      title: "Epic One",
      status: "BACKLOG" as const,
      assigneeId: null,
      sprintId: null,
      parentId: null,
      dueDate: null,
      startDate: null,
    },
    {
      id: "t1",
      title: "Alpha task",
      status: "IN_PROGRESS" as const,
      assigneeId: "me",
      sprintId: "s1",
      parentId: "e1",
      dueDate: "2026-01-05T00:00:00.000Z",
      startDate: "2026-01-02T00:00:00.000Z",
    },
    {
      id: "t2",
      title: "Beta task",
      status: "DONE" as const,
      assigneeId: "other",
      sprintId: "s1",
      parentId: "e1",
      dueDate: "2026-01-05T00:00:00.000Z",
      startDate: null,
    },
    {
      id: "t3",
      title: "Gamma chore",
      status: "BACKLOG" as const,
      assigneeId: "me",
      sprintId: null,
      parentId: null,
      dueDate: null,
      startDate: null,
    },
  ];

  it("filterTasks applies status/assignee/sprint/epic/search identically", () => {
    expect(filterTasks(vtasks, { statuses: ["DONE"] }).map((t) => t.id)).toEqual(["t2"]);
    expect(filterTasks(vtasks, { assigneeId: "me" }).map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(filterTasks(vtasks, { sprintId: "s1" }).map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(filterTasks(vtasks, { epicId: "e1" }).map((t) => t.id)).toEqual(["e1", "t1", "t2"]);
    expect(filterTasks(vtasks, { search: "ALPHA" }).map((t) => t.id)).toEqual(["t1"]);
    expect(filterTasks(vtasks, {}).length).toBe(4);
  });

  it("groupTasksByDueDate buckets by day and keeps undated tasks", () => {
    const { byDate, undated } = groupTasksByDueDate(vtasks);
    expect([...byDate.keys()]).toEqual(["2026-01-05"]);
    expect(byDate.get("2026-01-05")?.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(undated.map((t) => t.id)).toEqual(["e1", "t3"]);
  });

  it("taskTimelineRange handles span, due-only, start-only, none, and swapped dates", () => {
    expect(taskTimelineRange(vtasks[1]!)).toEqual({
      start: "2026-01-02T00:00:00.000Z",
      end: "2026-01-05T00:00:00.000Z",
      kind: "span",
    });
    expect(taskTimelineRange(vtasks[2]!).kind).toBe("due-only");
    expect(taskTimelineRange({ startDate: "2026-01-02T00:00:00.000Z", dueDate: null }).kind).toBe(
      "due-only",
    );
    expect(taskTimelineRange(vtasks[3]!).kind).toBe("none");
    expect(
      taskTimelineRange({
        startDate: "2026-01-09T00:00:00.000Z",
        dueDate: "2026-01-05T00:00:00.000Z",
      }),
    ).toEqual({ start: "2026-01-05T00:00:00.000Z", end: "2026-01-09T00:00:00.000Z", kind: "span" });
  });
});

describe("Stage 3.10.15 execution agent", () => {
  it("mode matrix: ASK read-only, PLAN no draft persistence, AGENT all tools", () => {
    expect(canAgentToolRun("ASK", "task.search")).toBe(true);
    expect(canAgentToolRun("ASK", "task.read")).toBe(true);
    expect(canAgentToolRun("ASK", "task.create_draft")).toBe(false);
    expect(canAgentToolRun("ASK", "task.propose_update")).toBe(false);
    expect(canAgentToolRun("ASK", "task.prepare_sprint")).toBe(false);
    expect(canAgentToolRun("PLAN", "task.create_draft")).toBe(false);
    expect(canAgentToolRun("PLAN", "task.prepare_sprint")).toBe(true);
    expect(canAgentToolRun("PLAN", "task.propose_update")).toBe(true);
    expect(canAgentToolRun("AGENT", "task.create_draft")).toBe(true);
    expect(canAgentToolRun("AGENT", "task.request_review")).toBe(true);
  });

  it("selectSprintCandidates: priority order, blocked skipped, capacity greedy, unestimated last", () => {
    const tasks = [
      {
        id: "a",
        key: "TASK-001",
        status: "READY" as const,
        priority: "CRITICAL" as const,
        priorityRank: 2,
        estimateValue: 8,
        estimateUnit: "HOURS" as const,
      },
      {
        id: "b",
        key: "TASK-002",
        status: "READY" as const,
        priority: "HIGH" as const,
        priorityRank: 1,
        estimateValue: 4,
        estimateUnit: "HOURS" as const,
      },
      {
        id: "c",
        key: "TASK-003",
        status: "READY" as const,
        priority: "HIGH" as const,
        priorityRank: 2,
        estimateValue: 16,
        estimateUnit: "HOURS" as const,
      },
      {
        id: "d",
        key: "TASK-004",
        status: "BACKLOG" as const,
        priority: "CRITICAL" as const,
        priorityRank: 1,
        estimateValue: 2,
        estimateUnit: "HOURS" as const,
      },
      {
        id: "e",
        key: "TASK-005",
        status: "READY" as const,
        priority: "LOW" as const,
        priorityRank: 1,
        estimateValue: null,
        estimateUnit: "POINTS" as const,
      },
    ];
    const capped = selectSprintCandidates(tasks, new Set(["b"]), 20);
    expect(capped.selected.map((t) => t.id)).toEqual(["a", "e"]);
    expect(capped.skippedBlocked.map((t) => t.id)).toEqual(["b"]);
    expect(capped.committedHours).toBe(8);
    const uncapped = selectSprintCandidates(tasks, new Set(["b"]), null);
    expect(uncapped.selected.map((t) => t.id)).toEqual(["a", "c", "e"]);
    expect(uncapped.committedHours).toBe(24);
  });
});

describe("Stage 3.10.16 progress dashboard", () => {
  const base = "2026-01-05T09:00:00.000Z"; // Monday
  const pt = (over: Partial<ProgressTaskInput>): ProgressTaskInput => ({
    id: "t",
    kind: "TASK",
    status: "BACKLOG",
    estimateValue: null,
    estimateUnit: "HOURS",
    parentId: null,
    sprintId: null,
    createdAt: base,
    updatedAt: base,
    ...over,
  });
  const act = (taskId: string, status: string, at: string): ProgressActivityInput => ({
    taskId,
    action: "task.status_changed",
    afterJson: JSON.stringify({ status }),
    createdAt: at,
  });

  it("excludes cancelled from denominators and diverges weighted vs count rate", () => {
    const tasks: ProgressTaskInput[] = [
      pt({ id: "a", status: "DONE", estimateValue: 2, estimateUnit: "HOURS" }),
      pt({ id: "b", status: "READY", estimateValue: 6, estimateUnit: "HOURS" }),
      pt({ id: "c", status: "READY", estimateValue: null }),
      pt({ id: "d", status: "CANCELLED", estimateValue: 100, estimateUnit: "HOURS" }),
    ];
    const activities = [
      act("a", "IN_PROGRESS", "2026-01-05T10:00:00.000Z"),
      act("a", "DONE", "2026-01-05T14:00:00.000Z"),
    ];
    const d = computeProgressDashboard(tasks, activities);
    expect(d.totalTasks).toBe(4);
    expect(d.cancelledTasks).toBe(1);
    expect(d.doneTasks).toBe(1);
    // count rate: 1 done / 3 included = 1/3
    expect(d.completionRate).toBeCloseTo(1 / 3);
    // weighted: 2h done / (2+6)h estimated = 0.25 — diverges from count rate
    expect(d.weightedCompletionRate).toBeCloseTo(0.25);
    expect(d.estimatedHours).toBe(8);
    expect(d.remainingTasks).toBe(2);
    // cycle: IN_PROGRESS 10:00 -> DONE 14:00 = 4h; lead: created 09:00 -> DONE 14:00 = 5h
    expect(d.avgCycleHours).toBe(4);
    expect(d.avgLeadHours).toBe(5);
    expect(d.actualCycleHours).toBe(4);
    // throughput: 1 DONE event in one week span
    expect(d.throughputByWeek).toEqual([{ weekStart: "2026-01-05", count: 1 }]);
    expect(d.throughputPerWeek).toBe(1);
    // limitations: cancelled + unestimated noted
    const joined = d.limitations.join(" ");
    expect(joined).toContain("cancelled");
    expect(joined).toContain("no estimate");
  });

  it("reopened task counts by current status; throughput counts completion events", () => {
    const tasks: ProgressTaskInput[] = [
      pt({ id: "x", status: "IN_PROGRESS", estimateValue: 4, estimateUnit: "HOURS" }),
    ];
    const activities = [
      act("x", "IN_PROGRESS", "2026-01-05T10:00:00.000Z"),
      act("x", "DONE", "2026-01-06T10:00:00.000Z"),
      act("x", "IN_PROGRESS", "2026-01-07T10:00:00.000Z"), // reopened
      act("x", "DONE", "2026-01-08T10:00:00.000Z"),
    ];
    const d = computeProgressDashboard(tasks, activities);
    expect(d.doneTasks).toBe(0);
    expect(d.completionRate).toBe(0);
    expect(d.wipTasks).toBe(1);
    // cycle uses FIRST IN_PROGRESS -> FIRST DONE = 24h
    expect(d.avgCycleHours).toBe(24);
    // two DONE events, same week (Mon 2026-01-05) -> throughput 2
    expect(d.throughputByWeek).toEqual([{ weekStart: "2026-01-05", count: 2 }]);
    expect(d.throughputPerWeek).toBe(2);
  });

  it("burndown is monotonic non-increasing and excludes cancelled-on-day tasks", () => {
    const tasks: ProgressTaskInput[] = [
      pt({
        id: "a",
        status: "DONE",
        estimateValue: 3,
        estimateUnit: "HOURS",
        createdAt: "2026-01-04T09:00:00.000Z",
      }),
      pt({
        id: "b",
        status: "READY",
        estimateValue: 2,
        estimateUnit: "HOURS",
        createdAt: "2026-01-04T09:00:00.000Z",
      }),
      pt({
        id: "c",
        status: "CANCELLED",
        estimateValue: 5,
        estimateUnit: "HOURS",
        createdAt: "2026-01-04T09:00:00.000Z",
      }),
    ];
    const activities = [
      act("a", "DONE", "2026-01-07T12:00:00.000Z"),
      act("c", "CANCELLED", "2026-01-06T12:00:00.000Z"),
    ];
    const b = computeSprintBurndown(
      "s1",
      "2026-01-05T00:00:00.000Z",
      "2026-01-08T00:00:00.000Z",
      tasks,
      activities,
    );
    expect(b.sprintId).toBe("s1");
    const series = b.series;
    expect(series.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < series.length; i += 1) {
      expect(series[i]!.remaining).toBeLessThanOrEqual(series[i - 1]!.remaining);
    }
    // last day: only b remains
    expect(series[series.length - 1]!.remaining).toBe(1);
    expect(series[series.length - 1]!.remainingHours).toBe(2);
  });
});

describe("Stage 3.10.17 risk detection", () => {
  const now = "2026-01-12T09:00:00.000Z";
  const rt = (over: Partial<RiskTaskInput>): RiskTaskInput => ({
    id: "t",
    key: "TASK-001",
    kind: "TASK",
    status: "BACKLOG",
    priority: "MEDIUM",
    estimateValue: 4,
    estimateUnit: "HOURS",
    assigneeId: null,
    parentId: null,
    sprintId: null,
    dueDate: null,
    acceptanceCriteria: ["works"],
    updatedAt: "2026-01-12T08:00:00.000Z",
    ...over,
  });
  const act = (taskId: string, status: string, at: string): RiskActivityInput => ({
    taskId,
    action: "task.status_changed",
    afterJson: JSON.stringify({ status }),
    createdAt: at,
  });

  it("spec case: blocker blocked 4 days with 3 dependents -> one HIGH risk with exactly those impacted", () => {
    const blocker = rt({ id: "b10", key: "TASK-010", status: "BLOCKED" });
    const deps = ["d1", "d2", "d3"].map((id, i) =>
      rt({ id, key: `TASK-01${i + 1}`, status: "READY" }),
    );
    const edges = deps.map((d) => ({ fromTaskId: "b10", toTaskId: d.id, type: "BLOCKS" as const }));
    const activities = [
      act("b10", "IN_PROGRESS", "2026-01-07T09:00:00.000Z"),
      act("b10", "BLOCKED", "2026-01-08T09:00:00.000Z"), // 4 days before `now`
    ];
    const risks = detectRisks([blocker, ...deps], edges, activities, [], [], now);
    const blocked = risks.filter((r) => r.category === "blocked-dependency");
    expect(blocked).toHaveLength(1);
    expect(blocked[0]!.riskKey).toBe("blocked-dependency:b10");
    expect(blocked[0]!.severity).toBe("HIGH");
    expect([...blocked[0]!.impactedTaskIds].sort()).toEqual(["d1", "d2", "d3"]);
    expect(blocked[0]!.explanation).toContain("4 day");
  });

  it("sub-threshold: blocked 1 day is NOT flagged", () => {
    const blocker = rt({ id: "b1", key: "TASK-010", status: "BLOCKED" });
    const dep = rt({ id: "d1", status: "READY" });
    const risks = detectRisks(
      [blocker, dep],
      [{ fromTaskId: "b1", toTaskId: "d1", type: "BLOCKS" }],
      [act("b1", "BLOCKED", "2026-01-11T09:00:00.000Z")],
      [],
      [],
      now,
    );
    expect(risks.filter((r) => r.category === "blocked-dependency")).toEqual([]);
  });

  it("overload, overdue, stale, unassigned, unestimated, overcommit each detected once", () => {
    const user = "u1";
    const tasks: RiskTaskInput[] = [
      rt({ id: "o1", key: "TASK-101", status: "READY", assigneeId: user, estimateValue: 16 }),
      rt({
        id: "o2",
        key: "TASK-102",
        status: "IN_PROGRESS",
        assigneeId: user,
        estimateValue: 8,
        updatedAt: "2026-01-12T08:00:00.000Z",
      }),
      rt({
        id: "od",
        key: "TASK-103",
        status: "IN_PROGRESS",
        priority: "HIGH",
        assigneeId: "u9",
        dueDate: "2026-01-10T00:00:00.000Z",
        acceptanceCriteria: ["x"],
      }),
      rt({
        id: "st",
        key: "TASK-104",
        status: "IN_PROGRESS",
        updatedAt: "2025-12-20T09:00:00.000Z",
      }),
      rt({ id: "un", key: "TASK-105", status: "READY", priority: "CRITICAL", estimateValue: null }),
      rt({
        id: "sp",
        key: "TASK-106",
        status: "READY",
        sprintId: "s1",
        estimateValue: 30,
        acceptanceCriteria: ["x"],
      }),
    ];
    const activities = [act("o2", "IN_PROGRESS", "2026-01-12T08:00:00.000Z")];
    const risks = detectRisks(
      tasks,
      [],
      activities,
      [{ userId: user, capacityHours: 10 }],
      [{ id: "s1", name: "Sprint 1", capacityHours: 20 }],
      now,
    );
    const byCategory = (c: string) => risks.filter((r) => r.category === c);

    const overload = byCategory("overloaded-assignee");
    expect(overload).toHaveLength(1);
    expect(overload[0]!.riskKey).toBe("overloaded-assignee:u1");
    expect([...overload[0]!.impactedTaskIds].sort()).toEqual(["o1", "o2"]);

    expect(byCategory("overdue").map((r) => r.riskKey)).toEqual(["overdue:od"]);
    expect(byCategory("stale-wip").map((r) => r.riskKey)).toEqual(["stale-wip:st"]);
    expect(byCategory("unassigned").map((r) => r.riskKey)).toEqual(["unassigned:un"]);
    expect(byCategory("unestimated").map((r) => r.riskKey)).toEqual(["unestimated:un"]);

    const sprint = byCategory("sprint-overcommitment");
    expect(sprint).toHaveLength(1);
    expect(sprint[0]!.riskKey).toBe("sprint-overcommit:s1");
    expect(sprint[0]!.impactedTaskIds).toEqual(["sp"]);
  });
});

describe("Stage 3.10.19 requirement change impact", () => {
  const it2 = (over: Partial<ImpactTaskInput>): ImpactTaskInput => ({
    id: "t",
    key: "TASK-001",
    kind: "TASK",
    title: "Untitled",
    description: null,
    parentId: null,
    sprintId: null,
    sourceLinks: [],
    ...over,
  });
  const REQ = "req1";

  it("Google->Microsoft: direct on linked mentioners, possible for epic siblings + active-sprint linked, unrelated excluded", () => {
    const epic = it2({ id: "e1", key: "EPIC-1", kind: "EPIC", title: "Auth epic" });
    const tasks: ImpactTaskInput[] = [
      epic,
      it2({
        id: "t1",
        key: "TASK-001",
        title: "Google OAuth button",
        parentId: "e1",
        sourceLinks: [
          { kind: "REQUIREMENT", id: REQ },
          { kind: "MILESTONE", id: "m1" },
        ],
      }),
      it2({
        id: "t2",
        key: "TASK-002",
        title: "Sign-in tests",
        description: "Test Google sign-in flows",
        parentId: "e1",
        sourceLinks: [{ kind: "REQUIREMENT", id: REQ }],
      }),
      it2({
        id: "t3",
        key: "TASK-003",
        title: "Session timeout handling",
        parentId: "e1",
        sourceLinks: [{ kind: "REQUIREMENT", id: REQ }],
      }),
      it2({
        id: "t4",
        key: "TASK-004",
        title: "Google branding audit",
        parentId: "e1",
        sourceLinks: [],
      }),
      it2({
        id: "t5",
        key: "TASK-005",
        title: "OAuth error states",
        sprintId: "s1",
        sourceLinks: [{ kind: "REQUIREMENT", id: REQ }],
      }),
    ];
    const report = analyzeRequirementChange(
      "Users can sign in with Google OAuth",
      "Users can sign in with Microsoft OAuth",
      REQ,
      tasks,
      ["s1"],
    );
    expect(report.removedTerms).toEqual(["google"]);
    expect(report.addedTerms).toEqual(["microsoft"]);
    expect(report.directTaskIds).toEqual(["t1", "t2"]);
    expect(report.possibleTaskIds).toEqual(["t3", "t5"]);
    expect(report.directTaskIds).not.toContain("t4");
    expect(report.possibleTaskIds).not.toContain("t4");

    const byTaskField = Object.fromEntries(
      report.proposedChanges.map((c) => [`${c.taskId}#${c.field}`, c]),
    );
    expect(byTaskField["t1#title"]!.after).toBe("Microsoft OAuth button");
    expect(byTaskField["t1#title"]!.confidence).toBe(0.8);
    expect(byTaskField["t1#title"]!.changeId).toBe("t1#title");
    expect(byTaskField["t2#description"]!.after).toBe("Test Microsoft sign-in flows");
    expect(byTaskField["t2#description"]!.confidence).toBe(0.6);

    expect(report.consequences.activeSprintTaskIds).toEqual(["t5"]);
    expect(report.consequences.milestoneIds).toEqual(["m1"]);
    expect(report.consequences.warnings.join(" ")).toContain("milestone");
  });

  it("no added term -> flags direct tasks but proposes no text changes", () => {
    const tasks: ImpactTaskInput[] = [
      it2({
        id: "t1",
        key: "TASK-001",
        title: "Google OAuth button",
        sourceLinks: [{ kind: "REQUIREMENT", id: REQ }],
      }),
    ];
    const report = analyzeRequirementChange(
      "Users can sign in with Google OAuth",
      "Users can sign in with OAuth",
      REQ,
      tasks,
      [],
    );
    expect(report.removedTerms).toEqual(["google"]);
    expect(report.addedTerms).toEqual([]);
    expect(report.directTaskIds).toEqual(["t1"]);
    expect(report.proposedChanges).toEqual([]);
  });
});

describe("Stage 3.10.20 notification preferences + digest", () => {
  it("shouldNotify: missing kind enabled, explicit false suppressed", () => {
    expect(shouldNotify(null, "task.assigned")).toBe(true);
    expect(shouldNotify(undefined, "risk.detected")).toBe(true);
    expect(shouldNotify({}, "impact.pending")).toBe(true);
    expect(shouldNotify({ "task.assigned": false }, "task.assigned")).toBe(false);
    expect(shouldNotify({ "task.assigned": false }, "task.status_changed")).toBe(true);
    expect(shouldNotify({ "task.assigned": true }, "task.assigned")).toBe(true);
  });

  it("groupNotificationsByKind counts, tracks latest, sorts by count desc", () => {
    const mk = (id: string, kind: NotificationDto["kind"], createdAt: string): NotificationDto => ({
      id,
      kind,
      title: id,
      body: null,
      entityKind: "task",
      entityId: "t1",
      readAt: null,
      createdAt,
    });
    const digest = groupNotificationsByKind([
      mk("1", "task.assigned", "2026-01-05T09:00:00.000Z"),
      mk("2", "task.assigned", "2026-01-06T09:00:00.000Z"),
      mk("3", "risk.detected", "2026-01-07T09:00:00.000Z"),
      mk("4", "task.assigned", "2026-01-04T09:00:00.000Z"),
    ]);
    expect(digest).toEqual([
      { kind: "task.assigned", count: 3, latestAt: "2026-01-06T09:00:00.000Z" },
      { kind: "risk.detected", count: 1, latestAt: "2026-01-07T09:00:00.000Z" },
    ]);
    expect(groupNotificationsByKind([])).toEqual([]);
  });
});

describe("Stage 3.10.21 collaboration contracts", () => {
  it("parseMentions extracts ids, dedupes in order, ignores short tokens", () => {
    expect(parseMentions("hi @user-abcdefgh please")).toEqual(["user-abcdefgh"]);
    expect(parseMentions("@second-1 @first-1 @second-1 again")).toEqual(["second-1", "first-1"]);
    expect(parseMentions("email me@x.co or @ab short")).toEqual([]);
    expect(parseMentions("no mentions here")).toEqual([]);
    expect(parseMentions("@user_under-123 and @user-under2")).toEqual([
      "user_under-123",
      "user-under2",
    ]);
  });

  const cmt = (id: string, parentId: string | null, createdAt: string): TaskCommentDto => ({
    id,
    taskId: "t1",
    authorId: "u1",
    body: id,
    parentId,
    createdAt,
  });

  it("buildThreads nests replies, flattens deep chains, orphans become roots", () => {
    const roots = buildThreads([
      cmt("r1", null, "2026-01-01T00:00:00.000Z"),
      cmt("a", "r1", "2026-01-01T01:00:00.000Z"),
      cmt("b", "a", "2026-01-01T02:00:00.000Z"),
      cmt("r2", null, "2026-01-01T03:00:00.000Z"),
      cmt("orphan", "missing-parent", "2026-01-01T04:00:00.000Z"),
    ]);
    expect(roots.map((t) => t.comment.id)).toEqual(["r1", "r2", "orphan"]);
    expect(roots[0]?.replies.map((r) => r.id)).toEqual(["a", "b"]);
    expect(roots[1]?.replies).toEqual([]);
    expect(roots[2]?.replies).toEqual([]);
  });

  it("buildThreads of empty list is empty", () => {
    expect(buildThreads([])).toEqual([]);
  });
});

describe("Stage 3.10.22 import/export + integration contracts", () => {
  const rows: TaskExportRowInput[] = [
    {
      key: "CRM-1",
      title: "Alpha, with comma",
      kind: "TASK",
      type: "FEATURE_IMPLEMENTATION",
      status: "READY",
      priority: "HIGH",
      assigneeId: "user-123456",
      dueDate: "2026-02-01",
      estimateValue: 3,
      estimateUnit: "HOURS",
      estimateUncertain: false,
    },
    {
      key: "CRM-2",
      title: 'Beta "quoted" title',
      kind: "EPIC",
      type: "RESEARCH",
      status: "BACKLOG",
      priority: "LOW",
      assigneeId: null,
      dueDate: null,
      estimateValue: null,
      estimateUnit: "POINTS",
      estimateUncertain: true,
    },
  ];

  it("CSV export quotes specials and round-trips through import", () => {
    const csv = exportTasks(rows, "csv");
    expect(csv.split("\n")[0]).toContain("key,title,kind");
    expect(csv).toContain('"Alpha, with comma"');
    const parsed = parseTaskImport("csv", csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.totalRows).toBe(2);
    expect(parsed.rows.map((r) => r.title)).toEqual(["Alpha, with comma", 'Beta "quoted" title']);
    expect(parsed.rows[0]?.priority).toBe("HIGH");
    expect(parsed.rows[0]?.estimate).toEqual({ value: 3, unit: "HOURS", uncertain: false });
    expect(parsed.rows[0]?.assigneeId).toBe("user-123456");
    expect(parsed.rows[0]?.dueDate).toBe("2026-02-01");
    expect(parsed.rows[1]?.estimate).toBeUndefined();
  });

  it("JSON export round-trips; MD export escapes pipes and parses back", () => {
    const jsonParsed = parseTaskImport("json", exportTasks(rows, "json"));
    expect(jsonParsed.errors).toEqual([]);
    expect(jsonParsed.rows.map((r) => r.title)).toEqual(rows.map((r) => r.title));

    const pipeRows = [{ ...rows[0]!, title: "Has | pipe" }];
    const md = exportTasks(pipeRows, "md");
    expect(md).toContain("Has \\| pipe");
    const mdParsed = parseTaskImport("md", md);
    expect(mdParsed.errors).toEqual([]);
    expect(mdParsed.rows[0]?.title).toBe("Has | pipe");
  });

  it("import reports per-row errors and keeps valid siblings", () => {
    const csv = [
      "title,kind,type,priority,estimateValue,estimateUnit,estimateUncertain,dueDate",
      "Good one,TASK,FEATURE_IMPLEMENTATION,HIGH,2,HOURS,false,2026-03-01",
      ",TASK,FEATURE_IMPLEMENTATION,LOW,1,HOURS,false,",
      "Bad priority,TASK,FEATURE_IMPLEMENTATION,URGENT,1,HOURS,false,",
      "Bad estimate,TASK,FEATURE_IMPLEMENTATION,LOW,-5,HOURS,false,",
      "Bad unit,TASK,FEATURE_IMPLEMENTATION,LOW,1,WEEKS,false,",
      "Bad date,TASK,FEATURE_IMPLEMENTATION,LOW,1,HOURS,false,01/03/2026",
    ].join("\n");
    const parsed = parseTaskImport("csv", csv);
    expect(parsed.totalRows).toBe(6);
    expect(parsed.rows.map((r) => r.title)).toEqual(["Good one"]);
    expect(parsed.errors.map((e) => e.row)).toEqual([2, 3, 4, 5, 6]);
    expect(parsed.errors[0]?.message).toContain("title is required");
  });

  it("malformed JSON import yields a row-0 error, no rows", () => {
    const parsed = parseTaskImport("json", "{not json");
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.row).toBe(0);
  });

  it("integration state machine allows only legal transitions", () => {
    expect(canTransitionIntegration("NOT_CONNECTED", "CONNECTING")).toBe(true);
    expect(canTransitionIntegration("NOT_CONNECTED", "CONNECTED")).toBe(false);
    expect(canTransitionIntegration("CONNECTING", "CONNECTED")).toBe(true);
    expect(canTransitionIntegration("CONNECTING", "SYNCING")).toBe(false);
    expect(canTransitionIntegration("CONNECTED", "SYNCING")).toBe(true);
    expect(canTransitionIntegration("SYNCING", "CONNECTED")).toBe(true);
    expect(canTransitionIntegration("SYNCING", "DISCONNECTED")).toBe(true);
    expect(canTransitionIntegration("ERROR", "CONNECTING")).toBe(true);
    expect(canTransitionIntegration("ERROR", "CONNECTED")).toBe(false);
    expect(canTransitionIntegration("DISCONNECTED", "CONNECTING")).toBe(true);
    expect(canTransitionIntegration("DISCONNECTED", "CONNECTED")).toBe(false);
    expect(canTransitionIntegration("CONNECTED", "CONNECTED")).toBe(true);
  });
});
