"use client";

import { useMemo, type JSX } from "react";
import type { CanvasDocument } from "@onesource/shared";
import { elementBounds } from "./canvas-elements";

/**
 * 3.6.3: minimap overview. Renders every element as a small rect scaled
 * to fit the content bounds (plus the current viewport rectangle);
 * clicking jumps the viewport center to the clicked world point.
 */
const W = 168;
const H = 112;

export interface CanvasViewport {
  x: number;
  y: number;
  k: number;
}

export function CanvasMinimap({
  document,
  viewport,
  containerWidth,
  containerHeight,
  onJump,
}: {
  document: CanvasDocument;
  viewport: CanvasViewport;
  containerWidth: number;
  containerHeight: number;
  onJump: (worldX: number, worldY: number) => void;
}): JSX.Element {
  const { scale, ox, oy } = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of document.elements) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    if (!Number.isFinite(minX)) {
      return { scale: 1, ox: 0, oy: 0 };
    }
    const pad = 40;
    const bw = Math.max(1, maxX - minX + pad * 2);
    const bh = Math.max(1, maxY - minY + pad * 2);
    const s = Math.min(W / bw, H / bh);
    return { scale: s, ox: pad - minX, oy: pad - minY };
  }, [document.elements]);

  const toMini = (x: number, y: number) => ({ mx: (x + ox) * scale, my: (y + oy) * scale });
  const viewTopLeft = toMini(-viewport.x / viewport.k, -viewport.y / viewport.k);
  const viewW = (containerWidth / viewport.k) * scale;
  const viewH = (containerHeight / viewport.k) * scale;

  return (
    <svg
      width={W}
      height={H}
      role="button"
      aria-label="Canvas minimap"
      className="rounded border bg-transparent"
      style={{ borderColor: "var(--border)", background: "var(--background)", cursor: "pointer" }}
      onPointerDown={(event) => {
        const rect = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
        const mx = event.clientX - rect.left;
        const my = event.clientY - rect.top;
        onJump(mx / scale - ox, my / scale - oy);
      }}
    >
      {document.elements.map((el) => {
        const b = elementBounds(el);
        const p = toMini(b.x, b.y);
        return (
          <rect
            key={el.id}
            x={p.mx}
            y={p.my}
            width={Math.max(1.5, b.width * scale)}
            height={Math.max(1.5, b.height * scale)}
            fill="var(--muted)"
            opacity={0.55}
          />
        );
      })}
      <rect
        x={viewTopLeft.mx}
        y={viewTopLeft.my}
        width={viewW}
        height={viewH}
        fill="none"
        stroke="#2563eb"
        strokeWidth={1.2}
        pointerEvents="none"
      />
    </svg>
  );
}
