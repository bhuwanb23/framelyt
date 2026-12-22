import type { CanvasConnection, CanvasDocument } from "./connection.js";
import type { CanvasElement, DiagramNodeKind } from "./element.js";
import { layoutDiagram, type DiagramLayoutMode } from "./diagram-layout.js";

/**
 * 3.6.7 template builder helpers (pure). Builders assemble small
 * graphs with deterministic ids, then optionally run the shared
 * 3.6.4 layout so positions are sane without hand-tuning every
 * coordinate. Manual-position templates (matrices, experience maps,
 * blueprints) skip layout and place elements explicitly.
 */
export const DEFAULT_PORTS = [
  { id: "in", side: "LEFT" as const },
  { id: "out", side: "RIGHT" as const },
];

export function tplNode(
  id: string,
  label: string,
  nodeKind: DiagramNodeKind = "PROCESS",
  x = 0,
  y = 0,
): CanvasElement {
  return {
    id,
    type: "node",
    position: { x, y },
    content: { label, nodeKind, ports: DEFAULT_PORTS },
  };
}

export function tplSticky(id: string, text: string, x = 0, y = 0, color?: string): CanvasElement {
  return {
    id,
    type: "sticky",
    position: { x, y },
    content: color ? { text, color } : { text },
  };
}

export function tplText(
  id: string,
  text: string,
  x: number,
  y: number,
  fontSize = 14,
): CanvasElement {
  return {
    id,
    type: "text",
    position: { x, y },
    content: { text, fontSize },
  };
}

export function tplFrame(
  id: string,
  title: string,
  x: number,
  y: number,
  width: number,
  height: number,
): CanvasElement {
  return {
    id,
    type: "frame",
    position: { x, y },
    size: { width, height },
    content: { title },
  };
}

export function tplConn(
  id: string,
  fromElementId: string,
  toElementId: string,
  label?: string,
): CanvasConnection {
  return {
    id,
    fromElementId,
    toElementId,
    fromPortId: "out",
    toPortId: "in",
    kind: "ELBOW",
    style: "SOLID",
    startArrow: "NONE",
    endArrow: "ARROW",
    ...(label ? { label } : {}),
  };
}

export function tplDoc(
  elements: CanvasElement[],
  connections: CanvasConnection[],
  layout?: DiagramLayoutMode,
): CanvasDocument {
  const doc: CanvasDocument = { schemaVersion: 1, elements, connections };
  return layout ? layoutDiagram(doc, layout) : doc;
}
