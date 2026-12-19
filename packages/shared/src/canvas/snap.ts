import type { CanvasDocument } from "./connection.js";
import { elementRect, type ElementRect } from "./geometry.js";

/**
 * 3.6.20 smart alignment: pure snap computation for drags plus
 * align/distribute transforms for multi-selections. Snapping adjusts
 * the drag offset when the dragged bounding box's edges/centers come
 * within threshold of a stationary element's, and reports the guide
 * coordinates so viewports can draw lines. All explicit/deterministic.
 */

export interface SnapGuide {
  axis: "x" | "y";
  at: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

export function snapDragOffset(
  doc: CanvasDocument,
  dragIds: readonly string[],
  rawOffset: { dx: number; dy: number },
  threshold = 8,
): SnapResult {
  const dragSet = new Set(dragIds);
  const dragged = doc.elements.filter((el) => dragSet.has(el.id));
  const stationary = doc.elements.filter((el) => !dragSet.has(el.id));
  if (dragged.length === 0) return { dx: rawOffset.dx, dy: rawOffset.dy, guides: [] };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of dragged) {
    const r = elementRect(el);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const draggedXs = [minX + rawOffset.dx, centerX + rawOffset.dx, maxX + rawOffset.dx];
  const draggedYs = [minY + rawOffset.dy, centerY + rawOffset.dy, maxY + rawOffset.dy];

  let bestDx = 0;
  let bestDy = 0;
  let guideX: number | null = null;
  let guideY: number | null = null;
  let bestXDist = threshold + 1;
  let bestYDist = threshold + 1;

  for (const el of stationary) {
    const r: ElementRect = elementRect(el);
    const targetsX = [r.x, r.x + r.width / 2, r.x + r.width];
    const targetsY = [r.y, r.y + r.height / 2, r.y + r.height];
    for (const tx of targetsX) {
      for (const dxPos of draggedXs) {
        const dist = Math.abs(tx - dxPos);
        if (dist < bestXDist) {
          bestXDist = dist;
          bestDx = tx - dxPos;
          guideX = tx;
        }
      }
    }
    for (const ty of targetsY) {
      for (const dyPos of draggedYs) {
        const dist = Math.abs(ty - dyPos);
        if (dist < bestYDist) {
          bestYDist = dist;
          bestDy = ty - dyPos;
          guideY = ty;
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (guideX !== null && bestXDist <= threshold) guides.push({ axis: "x", at: guideX });
  if (guideY !== null && bestYDist <= threshold) guides.push({ axis: "y", at: guideY });
  return {
    dx: rawOffset.dx + (bestXDist <= threshold ? bestDx : 0),
    dy: rawOffset.dy + (bestYDist <= threshold ? bestDy : 0),
    guides,
  };
}

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type DistributeMode = "horizontal" | "vertical";

/** New positions aligning the given elements (selection bbox anchors). */
export function alignedPositions(
  doc: CanvasDocument,
  ids: readonly string[],
  mode: AlignMode,
): Map<string, { x: number; y: number }> {
  const els = doc.elements.filter((el) => ids.includes(el.id));
  const out = new Map<string, { x: number; y: number }>();
  if (els.length === 0) return out;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of els) {
    const r = elementRect(el);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  for (const el of els) {
    const r = elementRect(el);
    let { x } = r;
    let { y } = r;
    if (mode === "left") x = minX;
    if (mode === "center") x = centerX - r.width / 2;
    if (mode === "right") x = maxX - r.width;
    if (mode === "top") y = minY;
    if (mode === "middle") y = centerY - r.height / 2;
    if (mode === "bottom") y = maxY - r.height;
    out.set(el.id, { x, y });
  }
  return out;
}

/** New positions evenly distributing centers between first and last. */
export function distributedPositions(
  doc: CanvasDocument,
  ids: readonly string[],
  mode: DistributeMode,
): Map<string, { x: number; y: number }> {
  const els = doc.elements.filter((el) => ids.includes(el.id));
  const out = new Map<string, { x: number; y: number }>();
  if (els.length < 3) {
    for (const el of els) out.set(el.id, { ...el.position });
    return out;
  }
  const sorted = [...els].sort((a, b) => {
    const ra = elementRect(a);
    const rb = elementRect(b);
    return mode === "horizontal"
      ? ra.x - rb.x || a.id.localeCompare(b.id)
      : ra.y - rb.y || a.id.localeCompare(b.id);
  });
  const center = (el: (typeof els)[number]) => {
    const r = elementRect(el);
    return mode === "horizontal" ? r.x + r.width / 2 : r.y + r.height / 2;
  };
  const first = center(sorted[0]!);
  const last = center(sorted[sorted.length - 1]!);
  sorted.forEach((el, i) => {
    const r = elementRect(el);
    const c = first + ((last - first) * i) / (sorted.length - 1);
    out.set(
      el.id,
      mode === "horizontal" ? { x: c - r.width / 2, y: r.y } : { x: r.x, y: c - r.height / 2 },
    );
  });
  return out;
}
