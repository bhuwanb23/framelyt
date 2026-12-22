import type { CanvasDocument } from "./connection.js";
import { elementRect, rectsOverlap } from "./geometry.js";
import { elementLabel } from "./selection-context.js";
import { validateCanvasDocument } from "./validate.js";

/**
 * 3.6.17 structured diagram-quality analysis (pure). `validateDiagram`
 * (3.6.4) produces human-readable advisory warnings for the studio
 * strip; this produces categorized, element-anchored issues that the
 * 3.6.19 AI critique merges with model findings. Severity: error =
 * would fail or mislead, warning = readability, info = polish.
 */

export type DiagramIssueCode =
  | "DISCONNECTED_NODE"
  | "DUPLICATE_NODE"
  | "INVALID_EDGE"
  | "OVERLAP"
  | "UNREADABLE_LABEL"
  | "EDGE_CROSSINGS"
  | "MISSING_START"
  | "MISSING_END";

export interface DiagramIssue {
  code: DiagramIssueCode;
  severity: "error" | "warning" | "info";
  elementIds: string[];
  message: string;
}

const FLOW_TYPES = new Set(["FLOWCHART", "USER_FLOW", "PROCESS_MAP"]);

function segmentsCross(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  p4: { x: number; y: number },
): boolean {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (d === 0) return false;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}

export function analyzeDiagramQuality(doc: CanvasDocument, canvasType?: string): DiagramIssue[] {
  const issues: DiagramIssue[] = [];
  const byId = new Map(doc.elements.map((el) => [el.id, el] as const));
  const nodes = doc.elements.filter((el) => el.type === "node");

  // Invalid edges (graph-level errors, categorized).
  for (const message of validateCanvasDocument(doc)) {
    issues.push({ code: "INVALID_EDGE", severity: "error", elementIds: [], message });
  }

  // Duplicate node labels (normalized).
  const labelCounts = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.type !== "node") continue;
    const key = node.content.label.trim().toLowerCase();
    if (!key) continue;
    const list = labelCounts.get(key) ?? [];
    list.push(node.id);
    labelCounts.set(key, list);
  }
  for (const [label, ids] of labelCounts) {
    if (ids.length > 1) {
      issues.push({
        code: "DUPLICATE_NODE",
        severity: "warning",
        elementIds: ids,
        message: `Duplicate node label “${label}” (${ids.length} nodes).`,
      });
    }
  }

  // Disconnected nodes.
  const connected = new Set<string>();
  for (const conn of doc.connections) {
    connected.add(conn.fromElementId);
    connected.add(conn.toElementId);
  }
  if (nodes.length > 1) {
    for (const node of nodes) {
      if (!connected.has(node.id)) {
        issues.push({
          code: "DISCONNECTED_NODE",
          severity: "warning",
          elementIds: [node.id],
          message: `Node “${elementLabel(node)}” is not connected to anything.`,
        });
      }
    }
  }

  // Overlapping nodes (positive-area rect intersection).
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i]!;
      const b = nodes[j]!;
      if (rectsOverlap(elementRect(a), elementRect(b))) {
        issues.push({
          code: "OVERLAP",
          severity: "warning",
          elementIds: [a.id, b.id],
          message: `Nodes “${elementLabel(a)}” and “${elementLabel(b)}” overlap.`,
        });
      }
    }
  }

  // Unreadable labels: label needs more lines than the box can show.
  for (const el of doc.elements) {
    const label =
      el.type === "node"
        ? el.content.label
        : el.type === "shape"
          ? (el.content.label ?? "")
          : el.type === "sticky" || el.type === "text"
            ? el.content.text
            : "";
    if (!label.trim()) continue;
    const rect = elementRect(el);
    const charsPerLine = Math.max(8, Math.floor(rect.width / 7));
    const linesNeeded = Math.ceil(label.length / charsPerLine);
    const linesFit = Math.max(1, Math.floor(rect.height / 18));
    if (linesNeeded > linesFit + 1) {
      issues.push({
        code: "UNREADABLE_LABEL",
        severity: "info",
        elementIds: [el.id],
        message: `Label on “${elementLabel(el).slice(0, 40)}” may not fit its box (${label.length} characters).`,
      });
    }
  }

  // Edge crossings between center-line segments (excluding shared endpoints).
  const centerOf = (id: string) => {
    const el = byId.get(id);
    if (!el) return null;
    const r = elementRect(el);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const segs = doc.connections
    .map((c) => {
      const a = centerOf(c.fromElementId);
      const b = centerOf(c.toElementId);
      return a && b ? { conn: c, a, b } : null;
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);
  let crossings = 0;
  const crossingIds = new Set<string>();
  for (let i = 0; i < segs.length; i += 1) {
    for (let j = i + 1; j < segs.length; j += 1) {
      const s1 = segs[i]!;
      const s2 = segs[j]!;
      if (
        s1.conn.fromElementId === s2.conn.fromElementId ||
        s1.conn.fromElementId === s2.conn.toElementId ||
        s1.conn.toElementId === s2.conn.fromElementId ||
        s1.conn.toElementId === s2.conn.toElementId
      ) {
        continue;
      }
      if (segmentsCross(s1.a, s1.b, s2.a, s2.b)) {
        crossings += 1;
        crossingIds.add(s1.conn.id);
        crossingIds.add(s2.conn.id);
      }
    }
  }
  if (crossings > 0) {
    issues.push({
      code: "EDGE_CROSSINGS",
      severity: "info",
      elementIds: [...crossingIds].slice(0, 20),
      message: `${crossings} edge crossing${crossings === 1 ? "" : "s"} detected — layout may be hard to follow.`,
    });
  }

  // Missing start/end for flow types.
  if (canvasType && FLOW_TYPES.has(canvasType) && nodes.length > 0) {
    if (!nodes.some((n) => n.type === "node" && n.content.nodeKind === "START")) {
      issues.push({
        code: "MISSING_START",
        severity: "warning",
        elementIds: [],
        message: "Missing a Start node.",
      });
    }
    if (!nodes.some((n) => n.type === "node" && n.content.nodeKind === "END")) {
      issues.push({
        code: "MISSING_END",
        severity: "warning",
        elementIds: [],
        message: "Missing an End node.",
      });
    }
  }

  return issues;
}
