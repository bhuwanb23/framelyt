import type { CanvasDocument } from "./connection.js";
import type { CanvasElement as CanvasEl } from "./element.js";
import { elementRect } from "./geometry.js";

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
export type DiagramLayoutMode = "LAYERED" | "GRID" | "RADIAL" | "TREE" | "SWIMLANE";
export const diagramLayoutModeSchemaValues = [
  "LAYERED",
  "GRID",
  "RADIAL",
  "TREE",
  "SWIMLANE",
] as const;

/**
 * 3.6.17 named layout presets: one vocabulary shared by the toolbar,
 * AI generation, and templates. Presets are explicit user actions —
 * layout never runs automatically on load (blueprint principle).
 */
export interface LayoutPreset {
  id: string;
  title: string;
  mode: DiagramLayoutMode;
}

export const LAYOUT_PRESETS: readonly LayoutPreset[] = [
  { id: "flow-horizontal", title: "Flow (horizontal)", mode: "LAYERED" },
  { id: "tree-horizontal", title: "Tree (horizontal)", mode: "TREE" },
  { id: "swimlane-by-group", title: "Swimlanes by group", mode: "SWIMLANE" },
  { id: "radial-mindmap", title: "Radial (mind map)", mode: "RADIAL" },
  { id: "grid-compact", title: "Grid (compact)", mode: "GRID" },
];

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

function treePositions(doc: CanvasDocument): Map<string, DiagramPosition> {
  const nodes = nodesOf(doc);
  const adj = adjacency(doc);
  const byId = new Map(nodes.map((el) => [el.id, el]));
  const roots = nodes.filter((el) => adj.get(el.id)!.in.length === 0).sort(byLabel);
  if (roots.length === 0) return layeredPositions(doc);
  const positions = new Map<string, DiagramPosition>();
  const yOf = new Map<string, number>();
  const depthOf = new Map<string, number>();
  let leafCursor = 0;
  const dfs = (id: string, depth: number, seen: Set<string>): number => {
    depthOf.set(id, Math.max(depthOf.get(id) ?? 0, depth));
    if (seen.has(id)) return yOf.get(id) ?? ORIGIN;
    seen.add(id);
    const children = [...adj.get(id)!.out]
      .filter((c) => !seen.has(c))
      .sort((a, b) => byLabel(byId.get(a)!, byId.get(b)!));
    if (children.length === 0) {
      const y = ORIGIN + leafCursor * ROW_PITCH;
      leafCursor += 1;
      yOf.set(id, y);
      return y;
    }
    const childYs = children.map((c) => dfs(c, depth + 1, seen));
    const y = childYs.reduce((sum, v) => sum + v, 0) / childYs.length;
    yOf.set(id, y);
    return y;
  };
  for (const root of roots) dfs(root.id, 0, new Set());
  const maxDepth = Math.max(0, ...depthOf.values());
  for (const node of nodes) {
    if (!depthOf.has(node.id)) {
      depthOf.set(node.id, maxDepth + 1);
      yOf.set(node.id, ORIGIN + leafCursor * ROW_PITCH);
      leafCursor += 1;
    }
    positions.set(node.id, {
      x: ORIGIN + depthOf.get(node.id)! * COL_PITCH,
      y: yOf.get(node.id)!,
    });
  }
  return positions;
}

function swimlanePositions(doc: CanvasDocument): Map<string, DiagramPosition> {
  const nodes = nodesOf(doc);
  const frameTitle = new Map<string, string>();
  for (const el of doc.elements) {
    if (el.type === "frame") frameTitle.set(el.id, el.content.title);
  }
  const lanes = new Map<string, CanvasEl[]>();
  for (const node of nodes) {
    const lane = node.groupId && frameTitle.has(node.groupId) ? node.groupId : "__ungrouped";
    const list = lanes.get(lane) ?? [];
    list.push(node);
    lanes.set(lane, list);
  }
  const laneKeys = [...lanes.keys()].sort((a, b) => {
    if (a === "__ungrouped") return 1;
    if (b === "__ungrouped") return -1;
    return (frameTitle.get(a) ?? a).localeCompare(frameTitle.get(b) ?? b);
  });
  const positions = new Map<string, DiagramPosition>();
  laneKeys.forEach((lane, laneIndex) => {
    const list = [...lanes.get(lane)!].sort(byLabel);
    list.forEach((node, i) => {
      positions.set(node.id, {
        x: ORIGIN + laneIndex * (COL_PITCH + 60),
        y: ORIGIN + i * (ROW_PITCH + 20),
      });
    });
  });
  return positions;
}

/**
 * 3.6.17 deterministic overlap resolution for node elements: repeated
 * pairwise push-apart along the smaller penetration axis (ties keep
 * id order so results are stable). Operates on positions only.
 */
export function resolveOverlaps(
  doc: CanvasDocument,
  maxIterations = 24,
): Map<string, DiagramPosition> {
  const nodes = [...nodesOf(doc)].sort((a, b) => a.id.localeCompare(b.id));
  const pos = new Map<string, DiagramPosition>(
    nodes.map((el) => [el.id, { x: el.position.x, y: el.position.y }] as const),
  );
  const rectOf = (el: CanvasEl) => {
    const p = pos.get(el.id)!;
    const size = elementRect(el);
    return { x: p.x, y: p.y, width: size.width, height: size.height };
  };
  for (let iter = 0; iter < maxIterations; iter += 1) {
    let moved = false;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        const ra = rectOf(a);
        const rb = rectOf(b);
        const overlapX = Math.min(ra.x + ra.width, rb.x + rb.width) - Math.max(ra.x, rb.x);
        const overlapY = Math.min(ra.y + ra.height, rb.y + rb.height) - Math.max(ra.y, rb.y);
        if (overlapX <= 0 || overlapY <= 0) continue;
        moved = true;
        const pa = pos.get(a.id)!;
        const pb = pos.get(b.id)!;
        if (overlapX <= overlapY) {
          const dir = rb.x + rb.width / 2 >= ra.x + ra.width / 2 ? 1 : -1;
          pa.x -= (overlapX / 2) * dir;
          pb.x += (overlapX / 2) * dir;
        } else {
          const dir = rb.y + rb.height / 2 >= ra.y + ra.height / 2 ? 1 : -1;
          pa.y -= (overlapY / 2) * dir;
          pb.y += (overlapY / 2) * dir;
        }
      }
    }
    if (!moved) break;
  }
  return pos;
}

/** Pure position computation for every node in the document. */
export function layoutPositions(
  doc: CanvasDocument,
  mode: DiagramLayoutMode,
): Map<string, DiagramPosition> {
  if (mode === "GRID") return gridPositions(doc);
  if (mode === "RADIAL") return radialPositions(doc);
  if (mode === "TREE") return treePositions(doc);
  if (mode === "SWIMLANE") return swimlanePositions(doc);
  return layeredPositions(doc);
}

/** Returns a new document with node positions replaced by the layout. */
export function layoutDiagram(doc: CanvasDocument, mode: DiagramLayoutMode): CanvasDocument {
  let positions = layoutPositions(doc, mode);
  if (mode !== "RADIAL") {
    // 3.6.17: laid-out diagrams ship overlap-free (manual layouts untouched
    // until the user explicitly picks a layout/preset).
    const placed: CanvasDocument = {
      ...doc,
      elements: doc.elements.map((el) => {
        const p = positions.get(el.id);
        return p ? { ...el, position: p } : el;
      }) as CanvasEl[],
    };
    positions = resolveOverlaps(placed);
  }
  const next = structuredClone(doc) as CanvasDocument;
  for (const el of next.elements as CanvasEl[]) {
    const pos = positions.get(el.id);
    if (pos) el.position = pos;
  }
  return next;
}
