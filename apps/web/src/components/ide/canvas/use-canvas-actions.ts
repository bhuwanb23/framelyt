"use client";

import { useCallback, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import {
  canvasDocumentSchema,
  layoutDiagram,
  type CanvasDocument,
  type CanvasElement,
  type DiagramLayoutMode,
} from "@onesource/shared";
import type { CanvasTool } from "./freeform-canvas";
import { buildCanvasElement } from "./spawn-element";
import type { PaletteSpec } from "./elements-palette";
import { DEFAULT_ELEMENT_SIZES } from "./canvas-elements";

/**
 * 3.6.3 (extracted): studio document actions — element spawning,
 * explicit layout application, and the undo/redo snapshot stacks.
 * The studio keeps the document state; these hooks own the stacks
 * and delegate mutations through its applyChange.
 */

export function useCanvasSpawns({
  applyChange,
  getDocument,
  setSelectedIds,
  setSelectedConnectionId,
  setTool,
}: {
  applyChange: (mutate: (doc: CanvasDocument) => void) => void;
  getDocument: () => CanvasDocument;
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  setSelectedConnectionId: Dispatch<SetStateAction<string | null>>;
  setTool: Dispatch<SetStateAction<CanvasTool>>;
}) {
  const spawnSpec = useCallback(
    (spec: PaletteSpec, at?: { x: number; y: number }) => {
      const n = getDocument().elements.length;
      const position = at ?? { x: 120 + (n % 5) * 40, y: 100 + (n % 4) * 40 };
      const id = crypto.randomUUID();
      const element = buildCanvasElement(spec, id, position, DEFAULT_ELEMENT_SIZES[spec.type]);
      applyChange((doc) => {
        doc.elements.push(element);
      });
      setSelectedIds([id]);
      setSelectedConnectionId(null);
      setTool("select");
    },
    [applyChange, getDocument, setSelectedIds, setSelectedConnectionId, setTool],
  );

  const spawn = useCallback((type: CanvasElement["type"]) => spawnSpec({ type }), [spawnSpec]);

  const applyLayout = useCallback(
    (mode: DiagramLayoutMode) => {
      applyChange((doc) => {
        const laid = layoutDiagram(doc, mode);
        doc.elements = laid.elements;
      });
    },
    [applyChange],
  );

  return { spawnSpec, spawn, applyLayout };
}

export function useCanvasHistory({
  docRef,
  setDocument,
  setDirty,
}: {
  docRef: RefObject<CanvasDocument>;
  setDocument: Dispatch<SetStateAction<CanvasDocument>>;
  setDirty: Dispatch<SetStateAction<boolean>>;
}) {
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const recordSnapshot = useCallback(() => {
    setUndoStack((stack) => [...stack.slice(-49), JSON.stringify(docRef.current)]);
    setRedoStack([]);
  }, [docRef]);

  const undo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1]!;
      setRedoStack((redo) => [...redo, JSON.stringify(docRef.current)]);
      const parsed = canvasDocumentSchema.safeParse(JSON.parse(previous) as unknown);
      if (parsed.success) {
        setDocument(parsed.data);
        setDirty(true);
      }
      return stack.slice(0, -1);
    });
  }, [docRef, setDocument, setDirty]);

  const redo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1]!;
      setUndoStack((stack) => [...stack, JSON.stringify(docRef.current)]);
      const parsed = canvasDocumentSchema.safeParse(JSON.parse(next) as unknown);
      if (parsed.success) {
        setDocument(parsed.data);
        setDirty(true);
      }
      return stack.slice(0, -1);
    });
  }, [docRef, setDocument, setDirty]);

  return { undoStack, redoStack, undo, redo, recordSnapshot };
}
