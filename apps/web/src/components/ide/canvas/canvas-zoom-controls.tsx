"use client";

import type { JSX } from "react";

/**
 * 3.6.6 (extracted): floating zoom controls shared by the freeform
 * and structured viewports (zoom out / percentage / zoom in / fit).
 */
export function CanvasZoomControls({
  k,
  onZoomOut,
  onZoomIn,
  onFit,
}: {
  k: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onFit: () => void;
}): JSX.Element {
  const buttonClass =
    "rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-on-surface shadow-sm hover:bg-surface-container-high";
  return (
    <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-1 text-xs shadow-sm">
      <button type="button" aria-label="Zoom out" className={buttonClass} onClick={onZoomOut}>
        −
      </button>
      <span
        aria-label="Zoom level"
        className="min-w-9 text-center text-on-surface-variant tabular-nums"
      >
        {Math.round(k * 100)}%
      </span>
      <button type="button" aria-label="Zoom in" className={buttonClass} onClick={onZoomIn}>
        +
      </button>
      <button type="button" aria-label="Fit to content" className={buttonClass} onClick={onFit}>
        Fit
      </button>
    </div>
  );
}
