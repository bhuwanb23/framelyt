import type { CanvasDocument } from "./connection.js";
import type { CanvasElement } from "./element.js";

/**
 * 3.6.17/3.6.18 shared element geometry. Default sizes mirror the web
 * renderer's (canvas-elements.tsx) so layout, quality checks, snap,
 * and SVG/PDF export all agree on where an element sits even when it
 * carries no explicit size.
 */

export const DEFAULT_ELEMENT_SIZES: Record<
  CanvasElement["type"],
  { width: number; height: number }
> = {
  sticky: { width: 180, height: 140 },
  text: { width: 220, height: 48 },
  shape: { width: 180, height: 110 },
  draw: { width: 200, height: 120 },
  image: { width: 240, height: 160 },
  frame: { width: 420, height: 300 },
  "product-card": { width: 240, height: 118 },
  node: { width: 190, height: 84 },
};

export interface ElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function elementRect(el: CanvasElement): ElementRect {
  const size = el.size ?? DEFAULT_ELEMENT_SIZES[el.type];
  return { x: el.position.x, y: el.position.y, width: size.width, height: size.height };
}

export function elementCenter(el: CanvasElement): { x: number; y: number } {
  const r = elementRect(el);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

export function documentBounds(doc: CanvasDocument, elementIds?: ReadonlySet<string>): ElementRect {
  const els = elementIds ? doc.elements.filter((e) => elementIds.has(e.id)) : doc.elements;
  if (els.length === 0) return { x: 0, y: 0, width: 1, height: 1 };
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
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

/** True when two rects overlap with positive area (shared edges do not count). */
export function rectsOverlap(a: ElementRect, b: ElementRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
