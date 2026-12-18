import {
  useCallback,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
} from "react";
import type { CanvasDocument, CanvasElement } from "@onesource/shared";

/**
 * 3.6.3 (extracted): keyboard editing for the freeform canvas —
 * delete, copy/paste (fresh ids, +24 offset), undo/redo shortcuts,
 * and arrow-key nudging (1px, Shift = 10px). Refs are passed in so
 * the handler always sees the latest document/selection without
 * re-subscribing.
 */
export function useCanvasShortcuts(args: {
  selectedRef: MutableRefObject<string[]>;
  docRef: MutableRefObject<CanvasDocument>;
  clipboardRef: MutableRefObject<CanvasElement[]>;
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
  onSelect: (ids: string[]) => void;
  onUndo: () => void;
  onRedo: () => void;
}): (event: ReactKeyboardEvent<HTMLDivElement>) => void {
  const { selectedRef, docRef, clipboardRef, onChange, onSelect, onUndo, onRedo } = args;

  const deleteSelected = useCallback(() => {
    const ids = new Set(selectedRef.current);
    if (ids.size === 0) return;
    onChange((doc) => {
      doc.elements = doc.elements.filter((el) => !ids.has(el.id));
      doc.connections = doc.connections.filter(
        (c) => !ids.has(c.fromElementId) && !ids.has(c.toElementId),
      );
    });
    onSelect([]);
  }, [onChange, onSelect, selectedRef]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "c") {
      clipboardRef.current = structuredClone(
        docRef.current.elements.filter((el) => selectedRef.current.includes(el.id)),
      );
      return;
    }
    if (mod && event.key.toLowerCase() === "v") {
      const pasted = clipboardRef.current;
      if (pasted.length === 0) return;
      event.preventDefault();
      const fresh = pasted.map((el) => ({
        ...structuredClone(el),
        id: crypto.randomUUID(),
        position: { x: el.position.x + 24, y: el.position.y + 24 },
        groupId: null,
      }));
      onChange((doc) => {
        doc.elements.push(...fresh);
      });
      onSelect(fresh.map((el) => el.id));
      return;
    }
    if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) onRedo();
      else onUndo();
      return;
    }
    if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      onRedo();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelected();
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, { dx: number; dy: number }> = {
      ArrowLeft: { dx: -step, dy: 0 },
      ArrowRight: { dx: step, dy: 0 },
      ArrowUp: { dx: 0, dy: -step },
      ArrowDown: { dx: 0, dy: step },
    };
    const move = moves[event.key];
    if (move && selectedRef.current.length > 0) {
      event.preventDefault();
      const ids = new Set(selectedRef.current);
      onChange((doc) => {
        for (const el of doc.elements) {
          if (ids.has(el.id) && !el.locked) {
            el.position = { x: el.position.x + move.dx, y: el.position.y + move.dy };
          }
        }
      });
    }
  };

  return onKeyDown;
}
