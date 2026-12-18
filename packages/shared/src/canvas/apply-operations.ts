import type { CanvasDocument, CanvasConnection } from "./connection.js";
import { canvasElementSchema, type CanvasElement } from "./element.js";
import type { VisualOperation, VisualOperationBatch } from "./operations.js";
import { validateCanvasDocument } from "./validate.js";
import { layoutDiagram, type DiagramLayoutMode } from "./diagram-layout.js";

/**
 * 3.6.9: pure visual-operation applier — the one place AI (and future
 * programmatic) operation batches become a new document. Applies ops
 * in order to a deep copy, rejects unknown ids / duplicate adds /
 * schema-breaking patches, optionally confines mutation to an allowed
 * target set (3.6.10 selection scope), and re-runs full graph
 * validation before returning. Throws `CanvasOperationError` with a
 * human-readable message; callers map it to a 400 and persist nothing.
 */

export class CanvasOperationError extends Error {}

export interface ApplyVisualOperationsOptions {
  /** Existing-element ids ops may target (selection mode). New ids always allowed. */
  allowedTargetIds?: ReadonlySet<string> | null;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function applyVisualOperations(
  document: CanvasDocument,
  batch: VisualOperationBatch,
  options: ApplyVisualOperationsOptions = {},
): CanvasDocument {
  const doc = clone(document);
  const byId = new Map(doc.elements.map((el) => [el.id, el] as const));
  const addedIds = new Set<string>();
  const allowed = options.allowedTargetIds ?? null;

  const requireTarget = (elementId: string, opKind: string): CanvasElement => {
    const el = byId.get(elementId);
    if (!el) throw new CanvasOperationError(`${opKind}: unknown element "${elementId}".`);
    if (allowed && !addedIds.has(elementId) && !allowed.has(elementId)) {
      throw new CanvasOperationError(
        `${opKind} targets element "${elementId}" outside the allowed selection scope.`,
      );
    }
    return el;
  };

  const requireConnection = (connectionId: string, opKind: string): CanvasConnection => {
    const conn = doc.connections.find((c) => c.id === connectionId);
    if (!conn) throw new CanvasOperationError(`${opKind}: unknown connection "${connectionId}".`);
    if (
      allowed &&
      !allowed.has(conn.fromElementId) &&
      !allowed.has(conn.toElementId) &&
      !addedIds.has(conn.fromElementId) &&
      !addedIds.has(conn.toElementId)
    ) {
      throw new CanvasOperationError(
        `${opKind} targets connection "${connectionId}" outside the allowed selection scope.`,
      );
    }
    return conn;
  };

  for (const op of batch.operations as VisualOperation[]) {
    switch (op.kind) {
      case "ADD_ELEMENT": {
        if (byId.has(op.element.id)) {
          throw new CanvasOperationError(`ADD_ELEMENT: duplicate element id "${op.element.id}".`);
        }
        const el = clone(op.element);
        doc.elements.push(el);
        byId.set(el.id, el);
        addedIds.add(el.id);
        break;
      }
      case "REMOVE_ELEMENT": {
        requireTarget(op.elementId, op.kind);
        doc.elements = doc.elements.filter((el) => el.id !== op.elementId);
        doc.connections = doc.connections.filter(
          (c) => c.fromElementId !== op.elementId && c.toElementId !== op.elementId,
        );
        for (const el of doc.elements) {
          if (el.groupId === op.elementId) el.groupId = null;
        }
        byId.delete(op.elementId);
        break;
      }
      case "UPDATE_ELEMENT": {
        const el = requireTarget(op.elementId, op.kind);
        const patch = clone(op.patch) as Record<string, unknown>;
        if (patch["id"] !== undefined && patch["id"] !== el.id) {
          throw new CanvasOperationError("UPDATE_ELEMENT: patch may not change the element id.");
        }
        const merged: Record<string, unknown> = {
          ...(el as unknown as Record<string, unknown>),
          ...patch,
          id: el.id,
        };
        if (
          patch["content"] !== undefined &&
          typeof patch["content"] === "object" &&
          patch["content"] !== null &&
          typeof el.content === "object"
        ) {
          merged["content"] = {
            ...(el.content as unknown as Record<string, unknown>),
            ...(patch["content"] as Record<string, unknown>),
          };
        }
        const parsed = canvasElementSchema.safeParse(merged);
        if (!parsed.success) {
          throw new CanvasOperationError(
            `UPDATE_ELEMENT on "${op.elementId}" produces an invalid element: ${parsed.error.issues[0]?.message ?? "schema error"}.`,
          );
        }
        const idx = doc.elements.findIndex((e) => e.id === op.elementId);
        doc.elements[idx] = parsed.data;
        byId.set(op.elementId, parsed.data);
        break;
      }
      case "MOVE_ELEMENT": {
        const el = requireTarget(op.elementId, op.kind);
        el.position = { ...op.position };
        break;
      }
      case "CONNECT": {
        if (doc.connections.some((c) => c.id === op.connection.id)) {
          throw new CanvasOperationError(`CONNECT: duplicate connection id "${op.connection.id}".`);
        }
        requireTarget(op.connection.fromElementId, op.kind);
        requireTarget(op.connection.toElementId, op.kind);
        doc.connections.push(clone(op.connection));
        break;
      }
      case "DISCONNECT": {
        requireConnection(op.connectionId, op.kind);
        doc.connections = doc.connections.filter((c) => c.id !== op.connectionId);
        break;
      }
      case "GROUP_ELEMENTS": {
        if (op.frameElement.type !== "frame") {
          throw new CanvasOperationError("GROUP_ELEMENTS: frameElement must be a frame.");
        }
        if (byId.has(op.frameElement.id)) {
          throw new CanvasOperationError(
            `GROUP_ELEMENTS: duplicate element id "${op.frameElement.id}".`,
          );
        }
        for (const id of op.elementIds) requireTarget(id, op.kind);
        const frame = clone(op.frameElement);
        doc.elements.push(frame);
        byId.set(frame.id, frame);
        addedIds.add(frame.id);
        for (const id of op.elementIds) {
          const el = byId.get(id)!;
          if (el.id !== frame.id) el.groupId = frame.id;
        }
        break;
      }
      case "UNGROUP": {
        const frame = requireTarget(op.groupId, op.kind);
        if (frame.type !== "frame") {
          throw new CanvasOperationError(`UNGROUP: element "${op.groupId}" is not a frame.`);
        }
        for (const el of doc.elements) {
          if (el.groupId === op.groupId) el.groupId = null;
        }
        doc.elements = doc.elements.filter((el) => el.id !== op.groupId);
        byId.delete(op.groupId);
        break;
      }
      case "SET_LAYOUT": {
        const scoped = op.elementIds ? new Set(op.elementIds) : null;
        if (scoped) {
          for (const id of scoped) requireTarget(id, op.kind);
        }
        const laid = layoutDiagram(doc, op.layout as DiagramLayoutMode);
        for (const el of doc.elements) {
          if (scoped && !scoped.has(el.id)) continue;
          const pos = laid.elements.find((e) => e.id === el.id)?.position;
          if (pos) el.position = pos;
        }
        break;
      }
      case "LINK_ENTITY": {
        const el = requireTarget(op.elementId, op.kind);
        el.productEntityId = op.productEntityId;
        el.entityType = op.entityType;
        if (op.linkMode !== undefined) el.linkMode = op.linkMode;
        if (op.referencedVersion !== undefined) el.referencedVersion = op.referencedVersion;
        if (op.lastSyncedVersion !== undefined) el.lastSyncedVersion = op.lastSyncedVersion;
        break;
      }
    }
  }

  const errors = validateCanvasDocument(doc);
  if (errors.length > 0) {
    throw new CanvasOperationError(`Operation batch produces an invalid document: ${errors[0]}`);
  }
  return doc;
}

/** Human-readable one-liner for preview lists (web panel + audit summaries). */
export function describeVisualOperation(
  op: VisualOperation,
  labelOf: (id: string) => string,
): string {
  switch (op.kind) {
    case "ADD_ELEMENT":
      return `Add ${op.element.type} “${labelOf(op.element.id) || op.element.id}”`;
    case "REMOVE_ELEMENT":
      return `Remove “${labelOf(op.elementId) || op.elementId}”`;
    case "UPDATE_ELEMENT":
      return `Update “${labelOf(op.elementId) || op.elementId}”`;
    case "MOVE_ELEMENT":
      return `Move “${labelOf(op.elementId) || op.elementId}”`;
    case "CONNECT":
      return `Connect “${labelOf(op.connection.fromElementId) || op.connection.fromElementId}” → “${labelOf(op.connection.toElementId) || op.connection.toElementId}”`;
    case "DISCONNECT":
      return `Remove a connection`;
    case "GROUP_ELEMENTS":
      return `Group ${op.elementIds.length} element(s) into a frame`;
    case "UNGROUP":
      return `Ungroup “${labelOf(op.groupId) || op.groupId}”`;
    case "SET_LAYOUT":
      return `Apply ${op.layout} layout`;
    case "LINK_ENTITY":
      return `Link “${labelOf(op.elementId) || op.elementId}” to ${op.entityType}`;
  }
}
