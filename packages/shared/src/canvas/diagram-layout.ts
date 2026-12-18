import type { CanvasDocument } from "./connection.js";
import type { CanvasElement as CanvasEl } from "./element.js";

/**
 * 3.6.4 structured-diagram layout (pure, deterministic).
 *
 * Three explicit, user-triggered arrangements for `node` elements:
 * LAYERED (longest-path topological layers — left→right flow),
 * GRID (row-major fallback for cyclic/flat graphs), and RADIAL
 * (mind-map rings around a root). Layout never runs automatically:
 * manual positions always win until the user asks. Non-node elements
 * and all connections pass through untouched. 3.6.7 template builders
 * reuse these functions server-side; ELK-grade overlap avoidance is
 * 3.6.17.
 */
export type DiagramLayoutMode = "LAYERED" | "GRID" | "RADIAL";
export const diagramLayoutModeSchemaValues = ["LAYERED", "GRID", "RADIAL"] as const;

export interface DiagramPosition {
  x: number;
  y: number;
}

const ORIGIN = 40;
const COL_PITCH = 300;
const ROW_PITCH = 150;
const RING_PITCH = 220;

function nodesOf(doc: CanvasDocument): CanvasEl[] {
  return doc.elements.filter((el) => el.type === "node");
}

function adjacency(doc: CanvasDocument): Map<string, { out: string[]; in: string[] }> {
  const adj = new Map<string, { out: string[]; in: string[] }>();
  const nodeIds = new Set(nodesOf(doc).map((el) => el.id));
  for (const el of nodesOf(doc)) adj.set(el.id, { out: [], in: [] });
  for (const conn of doc.connections) {
    if (!nodeIds.has(conn.fromElementId) || !nodeIds.has(conn.toElementId)) continue;
    if (conn.fromElementId === conn.toElementId) continue;
    adj.get(conn.fromElementId)!.out.push(conn.toElementId);
    adj.get(conn.toElementId)!.in.push(conn.fromElementId);
  }
  return adj;
}

function byLabel(a: CanvasEl, b: CanvasEl): number {
  const la = a.type === "node" ? a.content.label : "";
  const lb = b.type === "node" ? b.content.label : "";
  return la.localeCompare(lb) || a.id.localeCompare(b.id);
}

function layeredPositions(doc: CanvasDocument): Map<string, DiagramPosition> {
  const nodes = nodesOf(doc);
  const adj = adjacency(doc);
  const depth = new Map<string, number>(nodes.map((el) => [el.id, 0]));
  const indeg = new Map<string, number>(nodes.map((el) => [el.id, adj.get(el.id)!.in.length]));
  const byId = new Map(nodes.map((el) => [el.id, el]));
  const queue = nodes
    .filter((el) => indeg.get(el.id) === 0)
    .map((el) => el.id)
    .sort();
  const placed = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    placed.add(id);
    for (const nxt of adj.get(id)!.out) {
      depth.set(nxt, Math.max(depth.get(nxt)!, depth.get(id)! + 1));
      indeg.set(nxt, indeg.get(nxt)! - 1);
      if (indeg.get(nxt) === 0) queue.push(nxt);
    }
  }
  // Cycle leftovers: append after the deepest placed layer, grid-style.
  const leftover = nodes.filter((el) => !placed.has(el.id)).sort(byLabel);
  const maxDepth = Math.max(0, ...[...depth.values()]);
  leftover.forEach((el, i) => depth.set(el.id, maxDepth + 1 + Math.floor(i / 3)));

  const rows = new Map<number, CanvasEl[]>();
  for (const el of nodes) {
    const d = depth.get(el.id)!;
    const list = rows.get(d) ?? [];
    list.push(el);
    rows.set(d, list);
  }
  const positions = new Map<string, DiagramPosition>();
  for (const [d, list] of rows) {
    list.sort(byLabel);
    list.forEach((el, i) => {
      positions.set(el.id, { x: ORIGIN + d * COL_PITCH, y: ORIGIN + i * ROW_PITCH });
    });
  }
  return positions;
}

function gridPositions(doc: CanvasDocument): Map<string, DiagramPosition> {
  const nodes = [...nodesOf(doc)].sort(byLabel);
  const cols = 3;
  const positions = new Map<string, DiagramPosition>();
  nodes.forEach((el, i) => {
    positions.set(el.id, {
      x: ORIGIN + (i % cols) * COL_PITCH,
      y: ORIGIN + Math.floor(i / cols) * ROW_PITCH,
    });
  });
  return positions;
}

function radialPositions(doc: CanvasDocument): Map<string, DiagramPosition> {
  const nodes = nodesOf(doc);
  const byId = new Map(nodes.map((el) => [el.id, el]));
  const adj = adjacency(doc);
  const roots = nodes.filter((el) => adj.get(el.id)!.in.length === 0).sort(byLabel);
  const root = roots[0] ?? [...nodes].sort(byLabel)[0];
  const center = { x: 480, y: 340 };
  const positions = new Map<string, DiagramPosition>();
  if (!root) return positions;
  positions.set(root.id, center);

  const ringOf = new Map<string, number>([[root.id, 0]]);
  let frontier = [root.id];
  let ring = 0;
  while (frontier.length > 0) {
    ring += 1;
    const next: string[] = [];
    for (const id of frontier) {
      for (const nxt of adj.get(id)!.out) {
        if (!ringOf.has(nxt)) {
          ringOf.set(nxt, ring);
          next.push(nxt);
        }
      }
    }
    frontier = next;
  }
  const rings = new Map<number, string[]>();
  for (const [id, r] of ringOf) {
    if (r === 0) continue;
    const list = rings.get(r) ?? [];
    list.push(id);
    rings.set(r, list);
  }
  for (const [r, ids] of rings) {
    ids.sort((a, b) => byLabel(byId.get(a)!, byId.get(b)!));
    ids.forEach((id, i) => {
      const angle = (i / Math.max(1, ids.length)) * Math.PI * 2 + r * 0.35;
      const radius = r * RING_PITCH;
      positions.set(id, {
        x: Math.round(center.x + Math.cos(angle) * radius),
        y: Math.round(center.y + Math.sin(angle) * radius),
      });
    });
  }
  // Unreached (disconnected/cyclic-off-root) nodes join the outermost ring.
  const unreached = nodes.filter((el) => !positions.has(el.id)).sort(byLabel);
  const outer = Math.max(ring, 1);
  unreached.forEach((el, i) => {
    const angle = (i / Math.max(1, unreached.length)) * Math.PI * 2 + outer * 0.35;
    const radius = outer * RING_PITCH;
    positions.set(el.id, {
      x: Math.round(center.x + Math.cos(angle) * radius),
      y: Math.round(center.y + Math.sin(angle) * radius),
    });
  });
  return positions;
}

/** Pure position computation for every node in the document. */
export function layoutPositions(
  doc: CanvasDocument,
  mode: DiagramLayoutMode,
): Map<string, DiagramPosition> {
  if (mode === "GRID") return gridPositions(doc);
  if (mode === "RADIAL") return radialPositions(doc);
  return layeredPositions(doc);
}

/** Returns a new document with node positions replaced by the layout. */
export function layoutDiagram(doc: CanvasDocument, mode: DiagramLayoutMode): CanvasDocument {
  const positions = layoutPositions(doc, mode);
  const next = structuredClone(doc) as CanvasDocument;
  for (const el of next.elements as CanvasEl[]) {
    const pos = positions.get(el.id);
    if (pos) el.position = pos;
  }
  return next;
}
