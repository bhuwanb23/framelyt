import type { Edge, Node } from "@xyflow/react";
import type { GraphEdgeDto, GraphProjection, ProductEntityType } from "@onesource/shared";

/**
 * Stage 3.12.5: pure GraphProjection -> React Flow mapping.
 * Type-only xyflow imports keep this module unit-testable without a DOM.
 */

export type GraphFlowNodeData = {
  title: string;
  kind: ProductEntityType;
  status: string;
  depth: number;
  stale: boolean;
  evidenceCount: number;
  /** True when dependency analysis flags this node (3.12.9 badge). */
  flagged?: boolean;
  /** True in history projections (3.12.17): reconstructed as-of a past time. */
  historical?: boolean;
  /** True in history projections (3.12.17): changed after the as-of time. */
  superseded?: boolean;
};

export type GraphFlowNode = Node<GraphFlowNodeData, "product">;

export type GraphFlowEdgeData = Pick<GraphEdgeDto, "type" | "provenance" | "verificationStatus">;

export type GraphFlowEdge = Edge<GraphFlowEdgeData>;

export const GRAPH_NODE_WIDTH = 220;
export const GRAPH_NODE_HEIGHT = 64;

/** Accent color per Product Brain kind (visual identity in node chrome). */
export const GRAPH_KIND_ACCENTS: Partial<Record<ProductEntityType, string>> = {
  REQUIREMENT: "#2563eb",
  DECISION: "#7c3aed",
  TASK: "#059669",
  MILESTONE: "#d97706",
  METRIC: "#db2777",
  GOAL: "#0891b2",
  FEATURE: "#4f46e5",
  RISK: "#dc2626",
};

export function projectionToFlow(
  projection: GraphProjection,
  highlight?: {
    edgeIds?: ReadonlySet<string>;
    nodeIds?: ReadonlySet<string>;
    flaggedNodeIds?: ReadonlySet<string>;
  },
): {
  nodes: GraphFlowNode[];
  edges: GraphFlowEdge[];
} {
  const nodes: GraphFlowNode[] = projection.nodes.map((node) => ({
    id: node.id,
    type: "product",
    position: { x: 0, y: 0 },
    className: highlight?.nodeIds?.has(node.id) ? "graph-node-trace" : undefined,
    data: {
      title: node.title,
      kind: node.kind,
      status: node.status,
      depth: node.depth,
      stale: node.stale,
      evidenceCount: node.evidenceCount,
      flagged: highlight?.flaggedNodeIds?.has(node.id) ?? false,
      historical: node.historical ?? false,
      superseded: node.superseded ?? false,
    },
  }));

  const edges: GraphFlowEdge[] = projection.edges.map((edge) => ({
    id: edge.id,
    source: edge.sourceId,
    target: edge.targetId,
    label: edge.type,
    className: `graph-edge-${edge.provenance.toLowerCase()}${edge.verificationStatus === "STALE" ? " graph-edge-stale" : ""}${highlight?.edgeIds?.has(edge.id) ? " graph-edge-trace" : ""}`,
    style: {
      ...(edge.provenance === "INFERRED" ? { strokeDasharray: "6 4" } : {}),
      ...(edge.verificationStatus === "STALE" ? { stroke: "#dc2626" } : {}),
      ...(highlight?.edgeIds?.has(edge.id) ? { stroke: "#7c3aed", strokeWidth: 2.5 } : {}),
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
export const GRAPH_SPECIALIZED_KINDS: ProductEntityType[] = [
  "REQUIREMENT",
  "DECISION",
  "TASK",
  "MILESTONE",
  "METRIC",
];

export function isSpecializedKind(kind: ProductEntityType): boolean {
  return GRAPH_SPECIALIZED_KINDS.includes(kind);
}
