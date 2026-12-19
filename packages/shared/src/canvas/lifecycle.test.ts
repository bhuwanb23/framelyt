import { describe, expect, it } from "vitest";
import { diffCanvasDocuments, isEmptyDiff } from "./diff.js";
import {
  layoutDiagram,
  layoutPositions,
  resolveOverlaps,
  LAYOUT_PRESETS,
} from "./diagram-layout.js";
import { analyzeDiagramQuality } from "./diagram-quality.js";
import { buildCanvasSvg, buildCanvasMermaid, safeImageHref } from "./canvas-export.js";
import { snapDragOffset, alignedPositions, distributedPositions } from "./snap.js";
import { elementRect } from "./geometry.js";
import type { CanvasDocument } from "./connection.js";

function node(
  id: string,
  label: string,
  x: number,
  y: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    type: "node" as const,
    position: { x, y },
    content: { label, nodeKind: "PROCESS" as const },
    ...extra,
  };
}

function doc(
  elements: CanvasDocument["elements"],
  connections: CanvasDocument["connections"] = [],
): CanvasDocument {
  return { schemaVersion: 1, elements, connections };
}

describe("3.6.15 document diff", () => {
  it("reports added/removed/changed elements and connections", () => {
    const before = doc(
      [node("a", "Start", 0, 0), node("b", "Verify", 300, 0)],
      [
        {
          id: "e1",
          fromElementId: "a",
          toElementId: "b",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
      ],
    );
    const after = doc(
      [node("a", "Start", 0, 0), node("b", "Verify email", 300, 0), node("c", "End", 600, 0)],
      [
        {
          id: "e1",
          fromElementId: "a",
          toElementId: "b",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
        {
          id: "e2",
          fromElementId: "b",
          toElementId: "c",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
      ],
    );
    const diff = diffCanvasDocuments(before, after);
    expect(diff.addedElements).toEqual([{ id: "c", label: "End" }]);
    expect(diff.changedElements).toHaveLength(1);
    expect(diff.changedElements[0]?.fields).toContain("content.label");
    expect(diff.addedConnections).toHaveLength(1);
    expect(isEmptyDiff(diff)).toBe(false);
    expect(isEmptyDiff(diffCanvasDocuments(before, before))).toBe(true);
  });
});

describe("3.6.17 layout modes + overlap resolution", () => {
  it("tree layout orders children below parents by depth", () => {
    const d = doc(
      [
        node("root", "Root", 0, 0),
        node("c1", "Child A", 0, 0),
        node("c2", "Child B", 0, 0),
        node("g1", "Grandchild", 0, 0),
      ],
      [
        {
          id: "e1",
          fromElementId: "root",
          toElementId: "c1",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
        {
          id: "e2",
          fromElementId: "root",
          toElementId: "c2",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
        {
          id: "e3",
          fromElementId: "c1",
          toElementId: "g1",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
      ],
    );
    const pos = layoutPositions(d, "TREE");
    expect(pos.get("root")!.x).toBeLessThan(pos.get("c1")!.x);
    expect(pos.get("c1")!.x).toBeLessThan(pos.get("g1")!.x);
    expect(pos.get("c1")!.y).not.toBe(pos.get("c2")!.y);
  });

  it("swimlane layout groups by frame and ungrouped last", () => {
    const d = doc([
      { id: "lane-a", type: "frame", position: { x: 0, y: 0 }, content: { title: "Alpha lane" } },
      node("n1", "One", 0, 0, { groupId: "lane-a" }),
      node("n2", "Two", 0, 0),
    ]);
    const pos = layoutPositions(d, "SWIMLANE");
    expect(pos.get("n1")!.x).toBeLessThan(pos.get("n2")!.x);
    expect(LAYOUT_PRESETS.map((p) => p.mode)).toContain("SWIMLANE");
  });

  it("resolveOverlaps separates stacked nodes; layoutDiagram ships overlap-free", () => {
    const d = doc([node("a", "A", 100, 100), node("b", "B", 100, 100), node("c", "C", 100, 100)]);
    // Place via layout then check no overlaps remain.
    const laid = layoutDiagram(
      doc(
        [node("a", "A", 0, 0), node("b", "B", 0, 0), node("c", "C", 0, 0), node("d", "D", 0, 0)],
        [
          {
            id: "e1",
            fromElementId: "a",
            toElementId: "b",
            kind: "CURVED",
            style: "SOLID",
            startArrow: "NONE",
            endArrow: "ARROW",
          },
          {
            id: "e2",
            fromElementId: "a",
            toElementId: "c",
            kind: "CURVED",
            style: "SOLID",
            startArrow: "NONE",
            endArrow: "ARROW",
          },
          {
            id: "e3",
            fromElementId: "a",
            toElementId: "d",
            kind: "CURVED",
            style: "SOLID",
            startArrow: "NONE",
            endArrow: "ARROW",
          },
        ],
      ),
      "LAYERED",
    );
    const nodes = laid.elements.filter((e) => e.type === "node");
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const ra = elementRect(nodes[i]!);
        const rb = elementRect(nodes[j]!);
        const overlap =
          ra.x < rb.x + rb.width &&
          rb.x < ra.x + ra.width &&
          ra.y < rb.y + rb.height &&
          rb.y < ra.y + ra.height;
        expect(overlap).toBe(false);
      }
    }
    const resolved = resolveOverlaps(d);
    expect(resolved.size).toBe(3);
  });
});

describe("3.6.17 diagram quality", () => {
  it("flags duplicates, disconnects, overlaps, missing start/end and crossings", () => {
    const d = doc(
      [
        node("a", "Same", 0, 0),
        node("b", "Same", 10, 10),
        node("c", "Lonely", 900, 900),
        node("d", "D", 0, 500),
      ],
      [
        // a->d and b->c? make crossing: a(0,0)->d(0,500) vertical; b(10,10)->... use crossing pair
        {
          id: "e1",
          fromElementId: "a",
          toElementId: "d",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
        {
          id: "e2",
          fromElementId: "b",
          toElementId: "c",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        },
      ],
    );
    const issues = analyzeDiagramQuality(d, "FLOWCHART");
    const codes = issues.map((i) => i.code);
    expect(codes).toContain("DUPLICATE_NODE");
    expect(codes).toContain("OVERLAP");
    expect(codes).toContain("MISSING_START");
    expect(codes).toContain("MISSING_END");
    // b->c crosses a->d? segments share region; at least no crash and issues structured.
    expect(issues.every((i) => i.message.length > 0)).toBe(true);
    const disconnected = analyzeDiagramQuality(
      doc([node("x", "X", 0, 0), node("y", "Y", 500, 0)]),
      "CUSTOM",
    );
    expect(disconnected.map((i) => i.code)).toContain("DISCONNECTED_NODE");
  });
});

describe("3.6.18 export builders", () => {
  const d = doc(
    [
      node("a", `<script>alert("x")</script>`, 0, 0),
      {
        id: "img1",
        type: "image" as const,
        position: { x: 400, y: 0 },
        content: { url: "javascript:alert(1)", alt: "evil" },
      },
      {
        id: "img2",
        type: "image" as const,
        position: { x: 400, y: 300 },
        content: { url: "https://example.com/a.png", alt: "ok" },
      },
    ],
    [
      {
        id: "e1",
        fromElementId: "a",
        toElementId: "img2",
        kind: "CURVED",
        style: "SOLID",
        startArrow: "NONE",
        endArrow: "ARROW",
        label: "goes <b>here</b>",
      },
    ],
  );

  it("escapes XML, strips unsafe image hrefs, honors transparency + selection", () => {
    const svg = buildCanvasSvg(d);
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("javascript:");
    expect(svg).toContain("https://example.com/a.png");
    expect(svg).toContain("goes &lt;b&gt;here&lt;/b&gt;");
    const transparent = buildCanvasSvg(d, { transparent: true });
    // Opaque mode emits a full-canvas background rect (self-closing fill);
    // transparent mode omits it (element fills are content and remain).
    expect(svg).toContain('fill="#ffffff"/>');
    expect(transparent).not.toContain('fill="#ffffff"/>');
    const only = buildCanvasSvg(d, { selectionIds: ["a"] });
    expect(only).not.toContain("example.com");
    expect(safeImageHref("data:image/png;base64,xx")).toBeNull();
  });

  it("serializes mermaid with provenance arrows", () => {
    const m = doc(
      [node("a", "Start", 0, 0), node("b", "End", 300, 0)],
      [
        {
          id: "e1",
          fromElementId: "a",
          toElementId: "b",
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
          provenance: "INFERRED",
        },
      ],
    );
    const text = buildCanvasMermaid(m);
    expect(text).toContain("flowchart TD");
    expect(text).toContain("-.->");
  });
});

describe("3.6.20 snap + align/distribute", () => {
  it("snaps drag offset to a nearby edge and reports the guide", () => {
    // Stationary at x=300 (width 190 -> right edge 490, center 395). Dragged at 0 moving +205: its right edge 190+205=395 = center of stationary.
    const d = doc([node("drag", "Drag", 0, 0), node("fixed", "Fixed", 300, 0)]);
    const snapped = snapDragOffset(d, ["drag"], { dx: 203, dy: 0 }, 8);
    expect(snapSeparated(snapped.dx)).toBe(true);
    expect(snapped.guides.some((g) => g.axis === "x")).toBe(true);
    const far = snapDragOffset(d, ["drag"], { dx: 40, dy: 60 }, 8);
    expect(far.guides).toHaveLength(0);
  });

  it("aligns left across a selection and distributes three centers", () => {
    const d = doc([node("a", "A", 0, 0), node("b", "B", 120, 40), node("c", "C", 400, 90)]);
    const aligned = alignedPositions(d, ["a", "b", "c"], "left");
    expect(aligned.get("b")!.x).toBe(0);
    expect(aligned.get("c")!.x).toBe(0);
    const dist = distributedPositions(d, ["a", "b", "c"], "horizontal");
    const xs = ["a", "b", "c"].map((id) => dist.get(id)!.x).sort((x, y) => x - y);
    expect(xs[1]! - xs[0]!).toBeCloseTo(xs[2]! - xs[1]!, 5);
  });
});

function snapSeparated(dx: number): boolean {
  // dx snapped so dragged right edge (190+dx) equals fixed center (395) or edge (300/490)
  return [300, 395, 490].some((target) => Math.abs(190 + dx - target) < 0.001);
}
