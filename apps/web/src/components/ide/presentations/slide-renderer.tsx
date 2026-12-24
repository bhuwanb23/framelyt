"use client";

import { useRef, type JSX, type PointerEvent as ReactPointerEvent } from "react";
import { SLIDE_HEIGHT, SLIDE_WIDTH, type SlideElement } from "@onesource/shared";

/**
 * Stage 3.13.3/3.13.4: DOM slide renderer. Elements are positioned
 * by percentage of the logical 1280x720 canvas so the same component
 * serves thumbnails and the stage. When onMoveElement is supplied,
 * pointer drag moves elements in logical coordinates and
 * onMoveEnd fires on pointer-up (the workspace persists then).
 */

interface SlideRendererProps {
  elements: SlideElement[];
  selectedElementId?: string | null;
  onSelectElement?: (elementId: string) => void;
  onMoveElement?: (elementId: string, x: number, y: number) => void;
  onMoveEnd?: (elementId: string) => void;
}

function pct(value: number, total: number): string {
  return `${(value / total) * 100}%`;
}

function clampRound(value: number): number {
  return Math.max(0, Math.round(value));
}

export function SlideRenderer({
  elements,
  selectedElementId,
  onSelectElement,
  onMoveElement,
  onMoveEnd,
}: SlideRendererProps): JSX.Element {
  const boxRef = useRef<HTMLDivElement | null>(null);

  const handlePointerDown = (event: ReactPointerEvent, element: SlideElement) => {
    onSelectElement?.(element.id);
    if (!onMoveElement) return;
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const origX = element.x;
    const origY = element.y;
    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * SLIDE_WIDTH;
      const dy = ((ev.clientY - startY) / rect.height) * SLIDE_HEIGHT;
      onMoveElement(element.id, clampRound(origX + dx), clampRound(origY + dy));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      onMoveEnd?.(element.id);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const pick = (element: SlideElement) => ({
    onClick: () => onSelectElement?.(element.id),
    onPointerDown: onMoveElement
      ? (event: ReactPointerEvent) => handlePointerDown(event, element)
      : undefined,
  });

  const renderElement = (element: SlideElement): JSX.Element => {
    const selected = element.id === selectedElementId;
    const style: React.CSSProperties = {
      left: pct(element.x, SLIDE_WIDTH),
      top: pct(element.y, SLIDE_HEIGHT),
      width: pct(element.width, SLIDE_WIDTH),
      height: pct(element.height, SLIDE_HEIGHT),
      transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
      outline: selected ? "2px solid #2563eb" : undefined,
      display: element.visible === false ? "none" : undefined,
      cursor: onMoveElement ? "move" : onSelectElement ? "pointer" : undefined,
    };

    switch (element.kind) {
      case "TEXT":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{
              ...style,
              position: "absolute",
              fontSize: element.fontSize ? `${element.fontSize}px` : undefined,
              fontWeight: element.fontWeight,
              textAlign: element.align,
              color: element.color,
              overflow: "hidden",
            }}
            {...pick(element)}
          >
            {element.text}
          </div>
        );
      case "SHAPE":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{
              ...style,
              position: "absolute",
              background: element.fill,
              border: element.stroke
                ? `${element.strokeWidth ?? 1}px solid ${element.stroke}`
                : undefined,
              borderRadius:
                element.shape === "ROUNDED"
                  ? "12px"
                  : element.shape === "ELLIPSE"
                    ? "50%"
                    : undefined,
            }}
            {...pick(element)}
          />
        );
      case "IMAGE":
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={element.id}
            data-element-id={element.id}
            src={element.src}
            alt={element.alt ?? ""}
            style={{ ...style, position: "absolute", objectFit: "cover" }}
            {...pick(element)}
          />
        );
      case "ICON":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{
              ...style,
              position: "absolute",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
            }}
            {...pick(element)}
          >
            {element.icon}
          </div>
        );
      default:
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{
              ...style,
              position: "absolute",
              border: "1px dashed var(--border, #999)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "11px",
              color: "var(--muted)",
              overflow: "hidden",
            }}
            {...pick(element)}
          >
            {element.kind}
          </div>
        );
    }
  };

  return (
    <div
      ref={boxRef}
      data-testid="slide-renderer"
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: `${SLIDE_WIDTH} / ${SLIDE_HEIGHT}`,
        background: "#ffffff",
        overflow: "hidden",
      }}
    >
      {elements.map((el) => renderElement(el))}
    </div>
  );
}
