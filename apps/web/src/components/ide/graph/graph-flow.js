"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GRAPH_SPECIALIZED_KINDS =
  exports.GRAPH_KIND_ACCENTS =
  exports.GRAPH_NODE_HEIGHT =
  exports.GRAPH_NODE_WIDTH =
    void 0;
exports.projectionToFlow = projectionToFlow;
exports.isSpecializedKind = isSpecializedKind;
exports.GRAPH_NODE_WIDTH = 220;
exports.GRAPH_NODE_HEIGHT = 64;
/** Accent color per Product Brain kind (visual identity in node chrome). */
exports.GRAPH_KIND_ACCENTS = {
  REQUIREMENT: "#2563eb",
  DECISION: "#7c3aed",
  TASK: "#059669",
  MILESTONE: "#d97706",
  METRIC: "#db2777",
  GOAL: "#0891b2",
  FEATURE: "#4f46e5",
  RISK: "#dc2626",
};
function projectionToFlow(projection) {
  const nodes = projection.nodes.map((node) => ({
    id: node.id,
    type: "product",
    position: { x: 0, y: 0 },
    data: {
      title: node.title,
      kind: node.kind,
      status: node.status,
      depth: node.depth,
      stale: node.stale,
      evidenceCount: node.evidenceCount,
    },
  }));
  const edges = projection.edges.map((edge) => ({
    id: edge.id,
    source: edge.sourceId,
    target: edge.targetId,
    label: edge.type,
    className: `graph-edge-${edge.provenance.toLowerCase()}${edge.verificationStatus === "STALE" ? " graph-edge-stale" : ""}`,
    style: {
      ...(edge.provenance === "INFERRED" ? { strokeDasharray: "6 4" } : {}),
      ...(edge.verificationStatus === "STALE" ? { stroke: "#dc2626" } : {}),
    },
    data: {
      type: edge.type,
      provenance: edge.provenance,
      verificationStatus: edge.verificationStatus,
    },
  }));
  return { nodes, edges };
}
/** Node-kind -> component registry keys (specialized kinds get branded chrome). */
exports.GRAPH_SPECIALIZED_KINDS = ["REQUIREMENT", "DECISION", "TASK", "MILESTONE", "METRIC"];
function isSpecializedKind(kind) {
  return exports.GRAPH_SPECIALIZED_KINDS.includes(kind);
}
