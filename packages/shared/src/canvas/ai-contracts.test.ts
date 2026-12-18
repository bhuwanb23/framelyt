import { describe, expect, it } from "vitest";
import { applyVisualOperations, CanvasOperationError } from "./apply-operations.js";
import { buildSelectionContext, elementLabel } from "./selection-context.js";
import { computeLinkState, collectLinkedEntityIds } from "./brain-links.js";
import { conversionKindsForCanvasType, getCanvasConversion } from "./conversions.js";
import { generatedDiagramOutputSchema } from "./ai.js";
import type { CanvasDocument } from "./connection.js";

function flowDoc(): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: [
      {
        id: "start",
        type: "node",
        position: { x: 0, y: 0 },
        content: { label: "Start", nodeKind: "START" },
      },
      {
        id: "verify",
        type: "node",
        position: { x: 300, y: 0 },
        content: { label: "Verify email", nodeKind: "PROCESS" },
      },
      {
        id: "end",
        type: "node",
        position: { x: 600, y: 0 },
        content: { label: "End", nodeKind: "END" },
      },
      {
        id: "note-1",
        type: "sticky",
        position: { x: 0, y: 200 },
        content: { text: "research theme" },
      },
    ],
    connections: [
      {
        id: "e1",
        fromElementId: "start",
        toElementId: "verify",
        kind: "CURVED",
        style: "SOLID",
        startArrow: "NONE",
        endArrow: "ARROW",
      },
      {
        id: "e2",
        fromElementId: "verify",
        toElementId: "end",
        kind: "CURVED",
        style: "SOLID",
        startArrow: "NONE",
        endArrow: "ARROW",
      },
    ],
  };
}

describe("applyVisualOperations (3.6.9)", () => {
  it("adds, updates, moves and connects without touching unrelated elements", () => {
    const doc = flowDoc();
    const next = applyVisualOperations(doc, {
      baseRevision: 3,
      operations: [
        {
          kind: "UPDATE_ELEMENT",
          elementId: "verify",
          patch: { content: { label: "Verify email (optional)" } },
        },
        {
          kind: "ADD_ELEMENT",
          element: {
            id: "recovery",
            type: "node",
            position: { x: 300, y: 200 },
            content: { label: "Resend verification", nodeKind: "PROCESS" },
          },
        },
        {
          kind: "CONNECT",
          connection: {
            id: "e3",
            fromElementId: "verify",
            toElementId: "recovery",
            kind: "CURVED",
            style: "DASHED",
            startArrow: "NONE",
            endArrow: "ARROW",
          },
        },
      ],
    });
    expect(next.elements.find((e) => e.id === "start")).toEqual(doc.elements[0]);
    expect(next.elements.find((e) => e.id === "end")).toEqual(doc.elements[2]);
    const verify = next.elements.find((e) => e.id === "verify");
    expect(verify?.type === "node" && verify.content.label).toBe("Verify email (optional)");
    expect(next.connections).toHaveLength(3);
    // Source document untouched (pure applier).
    expect(doc.elements).toHaveLength(4);
  });

  it("rejects unknown ids, duplicate adds and schema-breaking patches", () => {
    const doc = flowDoc();
    expect(() =>
      applyVisualOperations(doc, {
        baseRevision: 1,
        operations: [{ kind: "REMOVE_ELEMENT", elementId: "ghost" }],
      }),
    ).toThrow(CanvasOperationError);
    expect(() =>
      applyVisualOperations(doc, {
        baseRevision: 1,
        operations: [
          {
            kind: "ADD_ELEMENT",
            element: {
              id: "start",
              type: "node",
              position: { x: 0, y: 0 },
              content: { label: "Dup", nodeKind: "PROCESS" },
            },
          },
        ],
      }),
    ).toThrow(/duplicate/);
    expect(() =>
      applyVisualOperations(doc, {
        baseRevision: 1,
        operations: [
          {
            kind: "UPDATE_ELEMENT",
            elementId: "start",
            patch: { content: { nodeKind: "NOT_A_KIND" } },
          },
        ],
      }),
    ).toThrow();
  });

  it("confines mutations to the allowed set in selection mode (3.6.10)", () => {
    const doc = flowDoc();
    const ctx = buildSelectionContext(doc, { elementIds: ["verify"], connectionIds: [] });
    expect(ctx.allowedTargetIds.has("start")).toBe(true); // 1-hop neighbor
    expect(ctx.allowedTargetIds.has("note-1")).toBe(false);
    expect(() =>
      applyVisualOperations(
        doc,
        {
          baseRevision: 1,
          operations: [
            { kind: "UPDATE_ELEMENT", elementId: "note-1", patch: { content: { text: "hacked" } } },
          ],
        },
        { allowedTargetIds: ctx.allowedTargetIds },
      ),
    ).toThrow(/outside/);
  });

  it("groups, ungroups and links entities", () => {
    const doc = flowDoc();
    const grouped = applyVisualOperations(doc, {
      baseRevision: 1,
      operations: [
        {
          kind: "GROUP_ELEMENTS",
          elementIds: ["start", "verify"],
          frameElement: {
            id: "lane-1",
            type: "frame",
            position: { x: 0, y: 0 },
            content: { title: "Onboarding" },
          },
        },
        {
          kind: "LINK_ENTITY",
          elementId: "verify",
          productEntityId: "ent-1",
          entityType: "REQUIREMENT",
          linkMode: "PINNED",
          referencedVersion: 2,
          lastSyncedVersion: 2,
        },
      ],
    });
    expect(grouped.elements.find((e) => e.id === "verify")?.groupId).toBe("lane-1");
    expect(grouped.elements.find((e) => e.id === "verify")?.linkMode).toBe("PINNED");
    const ungrouped = applyVisualOperations(grouped, {
      baseRevision: 2,
      operations: [{ kind: "UNGROUP", groupId: "lane-1" }],
    });
    expect(ungrouped.elements.some((e) => e.id === "lane-1")).toBe(false);
    expect(ungrouped.elements.find((e) => e.id === "verify")?.groupId).toBeNull();
  });
});

describe("brain link state (3.6.11/3.6.12)", () => {
  const el = {
    id: "n1",
    type: "node" as const,
    position: { x: 0, y: 0 },
    content: { label: "Verify", nodeKind: "PROCESS" as const },
    productEntityId: "ent-1",
    entityType: "REQUIREMENT" as const,
    linkMode: "PINNED" as const,
    referencedVersion: 2,
    lastSyncedVersion: 2,
  };

  it("flags stale when the entity version advanced past the pinned version", () => {
    const state = computeLinkState(el, {
      id: "ent-1",
      type: "REQUIREMENT",
      title: "Email verification",
      status: "ACTIVE",
      version: 3,
    });
    expect(state.stale).toBe(true);
    expect(state.broken).toBe(false);
  });

  it("flags broken for missing or archived entities, never stale", () => {
    expect(computeLinkState(el, null).broken).toBe(true);
    expect(
      computeLinkState(el, {
        id: "ent-1",
        type: "REQUIREMENT",
        title: "Old",
        status: "ARCHIVED",
        version: 9,
      }).stale,
    ).toBe(false);
  });

  it("collects linked ids from elements and connections", () => {
    const doc = flowDoc();
    doc.elements[0]!.productEntityId = "ent-1";
    doc.connections[0]!.productEntityId = "ent-2";
    expect(collectLinkedEntityIds(doc).sort()).toEqual(["ent-1", "ent-2"]);
  });
});

describe("conversions + generation contracts (3.6.8/3.6.13)", () => {
  it("maps canvas types to conversion kinds", () => {
    expect(conversionKindsForCanvasType("MIND_MAP").map((c) => c.kind)).toContain("FEATURE_LIST");
    expect(conversionKindsForCanvasType("USER_FLOW").map((c) => c.kind)).toContain("USER_STORIES");
    expect(getCanvasConversion("TECH_SPEC")?.documentType).toBe("TECHNICAL_SPEC");
  });

  it("accepts a generated diagram output and rejects empty nodes", () => {
    const ok = generatedDiagramOutputSchema.safeParse({
      nodes: [{ key: "a", label: "A" }],
      edges: [],
      assumptions: ["x"],
    });
    expect(ok.success).toBe(true);
    expect(generatedDiagramOutputSchema.safeParse({ nodes: [], edges: [] }).success).toBe(false);
  });

  it("labels elements for prompts", () => {
    const doc = flowDoc();
    expect(elementLabel(doc.elements[1]!)).toBe("Verify email");
    expect(elementLabel(doc.elements[3]!)).toBe("research theme");
  });
});
