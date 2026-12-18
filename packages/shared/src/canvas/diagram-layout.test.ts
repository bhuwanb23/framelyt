import { describe, expect, it } from "vitest";
import type { CanvasDocument } from "./connection.js";
import type { CanvasElement } from "./element.js";
import { layoutDiagram, layoutPositions } from "./diagram-layout.js";
import { isCleanDiagram, validateDiagram } from "./diagram-validation.js";

function node(
  id: string,
  label: string,
  kind: "START" | "END" | "PROCESS" = "PROCESS",
  x = 0,
  y = 0,
): CanvasElement {
  return {
    id,
    type: "node",
    position: { x, y },
    content: {
      label,
      nodeKind: kind,
      ports: [
        { id: "in", side: "LEFT" },
        { id: "out", side: "RIGHT" },
      ],
    },
  };
}

function conn(id: string, from: string, to: string): CanvasDocument["connections"][number] {
  return {
    id,
    fromElementId: from,
    toElementId: to,
    fromPortId: "out",
    toPortId: "in",
    kind: "ELBOW",
    style: "SOLID",
    startArrow: "NONE",
    endArrow: "ARROW",
  };
}

function flowDoc(): CanvasDocument {
  return {
    schemaVersion: 1,
    elements: [
      node("a", "Start", "START", 999, 999),
      node("b", "Review", "PROCESS", 999, 999),
      node("c", "Ship", "END", 999, 999),
      { id: "s1", type: "sticky", position: { x: 5, y: 6 }, content: { text: "note" } },
    ],
    connections: [conn("e1", "a", "b"), conn("e2", "b", "c")],
  };
}

describe("layoutPositions LAYERED", () => {
  it("layers by longest path, left to right", () => {
    const pos = layoutPositions(flowDoc(), "LAYERED");
    expect(pos.get("a")!.x).toBeLessThan(pos.get("b")!.x);
    expect(pos.get("b")!.x).toBeLessThan(pos.get("c")!.x);
  });

  it("terminates on cycles and still positions every node", () => {
    const doc: CanvasDocument = {
      schemaVersion: 1,
      elements: [node("a", "A"), node("b", "B")],
      connections: [conn("e1", "a", "b"), conn("e2", "b", "a")],
    };
    const pos = layoutPositions(doc, "LAYERED");
    expect(pos.size).toBe(2);
    expect(pos.get("a")).toBeDefined();
    expect(pos.get("b")).toBeDefined();
  });

  it("is deterministic for equal inputs", () => {
    const one = layoutPositions(flowDoc(), "LAYERED");
    const two = layoutPositions(flowDoc(), "LAYERED");
    expect(one).toEqual(two);
  });
});

describe("layoutPositions GRID / RADIAL", () => {
  it("grid places every node at a distinct cell", () => {
    const pos = layoutPositions(flowDoc(), "GRID");
    const keys = [...pos.values()].map((p) => `${p.x},${p.y}`);
    expect(new Set(keys).size).toBe(3);
  });

  it("radial centers the root and rings the rest", () => {
    const pos = layoutPositions(flowDoc(), "RADIAL");
    expect(pos.get("a")).toEqual({ x: 480, y: 340 });
    const dist = (id: string) => {
      const p = pos.get(id)!;
      return Math.hypot(p.x - 480, p.y - 340);
    };
    expect(dist("b")).toBeCloseTo(220, 0);
    expect(dist("c")).toBeGreaterThan(dist("b"));
  });

  it("radial places disconnected nodes on an outer ring", () => {
    const doc = flowDoc();
    doc.elements.push(node("z", "Alone"));
    const pos = layoutPositions(doc, "RADIAL");
    expect(pos.get("z")).toBeDefined();
    expect(pos.size).toBe(4);
  });
});

describe("layoutDiagram", () => {
  it("replaces node positions but preserves connections and non-nodes", () => {
    const doc = flowDoc();
    const next = layoutDiagram(doc, "LAYERED");
    const a = next.elements.find((el) => el.id === "a")!;
    expect(a.position).not.toEqual({ x: 999, y: 999 });
    const sticky = next.elements.find((el) => el.id === "s1")!;
    expect(sticky.position).toEqual({ x: 5, y: 6 });
    expect(next.connections).toHaveLength(2);
    // Original untouched (pure).
    expect(doc.elements.find((el) => el.id === "a")!.position).toEqual({ x: 999, y: 999 });
  });
});

describe("validateDiagram", () => {
  it("is clean for a connected flow with start/end", () => {
    expect(validateDiagram(flowDoc(), "FLOWCHART")).toEqual([]);
    expect(isCleanDiagram(flowDoc(), "FLOWCHART")).toBe(true);
  });

  it("flags disconnected nodes", () => {
    const doc = flowDoc();
    doc.elements.push(node("z", "Orphan"));
    const warnings = validateDiagram(doc, "FLOWCHART");
    expect(warnings.some((w) => w.includes("Orphan") && w.includes("not connected"))).toBe(true);
  });

  it("flags duplicate labels, dangling edges, and missing start/end", () => {
    const doc: CanvasDocument = {
      schemaVersion: 1,
      elements: [node("a", "Same"), node("b", "same")],
      connections: [conn("e1", "a", "missing")],
    };
    const warnings = validateDiagram(doc, "FLOWCHART");
    expect(warnings.some((w) => w.includes("Duplicate node label"))).toBe(true);
    expect(warnings.some((w) => w.includes("missing element"))).toBe(true);
    expect(warnings.some((w) => w.includes("Missing a Start node"))).toBe(true);
    expect(warnings.some((w) => w.includes("Missing an End node"))).toBe(true);
  });

  it("does not demand start/end for non-flow types", () => {
    const doc: CanvasDocument = {
      schemaVersion: 1,
      elements: [node("a", "A"), node("b", "B")],
      connections: [conn("e1", "a", "b")],
    };
    expect(validateDiagram(doc, "MIND_MAP")).toEqual([]);
  });
});
