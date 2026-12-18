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
  const buttonStyle = {
    borderColor: "var(--border)",
    background: "var(--background)",
  } as const;
  return (
    <div className="absolute bottom-3 left-3 flex items-center gap-1 text-xs">
      <button
        type="button"
        aria-label="Zoom out"
        className="rounded border bg-transparent px-2 py-1"
        style={buttonStyle}
        onClick={onZoomOut}
      >
        −
      </button>
      <span aria-label="Zoom level" style={{ color: "var(--muted)" }}>
        {Math.round(k * 100)}%
      </span>
      <button
        type="button"
        aria-label="Zoom in"
        className="rounded border px-2 py-1"
        style={buttonStyle}
        onClick={onZoomIn}
      >
        +
      </button>
      <button
        type="button"
        aria-label="Fit to content"
        className="rounded border px-2 py-1"
        style={buttonStyle}
        onClick={onFit}
      >
        Fit
      </button>
    </div>
  );
}
