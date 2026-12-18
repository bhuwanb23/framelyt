import type { CanvasDocument } from "./connection.js";
import type { CanvasElement } from "./element.js";

/**
 * 3.6.1 cross-reference validation for a canvas document (pure).
 *
 * Zod schemas validate shapes; this validates the graph: unique ids,
 * connection targets and ports exist, group references point at real
 * containers, and an element cannot group itself. The API runs this on
 * every revision save (3.6.2), the web store runs it before autosave
 * (3.6.3), and template builders run it before instantiation (3.6.7) —
 * one rule set, three callers. Returns human-readable errors; empty
 * array means the document is safe to persist.
 */
export function validateCanvasDocument(doc: CanvasDocument): string[] {
  const errors: string[] = [];
  const byId = new Map<string, CanvasElement>();
  for (const el of doc.elements) {
    if (byId.has(el.id)) errors.push(`Duplicate element id "${el.id}".`);
    byId.set(el.id, el);
  }
  const connectionIds = new Set<string>();
  for (const conn of doc.connections) {
    if (connectionIds.has(conn.id)) errors.push(`Duplicate connection id "${conn.id}".`);
    connectionIds.add(conn.id);
    const from = byId.get(conn.fromElementId);
    const to = byId.get(conn.toElementId);
    if (!from)
      errors.push(
        `Connection "${conn.id}" references missing from-element "${conn.fromElementId}".`,
      );
    if (!to)
      errors.push(`Connection "${conn.id}" references missing to-element "${conn.toElementId}".`);
    if (conn.fromElementId === conn.toElementId && from) {
      errors.push(`Connection "${conn.id}" joins element "${conn.fromElementId}" to itself.`);
    }
    if (from && conn.fromPortId) {
      const ports = from.type === "node" ? (from.content.ports ?? []) : [];
      if (!ports.some((p) => p.id === conn.fromPortId)) {
        errors.push(
          `Connection "${conn.id}" references unknown from-port "${conn.fromPortId}" on "${from.id}".`,
        );
      }
    }
    if (to && conn.toPortId) {
      const ports = to.type === "node" ? (to.content.ports ?? []) : [];
      if (!ports.some((p) => p.id === conn.toPortId)) {
        errors.push(
          `Connection "${conn.id}" references unknown to-port "${conn.toPortId}" on "${to.id}".`,
        );
      }
    }
  }
  for (const el of doc.elements) {
    if (el.groupId) {
      if (el.groupId === el.id) {
        errors.push(`Element "${el.id}" cannot be grouped into itself.`);
        continue;
      }
      const group = byId.get(el.groupId);
      if (!group) {
        errors.push(`Element "${el.id}" references missing group "${el.groupId}".`);
      } else if (group.type !== "frame") {
        errors.push(`Element "${el.id}" group "${el.groupId}" is not a frame element.`);
      }
    }
  }
  return errors;
}

export function isValidCanvasDocument(doc: CanvasDocument): boolean {
  return validateCanvasDocument(doc).length === 0;
}
