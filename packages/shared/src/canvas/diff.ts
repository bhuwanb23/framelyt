import type { CanvasDocument, CanvasConnection } from "./connection.js";
import type { CanvasElement } from "./element.js";
import { elementLabel } from "./selection-context.js";

/**
 * 3.6.15: pure document diff (version compare, branch compare,
 * adopt-merge previews). Elements/connections are matched by id;
 * changes are reported field-by-field at the top level plus the
 * per-type content keys that differ, with human labels attached.
 */

export interface CanvasElementChange {
  id: string;
  label: string;
  fields: string[];
}

export interface CanvasConnectionChange {
  id: string;
  label: string;
  fields: string[];
}

export interface CanvasDocumentDiff {
  addedElements: Array<{ id: string; label: string }>;
  removedElements: Array<{ id: string; label: string }>;
  changedElements: CanvasElementChange[];
  addedConnections: Array<{ id: string; label: string }>;
  removedConnections: Array<{ id: string; label: string }>;
  changedConnections: CanvasConnectionChange[];
}

function connectionLabel(conn: CanvasConnection, labelOf: (id: string) => string): string {
  const from = labelOf(conn.fromElementId);
  const to = labelOf(conn.toElementId);
  return conn.label ? `${from} → ${to}: ${conn.label}` : `${from} → ${to}`;
}

function diffFields(a: Record<string, unknown>, b: Record<string, unknown>, prefix = ""): string[] {
  const fields: string[] = [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (key === "content") continue;
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) fields.push(prefix + key);
  }
  const ac = a["content"] as Record<string, unknown> | undefined;
  const bc = b["content"] as Record<string, unknown> | undefined;
  if (ac || bc) {
    fields.push(...diffFields(ac ?? {}, bc ?? {}, "content."));
  }
  return fields.sort();
}

export function diffCanvasDocuments(
  before: CanvasDocument,
  after: CanvasDocument,
): CanvasDocumentDiff {
  const beforeEls = new Map(before.elements.map((el) => [el.id, el] as const));
  const afterEls = new Map(after.elements.map((el) => [el.id, el] as const));
  const labelOf =
    (doc: CanvasDocument) =>
    (id: string): string => {
      const el = doc.elements.find((e) => e.id === id);
      return el ? elementLabel(el) : id;
    };
  const afterLabel = labelOf(after);
  const beforeLabel = labelOf(before);

  const addedElements: CanvasDocumentDiff["addedElements"] = [];
  const removedElements: CanvasDocumentDiff["removedElements"] = [];
  const changedElements: CanvasElementChange[] = [];
  for (const el of after.elements) {
    const prev = beforeEls.get(el.id);
    if (!prev) {
      addedElements.push({ id: el.id, label: elementLabel(el) });
    } else {
      const fields = diffFields(
        prev as unknown as Record<string, unknown>,
        el as unknown as Record<string, unknown>,
      );
      if (fields.length > 0) {
        changedElements.push({ id: el.id, label: elementLabel(el), fields });
      }
    }
  }
  for (const el of before.elements) {
    if (!afterEls.has(el.id)) {
      removedElements.push({ id: el.id, label: elementLabel(el) });
    }
  }

  const beforeConns = new Map(before.connections.map((c) => [c.id, c] as const));
  const afterConns = new Map(after.connections.map((c) => [c.id, c] as const));
  const addedConnections: CanvasDocumentDiff["addedConnections"] = [];
  const removedConnections: CanvasDocumentDiff["removedConnections"] = [];
  const changedConnections: CanvasConnectionChange[] = [];
  for (const conn of after.connections) {
    const prev = beforeConns.get(conn.id);
    if (!prev) {
      addedConnections.push({ id: conn.id, label: connectionLabel(conn, afterLabel) });
    } else {
      const fields = diffFields(
        prev as unknown as Record<string, unknown>,
        conn as unknown as Record<string, unknown>,
      );
      if (fields.length > 0) {
        changedConnections.push({ id: conn.id, label: connectionLabel(conn, afterLabel), fields });
      }
    }
  }
  for (const conn of before.connections) {
    if (!afterConns.has(conn.id)) {
      removedConnections.push({ id: conn.id, label: connectionLabel(conn, beforeLabel) });
    }
  }

  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  return {
    addedElements: addedElements.sort(byId),
    removedElements: removedElements.sort(byId),
    changedElements: changedElements.sort(byId),
    addedConnections: addedConnections.sort(byId),
    removedConnections: removedConnections.sort(byId),
    changedConnections: changedConnections.sort(byId),
  };
}

export function isEmptyDiff(diff: CanvasDocumentDiff): boolean {
  return (
    diff.addedElements.length === 0 &&
    diff.removedElements.length === 0 &&
    diff.changedElements.length === 0 &&
    diff.addedConnections.length === 0 &&
    diff.removedConnections.length === 0 &&
    diff.changedConnections.length === 0
  );
}

export type { CanvasElement };
