import { describe, expect, it } from "vitest";
import {
  DECISION_LIFECYCLE_TRANSITIONS,
  createDecisionRecordInputSchema,
  createChangeRequestInputSchema,
  detectChange,
  diffSnapshots,
  isQueueWorthy,
  canDecisionsAgentToolRun,
  DECISIONS_AGENT_TOOL_VALUES,
  detectDrift,
  extractMentionHandles,
  renderDecisionReportMarkdown,
  resolveVersion,
  toDecisionLifecycleStatus,
  traverseImpact,
} from "./decisions.js";

describe("3.11 decision contracts", () => {
  it("normalizes legacy payload statuses onto the lifecycle", () => {
    expect(toDecisionLifecycleStatus("ACCEPTED")).toBe("APPROVED");
    expect(toDecisionLifecycleStatus("PROPOSED")).toBe("PROPOSED");
    expect(toDecisionLifecycleStatus("SUPERSEDED")).toBe("SUPERSEDED");
    expect(toDecisionLifecycleStatus(undefined)).toBe("DRAFT");
    expect(toDecisionLifecycleStatus("bogus")).toBe("DRAFT");
  });

  it("freezes transition maps with terminal states", () => {
    expect(DECISION_LIFECYCLE_TRANSITIONS.DRAFT).toContain("PROPOSED");
    expect(DECISION_LIFECYCLE_TRANSITIONS.IN_REVIEW).toContain("APPROVED");
    expect(DECISION_LIFECYCLE_TRANSITIONS.APPROVED).not.toContain("IN_REVIEW");
    expect(DECISION_LIFECYCLE_TRANSITIONS.ARCHIVED).toHaveLength(0);
  });

  it("validates create inputs strictly", () => {
    expect(
      createDecisionRecordInputSchema.safeParse({ title: "Use invites", choice: "Invite-only" })
        .success,
    ).toBe(true);
    expect(createDecisionRecordInputSchema.safeParse({ title: "x", unknownField: 1 }).success).toBe(
      false,
    );
    expect(
      createChangeRequestInputSchema.safeParse({ title: "Remove WhatsApp", reason: "Scope cut" })
        .success,
    ).toBe(true);
    expect(createChangeRequestInputSchema.safeParse({ title: "No reason" }).success).toBe(false);
  });
});

describe("3.11.13 detection engine", () => {
  it("treats punctuation/whitespace-only text edits as cosmetic (no diff)", () => {
    const changes = diffSnapshots(
      { description: "Use invite-links, please!" },
      { description: "use  invite links please" },
    );
    expect(changes).toEqual([]);
    const result = detectChange({
      before: { description: "Use invite-links, please!" },
      after: { description: "use  invite links please" },
    });
    expect(result.materiality).toBe("COSMETIC");
    expect(isQueueWorthy(result)).toBe(false);
  });

  it("classifies material-field changes as MATERIAL with inferred category", () => {
    const result = detectChange({
      entityType: "DECISION",
      before: { title: "Use invites", status: "DRAFT" },
      after: { title: "Open signups", status: "DRAFT" },
    });
    expect(result.materiality).toBe("MATERIAL");
    expect(result.category).toBe("SCOPE");
    expect(isQueueWorthy(result)).toBe(true);
  });

  it("classifies lifecycle exit from APPROVED as CRITICAL", () => {
    const result = detectChange({
      before: { status: "APPROVED", title: "Use invites" },
      after: { status: "SUPERSEDED", title: "Use invites" },
    });
    expect(result.materiality).toBe("CRITICAL");
  });

  it("classifies selected-alternative switch on an APPROVED decision as CRITICAL", () => {
    const result = detectChange({
      before: { status: "APPROVED", selectedAlternativeId: "alt-a" },
      after: { status: "APPROVED", selectedAlternativeId: "alt-b" },
    });
    expect(result.materiality).toBe("CRITICAL");
    expect(result.category).toBe("TECHNICAL_DECISION");
  });

  it("classifies meaningful description edits and link additions as MINOR", () => {
    const textOnly = detectChange({
      before: { description: "Invite-only beta for staff" },
      after: { description: "Public beta with waitlist" },
    });
    expect(textOnly.materiality).toBe("MINOR");

    const linkOnly = detectChange({
      before: { title: "Use invites" },
      after: { title: "Use invites" },
      relationshipDelta: { added: ["SUPPORTS:req-1"], removed: [] },
    });
    expect(linkOnly.materiality).toBe("MINOR");
    expect(linkOnly.category).toBe("DEPENDENCY");
  });

  it("escalates relationship removal from an APPROVED entity to MATERIAL", () => {
    const result = detectChange({
      before: { status: "APPROVED", title: "Use invites" },
      after: { status: "APPROVED", title: "Use invites" },
      relationshipDelta: { added: [], removed: ["RELATES_TO:goal-1"] },
    });
    expect(result.materiality).toBe("MATERIAL");
  });

  it("records added/removed fields in the diff", () => {
    const changes = diffSnapshots({ a: 1, b: 2 }, { a: 1, c: 3 });
    expect(changes).toEqual([
      { field: "b", kind: "removed", before: 2 },
      { field: "c", kind: "added", after: 3 },
    ]);
  });
});

describe("3.11.14 impact traversal", () => {
  const info = new Map([
    ["req-1", { type: "REQUIREMENT", title: "Invite flow" }],
    ["task-1", { type: "TASK", title: "Build invites" }],
    ["doc-1", { type: "DOCUMENT", title: "Onboarding doc" }],
    ["goal-1", { type: "GOAL", title: "Launch MVP" }],
  ]);
  const edges = [
    { sourceId: "dec-1", targetId: "req-1", type: "AFFECTS" },
    { sourceId: "task-1", targetId: "req-1", type: "IMPLEMENTS" },
    { sourceId: "doc-1", targetId: "task-1", type: "REFERENCES" },
    { sourceId: "goal-1", targetId: "dec-1", type: "RELATES_TO", verificationStatus: "SUPPORTED" },
  ];

  it("classifies DIRECT vs INDIRECT by depth, both directions", () => {
    const report = traverseImpact({ roots: ["dec-1"], edges, entityInfo: info });
    const byId = new Map(report.nodes.map((n) => [n.entityId, n]));
    expect(byId.get("req-1")?.level).toBe("DIRECT");
    expect(byId.get("req-1")?.direction).toBe("OUTGOING");
    expect(byId.get("task-1")?.level).toBe("INDIRECT");
    expect(byId.get("doc-1")?.level).toBe("INDIRECT");
    expect(byId.get("doc-1")?.depth).toBe(3);
  });

  it("upgrades SUPPORTED-verified neighbors to CONFIRMED", () => {
    const report = traverseImpact({ roots: ["dec-1"], edges, entityInfo: info });
    const goal = report.nodes.find((n) => n.entityId === "goal-1");
    expect(goal?.level).toBe("CONFIRMED");
    expect(goal?.direction).toBe("INCOMING");
  });

  it("marks explicit change-operation targets CONFIRMED", () => {
    const report = traverseImpact({
      roots: ["dec-1"],
      edges,
      entityInfo: info,
      confirmedIds: ["task-1"],
    });
    expect(report.nodes.find((n) => n.entityId === "task-1")?.level).toBe("CONFIRMED");
  });

  it("layers POTENTIAL nodes from semantic edges without overriding traversal", () => {
    const report = traverseImpact({
      roots: ["dec-1"],
      edges,
      entityInfo: new Map(info).set("canvas-1", { type: "CANVAS", title: "Flow diagram" }),
      potentialEdges: [
        { sourceId: "dec-1", targetId: "canvas-1", type: "RELATES_TO" },
        { sourceId: "dec-1", targetId: "req-1", type: "RELATES_TO" },
      ],
    });
    expect(report.nodes.find((n) => n.entityId === "canvas-1")?.level).toBe("POTENTIAL");
    expect(report.nodes.find((n) => n.entityId === "req-1")?.level).toBe("DIRECT");
  });

  it("is cycle-safe and depth-capped", () => {
    const cyclic = [
      ...edges,
      { sourceId: "req-1", targetId: "dec-1", type: "SUPPORTED_BY" },
      { sourceId: "task-1", targetId: "doc-1", type: "BLOCKS" },
    ];
    const report = traverseImpact({
      roots: ["dec-1"],
      edges: cyclic,
      entityInfo: info,
      maxDepth: 2,
    });
    expect(report.nodes.map((n) => n.entityId).sort()).toEqual(["goal-1", "req-1", "task-1"]);
    expect(report.truncated).toBe(true);
  });

  it("flags conflict edges and unresolved entities", () => {
    const report = traverseImpact({
      roots: ["dec-1"],
      edges: [
        { sourceId: "dec-1", targetId: "req-1", type: "EXCLUDES" },
        { sourceId: "dec-1", targetId: "ghost-1", type: "AFFECTS" },
      ],
      entityInfo: info,
    });
    expect(report.conflicts).toEqual([
      {
        entityId: "req-1",
        viaType: "EXCLUDES",
        reason: "reached via EXCLUDES from changed entity",
      },
    ]);
    expect(report.nodes.find((n) => n.entityId === "ghost-1")?.level).toBe("UNRESOLVED");
    expect(report.unknowns).toContain("entity ghost-1 details unavailable");
  });
});

describe("3.11.18 time-travel version resolution", () => {
  it("resolves exact recorded versions", () => {
    expect(resolveVersion([1, 2, 3], 2)).toEqual({ resolvedVersion: 2, exact: true, gaps: [] });
    expect(resolveVersion([1, 2, 3], null).resolvedVersion).toBe(3);
  });

  it("falls back to nearest earlier with explicit gaps", () => {
    const r = resolveVersion([1, 2, 4, 7], 6);
    expect(r.resolvedVersion).toBe(4);
    expect(r.exact).toBe(false);
    expect(r.gaps).toContain("version 3 was never recorded");
    expect(r.gaps).toContain("version 5 was never recorded");
    expect(r.gaps).toContain("version 6 was never recorded");
  });

  it("flags requests beyond the latest recorded version", () => {
    const r = resolveVersion([1, 2], 5);
    expect(r.resolvedVersion).toBe(2);
    expect(r.gaps.some((g) => g.includes("beyond the latest"))).toBe(true);
  });

  it("handles empty histories honestly", () => {
    expect(resolveVersion([], 1)).toEqual({
      resolvedVersion: 0,
      exact: false,
      gaps: ["no recorded revisions"],
    });
  });
});
describe("3.11.19 drift detectors", () => {
  const base = {
    decisions: [
      { id: "d1", title: "Use WhatsApp", lifecycleStatus: "APPROVED" },
      { id: "d2", title: "No WhatsApp", lifecycleStatus: "APPROVED" },
      { id: "d3", title: "Old SMS plan", lifecycleStatus: "SUPERSEDED" },
    ],
    requirements: [
      { id: "r1", title: "WhatsApp opt-in", scope: "OUT_OF_SCOPE" },
      { id: "r2", title: "Email receipts", scope: "IN_SCOPE" },
    ],
    roadmapItems: [{ id: "i1", title: "Phase 2 item" }],
    tasks: [
      { id: "t1", title: "SMS gateway task", status: "ACTIVE" },
      { id: "t2", title: "Archived cleanup", status: "ARCHIVED" },
    ],
    edges: [
      { sourceId: "d1", targetId: "d2", type: "EXCLUDES" },
      { sourceId: "t1", targetId: "d3", type: "SUPPORTS" },
      { sourceId: "t2", targetId: "d3", type: "SUPPORTS" },
      { sourceId: "r1", targetId: "i1", type: "IMPLEMENTS" },
      { sourceId: "r2", targetId: "d3", type: "REFERENCES" },
      { sourceId: "r2", targetId: "d1", type: "REFERENCES" },
    ],
  };

  it("detects all four drift kinds and skips archived tasks", () => {
    const kinds = detectDrift(base)
      .map((f) => f.kind)
      .sort();
    expect(kinds).toEqual([
      "ACTIVE_TASK_ON_SUPERSEDED",
      "CONTRADICTORY_APPROVALS",
      "EXCLUDED_ITEM_IN_ROADMAP",
      "STALE_REFERENCE",
    ]);
  });

  it("does not flag healthy graphs", () => {
    const healthy = detectDrift({
      ...base,
      decisions: base.decisions.map((d) => ({ ...d, lifecycleStatus: "APPROVED" })),
      requirements: base.requirements.map((r) => ({ ...r, scope: "IN_SCOPE" })),
      edges: base.edges.filter((e) => e.type !== "EXCLUDES"),
    });
    expect(healthy).toEqual([]);
  });

  it("dedupes repeated edges", () => {
    const dup = detectDrift({ ...base, edges: [...base.edges, ...base.edges] });
    expect(dup.length).toBe(detectDrift(base).length);
  });
});
describe("3.11.20 decisions agent governance matrix", () => {
  it("exposes exactly the 14 blueprint tools — no approve/apply tool exists", () => {
    expect(DECISIONS_AGENT_TOOL_VALUES).toHaveLength(14);
    const joined = DECISIONS_AGENT_TOOL_VALUES.join(" ");
    expect(joined).not.toContain("approve");
    expect(joined).not.toContain("apply");
  });

  it("ASK allows read-only tools and denies persisting tools", () => {
    expect(canDecisionsAgentToolRun("ASK", "decision.search")).toBe(true);
    expect(canDecisionsAgentToolRun("ASK", "decision.challenge")).toBe(true);
    expect(canDecisionsAgentToolRun("ASK", "change.get_status")).toBe(true);
    expect(canDecisionsAgentToolRun("ASK", "decision.create_draft")).toBe(false);
    expect(canDecisionsAgentToolRun("ASK", "change.submit_review")).toBe(false);
    expect(canDecisionsAgentToolRun("ASK", "change.analyze_impact")).toBe(false);
  });

  it("PLAN allows read/compute but nothing persists", () => {
    expect(canDecisionsAgentToolRun("PLAN", "decision.compare_alternatives")).toBe(true);
    expect(canDecisionsAgentToolRun("PLAN", "change.simulate")).toBe(false);
    expect(canDecisionsAgentToolRun("PLAN", "change.generate_operations")).toBe(false);
    expect(canDecisionsAgentToolRun("PLAN", "change.create_request")).toBe(false);
  });

  it("AGENT allows all 14 tools (drafts only — governance stays human)", () => {
    for (const tool of DECISIONS_AGENT_TOOL_VALUES) {
      expect(canDecisionsAgentToolRun("AGENT", tool)).toBe(true);
    }
  });
});
describe("3.11.21 mention extraction", () => {
  it("extracts email and id handles, deduped", () => {
    expect(extractMentionHandles("ping @ada@example.com and @ada@example.com plus @u123")).toEqual([
      "ada@example.com",
      "u123",
    ]);
  });

  it("ignores bare @ and short tokens", () => {});
  describe("3.11.21 report markdown rendering", () => {
    it("renders title, sections, facts disclaimer", () => {
      const md = renderDecisionReportMarkdown({
        kind: "RECORD",
        projectId: "p1",
        subjectId: "d1",
        title: "Decision record: DEC-1",
        generatedAt: "2026-12-24T00:00:00.000Z",
        sections: [{ heading: "Decision", lines: ["Status: APPROVED"] }],
        facts: {},
      });
      expect(md).toContain("# Decision record: DEC-1");
      expect(md).toContain("## Decision");
      expect(md).toContain("- Status: APPROVED");
      expect(md).toContain("no approvals or actions are implied");
    });
    expect(extractMentionHandles("mail me @ home @x")).toEqual([]);
  });
});
