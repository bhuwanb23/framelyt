import type { CanvasDocument, CanvasConnection } from "./connection.js";
import type { CanvasElement } from "./element.js";
import type { AiSelection } from "./ai.js";

/**
 * 3.6.10 selection context (pure). Builds the bounded slice of the
 * document an AI operation may see and touch: selected elements,
 * connections touching them, their group ancestors, and 1-hop
 * neighbors. The API enforces the same set as the applier's allowed
 * targets, so out-of-scope mutation is structurally rejected.
 */

export function elementLabel(el: CanvasElement): string {
  switch (el.type) {
    case "sticky":
    case "text":
      return el.content.text.slice(0, 120);
    case "shape":
      return (el.content.label ?? el.type).slice(0, 120);
    case "node":
      return el.content.label.slice(0, 120);
    case "frame":
      return el.content.title.slice(0, 120);
    case "product-card":
      return el.content.snapshot.title.slice(0, 120);
    case "image":
      return el.content.alt?.slice(0, 120) || "image";
    case "draw":
      return "drawing";
  }
}

export interface SelectionContext {
  elements: CanvasElement[];
  connections: CanvasConnection[];
  /** Selected ids ∪ neighbors ∪ group ancestors — the applier allow-list. */
  allowedTargetIds: Set<string>;
  groupIds: string[];
}

export function buildSelectionContext(
  doc: CanvasDocument,
  selection: AiSelection,
): SelectionContext {
  const byId = new Map(doc.elements.map((el) => [el.id, el] as const));
  const selected = new Set(selection.elementIds.filter((id) => byId.has(id)));
  const selectedConnections = doc.connections.filter(
    (c) =>
      selection.connectionIds.includes(c.id) ||
      selected.has(c.fromElementId) ||
      selected.has(c.toElementId),
  );

  const neighborIds = new Set<string>();
  for (const conn of selectedConnections) {
    neighborIds.add(conn.fromElementId);
    neighborIds.add(conn.toElementId);
  }
  const groupIds = new Set<string>();
  for (const id of [...selected, ...neighborIds]) {
    let cursor = byId.get(id)?.groupId ?? null;
    while (cursor && byId.has(cursor) && !groupIds.has(cursor)) {
      groupIds.add(cursor);
      cursor = byId.get(cursor)?.groupId ?? null;
    }
  }

  const allowedTargetIds = new Set<string>([...selected, ...neighborIds, ...groupIds]);
  const elements = doc.elements.filter((el) => allowedTargetIds.has(el.id));
  return { elements, connections: selectedConnections, allowedTargetIds, groupIds: [...groupIds] };
}

/** Compact prompt lines for the edit model (ids are the mutation vocabulary). */
export function summarizeDocumentForAi(doc: CanvasDocument, scope?: SelectionContext): string {
  const elements = scope ? scope.elements : doc.elements;
  const connections = scope ? scope.connections : doc.connections;
  const elementLines = elements
    .slice(0, 200)
    .map((el) => `Element ${el.id} [${el.type}] "${elementLabel(el)}"`)
    .join("\n");
  const connectionLines = connections
    .slice(0, 300)
    .map(
      (c) =>
        `Connection ${c.id}: ${c.fromElementId} -> ${c.toElementId}${c.label ? ` "${c.label}"` : ""}`,
    )
    .join("\n");
  return [`Elements:\n${elementLines}`, `Connections:\n${connectionLines}`].join("\n");
}
