"use client";

import type { JSX } from "react";
import type { AlignMode } from "@onesource/shared";

/**
 * 3.6.20 selection bar (in-flow strip below the diagram row, so it
 * never overlays the inspector or zoom controls): align/distribute (pure shared
 * geometry), z-order (element array order = paint order), and a
 * quick Ask-AI entry that seeds the AI panel with the selection.
 */

export type ZOrderDirection = "front" | "back" | "forward" | "backward";

const ALIGN_BUTTONS: { mode: AlignMode; label: string }[] = [
  { mode: "left", label: "Align left" },
  { mode: "center", label: "Align centers" },
  { mode: "right", label: "Align right" },
  { mode: "top", label: "Align top" },
  { mode: "middle", label: "Align middles" },
  { mode: "bottom", label: "Align bottom" },
];

export function CanvasSelectionBar({
  visible,
  canDistribute,
  onAlign,
  onDistribute,
  onZOrder,
  onAskAi,
}: {
  visible: boolean;
  canDistribute: boolean;
  onAlign: (mode: AlignMode) => void;
  onDistribute: (axis: "horizontal" | "vertical") => void;
  onZOrder: (direction: ZOrderDirection) => void;
  onAskAi: () => void;
}): JSX.Element | null {
  if (!visible) return null;
  const buttonClass =
    "rounded-lg px-2 py-1 text-[11px] text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface";
  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      className="pointer-events-none flex w-full shrink-0 justify-center px-1 py-1"
    >
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest px-2 py-1 shadow-lg">
        {ALIGN_BUTTONS.map((btn) => (
          <button
            key={btn.mode}
            type="button"
            className={buttonClass}
            onClick={() => onAlign(btn.mode)}
          >
            {btn.label}
          </button>
        ))}
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-outline-variant" />
        <button
          type="button"
          className={buttonClass}
          disabled={!canDistribute}
          onClick={() => onDistribute("horizontal")}
        >
          Distribute horizontally
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={!canDistribute}
          onClick={() => onDistribute("vertical")}
        >
          Distribute vertically
        </button>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-outline-variant" />
        <button type="button" className={buttonClass} onClick={() => onZOrder("front")}>
          Bring to front
        </button>
        <button type="button" className={buttonClass} onClick={() => onZOrder("back")}>
          Send to back
        </button>
        <button type="button" className={buttonClass} onClick={() => onZOrder("forward")}>
          Bring forward
        </button>
        <button type="button" className={buttonClass} onClick={() => onZOrder("backward")}>
          Send backward
        </button>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-outline-variant" />
        <button
          type="button"
          aria-label="Ask AI about selection"
          className={`${buttonClass} bg-primary text-on-primary hover:opacity-90`}
          onClick={onAskAi}
        >
          Ask AI
        </button>
      </div>
    </div>
  );
}
