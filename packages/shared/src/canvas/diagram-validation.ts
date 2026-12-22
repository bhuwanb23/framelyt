import type { CanvasDocument } from "./connection.js";
import type { CanvasElement } from "./element.js";

/**
 * 3.6.4 diagram warnings (pure). Unlike `validateCanvasDocument`
 * (save-blocking errors), these are advisory: disconnected nodes,
 * duplicate labels, missing Start/End for flow types. The studio
 * shows them in the status bar; saving is never blocked. Returns
 * human-readable warnings; empty means the diagram is clean.
 */
export function validateDiagram(doc: CanvasDocument, canvasType?: string): string[] {
  const warnings: string[] = [];
  const nodes = doc.elements.filter(
    (el): el is Extract<CanvasElement, { type: "node" }> => el.type === "node",
  );
  const allIds = new Set(doc.elements.map((el) => el.id));

  // Duplicate ids (graph-level errors, surfaced here as warnings too).
  const seenIds = new Set<string>();
  for (const el of doc.elements) {
    if (seenIds.has(el.id)) warnings.push(`Duplicate element id ${el.id}.`);
    seenIds.add(el.id);
  }

  // Duplicate node labels (normalized).
  const labelCounts = new Map<string, number>();
  for (const node of nodes) {
    const key = node.content.label.trim().toLowerCase();
    if (key.length > 0) labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
  }
  for (const [label, count] of labelCounts) {
    if (count > 1) warnings.push(`Duplicate node label “${label}”.`);
  }

  // Connections: dangling targets, self-loops, node participation.
  const connected = new Set<string>();
  for (const conn of doc.connections) {
    if (!allIds.has(conn.fromElementId) || !allIds.has(conn.toElementId)) {
      warnings.push(`Connection ${conn.id} points at a missing element.`);
      continue;
    }
    if (conn.fromElementId === conn.toElementId) {
      warnings.push("A node connects to itself.");
      continue;
    }
    connected.add(conn.fromElementId);
    connected.add(conn.toElementId);
  }

  // Disconnected nodes (only meaningful with at least two nodes).
  if (nodes.length > 1) {
    for (const node of nodes) {
      if (!connected.has(node.id)) {
        warnings.push(`Node “${node.content.label}” is not connected to anything.`);
      }
    }
  }

  // Flow-shaped types need explicit entry/exit nodes.
  const flowTypes = new Set(["FLOWCHART", "USER_FLOW", "PROCESS_MAP"]);
  if (canvasType && flowTypes.has(canvasType) && nodes.length > 0) {
    if (!nodes.some((n) => n.content.nodeKind === "START")) {
      warnings.push("Missing a Start node.");
    }
    if (!nodes.some((n) => n.content.nodeKind === "END")) {
      warnings.push("Missing an End node.");
    }
  }

  return warnings;
}

/** True when the diagram has no advisory warnings. */
export function isCleanDiagram(doc: CanvasDocument, canvasType?: string): boolean {
  return validateDiagram(doc, canvasType).length === 0;
}
