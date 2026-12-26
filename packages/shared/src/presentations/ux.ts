import type { SlideElement } from "./deck.js";

/**
 * Stage 3.13.22: pure editor-UX helpers — grid snapping,
 * alignment snapping against sibling elements, and grouping
 * membership. The web editor applies these during drags and
 * keyboard nudges; everything here is deterministic and pure.
 */

/** Default snap grid in slide units (1280x720 canvas). */
export const SLIDE_SNAP_GRID = 8;

/** Default alignment tolerance in slide units. */
export const SLIDE_ALIGN_THRESHOLD = 6;

/** Snap a coordinate to the nearest grid multiple. */
export function snapToSlideGrid(value: number, grid: number = SLIDE_SNAP_GRID): number {
  if (!Number.isFinite(value) || grid <= 0) return Math.round(value);
  return Math.round(value / grid) * grid;
}

export interface SlideRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AlignmentSnapGuide {
  axis: "x" | "y";
  /** Slide coordinate of the guide line. */
  position: number;
}

export interface AlignmentSnapResult {
  x: number;
  y: number;
  guides: AlignmentSnapGuide[];
}

function anchorOffsets(size: number): number[] {
  return [0, size / 2, size];
}

/**
 * Snap a dragged rect's position: first to alignment lines formed
 * by sibling edges/centers (within threshold), then to the grid.
 * Alignment wins when both apply; returned guides mark the
 * alignment lines that were matched.
 */
export function computeAlignmentSnap(
  target: SlideRect,
  others: SlideRect[],
  threshold: number = SLIDE_ALIGN_THRESHOLD,
): AlignmentSnapResult {
  const guides: AlignmentSnapGuide[] = [];
  let x = snapToSlideGrid(target.x);
  let y = snapToSlideGrid(target.y);

  let bestX: { delta: number; desired: number; line: number } | null = null;
  let bestY: { delta: number; desired: number; line: number } | null = null;
  for (const other of others) {
    for (const line of anchorOffsets(other.width).map((o) => other.x + o)) {
      for (const off of anchorOffsets(target.width)) {
        const desired = line - off;
        const delta = Math.abs(desired - target.x);
        if (delta <= threshold && (!bestX || delta < bestX.delta)) {
          bestX = { delta, desired, line };
        }
      }
    }
    for (const line of anchorOffsets(other.height).map((o) => other.y + o)) {
      for (const off of anchorOffsets(target.height)) {
        const desired = line - off;
        const delta = Math.abs(desired - target.y);
        if (delta <= threshold && (!bestY || delta < bestY.delta)) {
          bestY = { delta, desired, line };
        }
      }
    }
  }
  if (bestX) {
    x = Math.round(bestX.desired);
    guides.push({ axis: "x", position: bestX.line });
  }
  if (bestY) {
    y = Math.round(bestY.desired);
    guides.push({ axis: "y", position: bestY.line });
  }
  return { x: Math.max(0, x), y: Math.max(0, y), guides };
}

/**
 * Ids of every element sharing the given element's group,
 * including itself. Ungrouped elements return just themselves.
 */
export function slideGroupMemberIds(elements: SlideElement[], elementId: string): string[] {
  const self = elements.find((el) => el.id === elementId);
  if (!self || !self.groupId) return self ? [elementId] : [];
  return elements.filter((el) => el.groupId === self.groupId).map((el) => el.id);
}

/**
 * Move an element (and its group, by the same delta) to a new
 * position. Returns a new elements array; unknown ids return
 * the input unchanged.
 */
export function moveElementWithGroup(
  elements: SlideElement[],
  elementId: string,
  x: number,
  y: number,
): SlideElement[] {
  const self = elements.find((el) => el.id === elementId);
  if (!self) return elements;
  const dx = x - self.x;
  const dy = y - self.y;
  const memberIds = new Set(slideGroupMemberIds(elements, elementId));
  return elements.map((el) =>
    memberIds.has(el.id)
      ? { ...el, x: Math.max(0, Math.round(el.x + dx)), y: Math.max(0, Math.round(el.y + dy)) }
      : el,
  );
}
