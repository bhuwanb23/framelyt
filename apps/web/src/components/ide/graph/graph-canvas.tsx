import { useEffect, useRef, type JSX } from "react";
import { Controls, MiniMap, ReactFlow, useReactFlow } from "@xyflow/react";
import type { GraphFlowEdge, GraphFlowNode } from "./graph-flow";
import { GRAPH_NODE_TYPES } from "./graph-node-types";

// Split from graph-explorer.tsx by the Validation & Refactor Sweep (S3a,
// doc 180): verbatim move, props unchanged.
export function GraphCanvas({
  nodes,
  edges,
  centerId,
  onSelect,
  onFocus,
  onNodeContextMenu,
  onPaneClick,
}: {
  nodes: GraphFlowNode[];
  edges: GraphFlowEdge[];
  centerId: string | null;
  onSelect: (id: string) => void;
  onFocus: (id: string) => void;
  onNodeContextMenu?: (event: { clientX: number; clientY: number }, nodeId: string) => void;
  onPaneClick?: () => void;
}): JSX.Element {
  const rf = useReactFlow();
  const signature = `${centerId ?? "project"}:${nodes.map((n) => n.id).join(",")}`;
  const lastSignature = useRef("");
  useEffect(() => {
    if (signature === lastSignature.current || nodes.length === 0) return;
    lastSignature.current = signature;
    const t = setTimeout(() => rf.fitView({ padding: 0.2 }), 60);
    return () => clearTimeout(t);
  }, [signature, nodes.length, rf]);
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={GRAPH_NODE_TYPES}
      onNodeClick={(_, node) => onSelect(node.id)}
      onNodeDoubleClick={(_, node) => onFocus(node.id)}
      onNodeContextMenu={(event, node) => {
        event.preventDefault();
        onNodeContextMenu?.(event, node.id);
      }}
      onPaneClick={() => onPaneClick?.()}
      minZoom={0.2}
    >
      <Controls position="bottom-left" />
      <MiniMap position="bottom-right" pannable zoomable />
    </ReactFlow>
  );
}
