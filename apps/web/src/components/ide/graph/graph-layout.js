"use strict";
var __importDefault =
  (this && this.__importDefault) ||
  function (mod) {
    return mod && mod.__esModule ? mod : { default: mod };
  };
Object.defineProperty(exports, "__esModule", { value: true });
exports.layoutFlowNodes = layoutFlowNodes;
exports.clearGraphLayoutCache = clearGraphLayoutCache;
const elk_bundled_js_1 = __importDefault(require("elkjs/lib/elk.bundled.js"));
const graph_flow_1 = require("./graph-flow");
/**
 * Stage 3.12.5: ELK layered layout for the impact graph.
 * Positions are cached by a projection signature (sorted node ids + edge
 * type/provenance tuples) so refetches of an unchanged graph do not re-run
 * layout. Falls back to a deterministic grid when ELK fails.
 */
const elk = new elk_bundled_js_1.default();
const layoutCache = new Map();
function signature(nodes, edges) {
  const nodePart = nodes
    .map((n) => n.id)
    .sort()
    .join(",");
  const edgePart = edges
    .map((e) => `${e.id}:${e.data?.type ?? ""}:${e.data?.provenance ?? ""}`)
    .sort()
    .join(",");
  return `${nodePart}|${edgePart}`;
}
function gridPositions(nodes) {
  const map = new Map();
  nodes.forEach((node, i) => {
    map.set(node.id, {
      x: (i % 4) * (graph_flow_1.GRAPH_NODE_WIDTH + 40),
      y: Math.floor(i / 4) * (graph_flow_1.GRAPH_NODE_HEIGHT + 40),
    });
  });
  return map;
}
async function layoutFlowNodes(nodes, edges) {
  if (nodes.length === 0) return nodes;
  const key = signature(nodes, edges);
  let positions = layoutCache.get(key);
  if (!positions) {
    try {
      const laid = await elk.layout({
        id: "root",
        layoutOptions: {
          "elk.algorithm": "layered",
          "elk.direction": "RIGHT",
          "elk.edgeRouting": "ORTHOGONAL",
          "elk.spacing.nodeNode": "24",
          "elk.layered.spacing.nodeNodeBetweenLayers": "56",
        },
        children: nodes.map((n) => ({
          id: n.id,
          width: graph_flow_1.GRAPH_NODE_WIDTH,
          height: graph_flow_1.GRAPH_NODE_HEIGHT,
        })),
        edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
      });
      positions = new Map();
      for (const child of laid.children ?? []) {
        positions.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
      }
      if (positions.size !== nodes.length) positions = gridPositions(nodes);
    } catch {
      positions = gridPositions(nodes);
    }
    layoutCache.set(key, positions);
  }
  return nodes.map((node) => ({ ...node, position: positions?.get(node.id) ?? { x: 0, y: 0 } }));
}
/** Test hook: clear the positioned-cache. */
function clearGraphLayoutCache() {
  layoutCache.clear();
}
