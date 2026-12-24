import { describe, expect, it } from "vitest";
import {
  DECISION_LIFECYCLE_TRANSITIONS,
  createDecisionRecordInputSchema,
  createChangeRequestInputSchema,
  detectChange,
  diffSnapshots,
  isQueueWorthy,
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
