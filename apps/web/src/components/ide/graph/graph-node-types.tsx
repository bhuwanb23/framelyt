"use client";

import type { ComponentType, JSX } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { ProductEntityType } from "@onesource/shared";
import { GRAPH_KIND_ACCENTS, isSpecializedKind, type GraphFlowNode } from "./graph-flow";

/**
 * Stage 3.12.5: product-aware node components.
 * Specialized kinds (requirement/decision/task/milestone/metric) get
 * kind-accented chrome; every other kind uses the generic branded node.
 * All nodes carry data-testid="graph-node" + data-kind + data-node-id.
 */

type ProductNodeProps = NodeProps<GraphFlowNode>;

function NodeChrome({
  id,
  data,
  selected,
  specialized,
}: ProductNodeProps & { specialized: boolean }): JSX.Element {
  const accent = GRAPH_KIND_ACCENTS[data.kind] ?? "#525252";
  return (
    <div
      data-testid="graph-node"
      data-kind={data.kind}
      data-node-id={id}
      className="rounded-lg border border-outline-variant bg-white px-3 py-2 shadow-sm dark:bg-neutral-900"
      style={{
        width: 220,
        borderColor: accent,
        borderWidth: selected ? 2 : 1,
        opacity: 1,
      }}
    >
      <Handle type="target" position={Position.Left} />
      <p className="truncate text-sm font-medium" title={data.title}>
        {data.title}
      </p>
      <p
        className="mt-0.5 flex items-center gap-1.5 text-xs"
        style={{ color: "var(--on-surface-variant)" }}
      >
        <span style={{ color: accent }}>{data.kind}</span>
        <span>· {data.status}</span>
        <span>· evidence {data.evidenceCount}</span>
        {data.stale ? (
          <span
            data-testid="graph-node-stale-badge"
            className="rounded bg-red-100 px-1 font-medium text-red-700 dark:bg-red-900 dark:text-red-200"
          >
            STALE
          </span>
        ) : null}
        {data.historical ? (
          <span
            data-testid="graph-node-historical-badge"
            className="rounded bg-sky-100 px-1 font-medium text-sky-700 dark:bg-sky-900 dark:text-sky-200"
          >
            as-of
          </span>
        ) : null}
        {data.superseded ? (
          <span
            data-testid="graph-node-superseded-badge"
            className="rounded bg-neutral-200 px-1 font-medium text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200"
          >
            superseded
          </span>
        ) : null}
        {data.flagged ? (
          <span
            data-testid="graph-node-finding-badge"
            className="rounded bg-amber-100 px-1 font-medium text-amber-700 dark:bg-amber-900 dark:text-amber-200"
          >
            findings
          </span>
        ) : null}
        {specialized ? null : <span>· node</span>}
      </p>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

function makeSpecialized(kind: ProductEntityType): ComponentType<ProductNodeProps> {
  void kind;
  return function SpecializedProductNode(props: ProductNodeProps) {
    return <NodeChrome {...props} specialized />;
  };
}

function GenericProductNode(props: ProductNodeProps): JSX.Element {
  return <NodeChrome {...props} specialized={isSpecializedKind(props.data.kind)} />;
}

/** React Flow nodeTypes registry: one entry ("product") dispatched by kind. */
export const GRAPH_NODE_TYPES = {
  product: GenericProductNode,
};

export { makeSpecialized };
