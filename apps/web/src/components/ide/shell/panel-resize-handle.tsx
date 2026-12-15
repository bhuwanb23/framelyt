"use client";

import { useRef, type JSX, type KeyboardEvent as ReactKeyboardEvent } from "react";

/**
 * 3.1.8: one resize handle for every panel.
 * Vertical handles (sidebar, AI panel, split pane) move left/right.
 * The horizontal handle (bottom panel) moves up/down.
 * Drag with the pointer, or focus it and use arrow keys.
 * Double-click resets that panel to its default size.
 * The caller clamps the value, so the center editor keeps its minimum.
 */
export type PanelResizeHandleProps = {
  label: string;
  orientation: "vertical" | "horizontal";
  /** 1 when moving right/down grows the panel. -1 when it shrinks it. */
  direction: 1 | -1;
  min: number;
  max: number;
  value: number;
  onResize: (nextPx: number) => void;
  onReset: () => void;
  className?: string;
};

export function PanelResizeHandle({
  label,
  orientation,
  direction,
  min,
  max,
  value,
  onResize,
  onReset,
  className: extraClassName,
}: PanelResizeHandleProps): JSX.Element {
  const dragRef = useRef<{ startPos: number; startValue: number } | null>(null);

  const apply = (next: number): void => {
    onResize(Math.min(max, Math.max(min, next)));
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const pos = orientation === "vertical" ? event.clientX : event.clientY;
    dragRef.current = { startPos: pos, startValue: value };
    const move = (moveEvent: PointerEvent): void => {
      const drag = dragRef.current;
      if (!drag) return;
      const posNow = orientation === "vertical" ? moveEvent.clientX : moveEvent.clientY;
      const delta = (posNow - drag.startPos) * direction;
      apply(drag.startValue + delta);
    };
    const up = (): void => {
      dragRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    document.body.style.cursor = orientation === "vertical" ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 48 : 16;
    const prevKey = orientation === "vertical" ? "ArrowLeft" : "ArrowUp";
    const nextKey = orientation === "vertical" ? "ArrowRight" : "ArrowDown";
    if (event.key === prevKey) {
      event.preventDefault();
      apply(value - step * direction);
    } else if (event.key === nextKey) {
      event.preventDefault();
      apply(value + step * direction);
    }
  };

  const className =
    (orientation === "vertical"
      ? "group relative z-10 h-auto w-3 shrink-0 self-stretch cursor-col-resize touch-none select-none focus:outline-none"
      : "group relative z-10 h-3 w-auto shrink-0 self-stretch cursor-row-resize touch-none select-none focus:outline-none") +
    (extraClassName ? ` ${extraClassName}` : "");

  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={orientation === "vertical" ? "vertical" : "horizontal"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      title={`${label}. Drag, use arrow keys, or double-click to reset.`}
      data-testid={`panel-resize-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
      className={className}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onReset()}
    >
      <span
        aria-hidden="true"
        className={
          orientation === "vertical"
            ? "absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent group-hover:bg-neutral-400 group-focus-visible:bg-neutral-500 dark:group-hover:bg-neutral-500"
            : "absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-transparent group-hover:bg-neutral-400 group-focus-visible:bg-neutral-500 dark:group-hover:bg-neutral-500"
        }
      />
    </div>
  );
}
