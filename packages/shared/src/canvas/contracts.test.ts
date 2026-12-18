import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  canvasConnectionSchema,
  canvasDocumentSchema,
  createCanvasRequestSchema,
  defaultRendererForCanvasType,
  emptyCanvasDocument,
  instantiateCanvasFromTemplateRequestSchema,
  saveCanvasRevisionRequestSchema,
  validateCanvasDocument,
  visualOperationBatchSchema,
  type CanvasBackground,
  type CanvasDocument,
  type CanvasElement,
} from "./../canvas.js";

type ConnectionInput = z.input<typeof canvasConnectionSchema>;

/**
 * 3.6.1 gates: one document schema describes both renderer kinds, and
 * cross-reference validation rejects unknown targets, duplicate ids and
 * bad ports (the same pure check the API enforces on every save).
 */
function doc(partial: {
  elements?: CanvasElement[];
  connections?: ConnectionInput[];
  background?: CanvasBackground;
}): CanvasDocument {
  return canvasDocumentSchema.parse({
    schemaVersion: 1,
    elements: [],
    connections: [],
    ...partial,
  });
}

const nodeA = {
  id: "node-a",
  type: "node" as const,
  position: { x: 0, y: 0 },
  content: {
    label: "Start",
    nodeKind: "START" as const,
    ports: [{ id: "out", side: "BOTTOM" as const }],
  },
};
const nodeB = {
  id: "node-b",
  type: "node" as const,
  position: { x: 0, y: 160 },
  content: { label: "End", nodeKind: "END" as const, ports: [{ id: "in", side: "TOP" as const }] },
};

describe("canvas document schema (3.6.1)", () => {
  it("parses a structured document with nodes, ports and a labelled edge", () => {
    const parsed = doc({
      elements: [nodeA, nodeB],
      connections: [
        {
          id: "edge-1",
          fromElementId: "node-a",
          toElementId: "node-b",
          fromPortId: "out",
          toPortId: "in",
          label: "next",
        },
      ],
    });
    expect(parsed.elements).toHaveLength(2);
    expect(parsed.connections[0]?.kind).toBe("CURVED");
    expect(validateCanvasDocument(parsed)).toEqual([]);
  });

  it("parses a freeform document with sticky, shape, draw and a product card", () => {
    const parsed = doc({
      elements: [
        {
          id: "s1",
          type: "sticky",
          position: { x: 10, y: 10 },
          content: { text: "Idea", color: "#ffd966" },
        },
        {
          id: "sh1",
          type: "shape",
          position: { x: 200, y: 10 },
          size: { width: 120, height: 80 },
          content: { shape: "RECTANGLE", label: "Box" },
        },
        {
          id: "d1",
          type: "draw",
          position: { x: 0, y: 200 },
          content: {
            points: [
              { x: 0, y: 0 },
              { x: 40, y: 12 },
            ],
            strokeWidth: 3,
          },
        },
        {
          id: "card1",
          type: "product-card",
          position: { x: 200, y: 200 },
          productEntityId: "req-1",
          content: {
            entityType: "REQUIREMENT",
            snapshot: { title: "Email verification", status: "DRAFT", priority: "HIGH" },
          },
        },
      ],
      connections: [{ id: "c1", fromElementId: "s1", toElementId: "sh1", kind: "STRAIGHT" }],
    });
    expect(validateCanvasDocument(parsed)).toEqual([]);
  });

  it("flags duplicate ids, missing targets, self-loops and bad ports", () => {
    const parsed = doc({
      elements: [nodeA, nodeA, nodeB],
      connections: [
        { id: "e1", fromElementId: "node-a", toElementId: "ghost" },
        { id: "e1", fromElementId: "node-a", toElementId: "node-a" },
        { id: "e3", fromElementId: "node-a", toElementId: "node-b", toPortId: "nope" },
      ],
    });
    const errors = validateCanvasDocument(parsed).join(" ");
    expect(errors).toContain('Duplicate element id "node-a"');
    expect(errors).toContain('missing to-element "ghost"');
    expect(errors).toContain('Duplicate connection id "e1"');
    expect(errors).toContain("joins element");
    expect(errors).toContain('unknown to-port "nope"');
  });

  it("flags group references that are missing or not frames", () => {
    const parsed = doc({
      elements: [
        {
          id: "t1",
          type: "text",
          position: { x: 0, y: 0 },
          groupId: "missing-frame",
          content: { text: "hi" },
        },
        {
          id: "t2",
          type: "text",
          position: { x: 9, y: 9 },
          groupId: "t1",
          content: { text: "in text" },
        },
      ],
    });
    const errors = validateCanvasDocument(parsed).join(" ");
    expect(errors).toContain('references missing group "missing-frame"');
    expect(errors).toContain("is not a frame element");
  });

  it("rejects unknown element content via the discriminated union", () => {
    const bad = canvasDocumentSchema.safeParse({
      schemaVersion: 1,
      elements: [{ id: "x", type: "hologram", position: { x: 0, y: 0 }, content: {} }],
      connections: [],
    });
    expect(bad.success).toBe(false);
  });
});

describe("renderer routing + service contracts (3.6.1)", () => {
  it("routes structured types to the diagram renderer and freeform to the whiteboard", () => {
    expect(defaultRendererForCanvasType("FREEFORM")).toBe("FREEFORM_SVG");
    expect(defaultRendererForCanvasType("CUSTOM")).toBe("FREEFORM_SVG");
    expect(defaultRendererForCanvasType("USER_FLOW")).toBe("STRUCTURED_SVG");
    expect(defaultRendererForCanvasType("MIND_MAP")).toBe("STRUCTURED_SVG");
  });

  it("empty document is valid; create/save requests parse with defaults", () => {
    expect(validateCanvasDocument(emptyCanvasDocument())).toEqual([]);
    const created = createCanvasRequestSchema.parse({ title: "Journey" });
    expect(created.canvasType).toBe("FREEFORM");
    const save = saveCanvasRevisionRequestSchema.parse({
      expectedRevision: 1,
      document: emptyCanvasDocument(),
    });
    expect(save.expectedRevision).toBe(1);
    expect(
      saveCanvasRevisionRequestSchema.safeParse({ document: emptyCanvasDocument() }).success,
    ).toBe(false);
  });

  it("operation batches carry baseRevision and validate members", () => {
    const batch = visualOperationBatchSchema.parse({
      baseRevision: 3,
      operations: [
        { kind: "ADD_ELEMENT", element: nodeA },
        {
          kind: "CONNECT",
          connection: { id: "e1", fromElementId: "node-a", toElementId: "node-b" },
        },
        { kind: "MOVE_ELEMENT", elementId: "node-a", position: { x: 5, y: 6 } },
      ],
    });
    expect(batch.operations).toHaveLength(3);
    expect(
      visualOperationBatchSchema.safeParse({ baseRevision: 0, operations: [{ kind: "BOGUS" }] })
        .success,
    ).toBe(false);
  });

  it("template instantiate request parses", () => {
    expect(
      instantiateCanvasFromTemplateRequestSchema.parse({
        templateId: "user-journey",
        title: "Booking",
      }).title,
    ).toBe("Booking");
  });
});
