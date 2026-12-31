"use client";

import { useRef, type JSX, type PointerEvent as ReactPointerEvent } from "react";
import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  resolvePresentationTheme,
  themeCssVariables,
  type PresentationLayoutRegion,
  type AlignmentSnapGuide,
  type PresentationThemeOverrides,
  type SlideElement,
  type VisualResolution,
} from "@onesource/shared";
import {
  ChartVisual,
  DiagramVisual,
  MetricVisual,
  ProductReferenceVisual,
  RoadmapVisual,
  TableVisual,
} from "./visual-element-renderers";

/**
 * Stage 3.13.3/3.13.4: DOM slide renderer. Elements are positioned
 * by percentage of the logical 1280x720 canvas so the same component
 * serves thumbnails and the stage. When onMoveElement is supplied,
 * pointer drag moves elements in logical coordinates and
 * onMoveEnd fires on pointer-up (the workspace persists then).
 */

interface SlideRendererProps {
  elements: SlideElement[];
  /** 3.13.5: dashed region guides for the slide's applied layout. */
  guides?: PresentationLayoutRegion[];
  /** 3.13.22: live alignment lines while dragging (snap feedback). */
  alignGuides?: AlignmentSnapGuide[];
  /** 3.13.6: deck theme; unknown/null resolves to DEFAULT. */
  themeId?: string | null;
  themeOverrides?: PresentationThemeOverrides | null;
  /** 3.13.11: server-resolved live bindings keyed by element id. */
  visuals?: Record<string, VisualResolution>;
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
  guides,
  alignGuides,
  themeId,
  themeOverrides,
  visuals,
  selectedElementId,
  onSelectElement,
  onMoveElement,
  onMoveEnd,
}: SlideRendererProps): JSX.Element {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const theme = resolvePresentationTheme(themeId, themeOverrides);
  const tokens = theme.tokens;

  // Drag state lives in a ref so move/up handlers always read the
  // pointer-down snapshot; pointer capture keeps events flowing to
  // the dragged element even when it moves under the cursor.
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    rect: DOMRect;
  } | null>(null);

  const dragPosition = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const drag = dragRef.current;
    if (!drag) return null;
    const dx = ((clientX - drag.startX) / drag.rect.width) * SLIDE_WIDTH;
    const dy = ((clientY - drag.startY) / drag.rect.height) * SLIDE_HEIGHT;
    return { x: clampRound(drag.origX + dx), y: clampRound(drag.origY + dy) };
  };

  const handlePointerDown = (event: ReactPointerEvent, element: SlideElement) => {
    onSelectElement?.(element.id);
    if (!onMoveElement) return;
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture is an enhancement; window-level fallbacks are unnecessary
      // because React re-renders keep handlers attached to the element.
    }
    dragRef.current = {
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      origX: element.x,
      origY: element.y,
      rect,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent) => {
    if (!onMoveElement) return;
    const pos = dragPosition(event.clientX, event.clientY);
    if (pos && dragRef.current) onMoveElement(dragRef.current.id, pos.x, pos.y);
  };

  const handlePointerUp = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
    // Final position from the up event itself, applied synchronously
    // before onMoveEnd so the workspace persists the dragged spot.
    if (onMoveElement) {
      const dx = ((event.clientX - drag.startX) / drag.rect.width) * SLIDE_WIDTH;
      const dy = ((event.clientY - drag.startY) / drag.rect.height) * SLIDE_HEIGHT;
      onMoveElement(drag.id, clampRound(drag.origX + dx), clampRound(drag.origY + dy));
    }
    onMoveEnd?.(drag.id);
  };

  const pick = (element: SlideElement) => ({
    onClick: () => onSelectElement?.(element.id),
    onPointerDown: onMoveElement
      ? (event: ReactPointerEvent) => handlePointerDown(event, element)
      : undefined,
    onPointerMove: onMoveElement ? handlePointerMove : undefined,
    onPointerUp: onMoveElement ? handlePointerUp : undefined,
    onPointerCancel: onMoveElement ? handlePointerUp : undefined,
  });

  const renderElement = (element: SlideElement): JSX.Element => {
    const selected = element.id === selectedElementId;
    const style: React.CSSProperties = {
      left: pct(element.x, SLIDE_WIDTH),
      top: pct(element.y, SLIDE_HEIGHT),
      width: pct(element.width, SLIDE_WIDTH),
      height: pct(element.height, SLIDE_HEIGHT),
      transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
      outline: selected ? "2px solid var(--primary)" : undefined,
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
              fontSize: `${element.fontSize ?? tokens.bodySize}px`,
              fontFamily:
                (element.fontSize ?? tokens.bodySize) >= 36 ? tokens.headingFont : tokens.bodyFont,
              fontWeight: element.fontWeight,
              textAlign: element.align,
              color: element.color ?? tokens.text,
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
                element.shape === "ELLIPSE"
                  ? "50%"
                  : element.shape === "ROUNDED"
                    ? `${tokens.radius + 4}px`
                    : `${tokens.radius}px`,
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
      case "CHART":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{ ...style, position: "absolute" }}
            {...pick(element)}
          >
            <ChartVisual element={element} tokens={tokens} />
          </div>
        );
      case "TABLE":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{ ...style, position: "absolute" }}
            {...pick(element)}
          >
            <TableVisual element={element} tokens={tokens} />
          </div>
        );
      case "DIAGRAM":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{ ...style, position: "absolute" }}
            {...pick(element)}
          >
            <DiagramVisual element={element} tokens={tokens} />
          </div>
        );
      case "ROADMAP":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{ ...style, position: "absolute" }}
            {...pick(element)}
          >
            <RoadmapVisual element={element} resolution={visuals?.[element.id]} tokens={tokens} />
          </div>
        );
      case "METRIC":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{ ...style, position: "absolute" }}
            {...pick(element)}
          >
            <MetricVisual element={element} resolution={visuals?.[element.id]} tokens={tokens} />
          </div>
        );
      case "PRODUCT_REFERENCE":
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            style={{ ...style, position: "absolute" }}
            {...pick(element)}
          >
            <ProductReferenceVisual
              element={element}
              resolution={visuals?.[element.id]}
              tokens={tokens}
            />
          </div>
        );
      default: {
        // Exhaustive: every kind above has a renderer; this guards
        // future kinds added to the union before their case lands.
        const fallback = element as unknown as SlideElement;
        return (
          <div
            key={fallback.id}
            data-element-id={fallback.id}
            style={{
              ...style,
              position: "absolute",
              border: `1px dashed ${tokens.border}`,
              background: tokens.surface,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "11px",
              color: tokens.muted,
              overflow: "hidden",
            }}
            {...pick(fallback)}
          >
            {fallback.kind}
          </div>
        );
      }
    }
  };

  return (
    <div
      ref={boxRef}
      data-testid="slide-renderer"
      data-theme-id={theme.id}
      style={
        {
          position: "relative",
          width: "100%",
          aspectRatio: `${SLIDE_WIDTH} / ${SLIDE_HEIGHT}`,
          background: tokens.background,
          color: tokens.text,
          fontFamily: tokens.bodyFont,
          overflow: "hidden",
          ...themeCssVariables(tokens),
        } as React.CSSProperties
      }
    >
      {guides?.map((region) => (
        <div
          key={region.slotId}
          data-testid="layout-guide"
          data-slot-id={region.slotId}
          style={{
            position: "absolute",
            left: pct(region.x, SLIDE_WIDTH),
            top: pct(region.y, SLIDE_HEIGHT),
            width: pct(region.width, SLIDE_WIDTH),
            height: pct(region.height, SLIDE_HEIGHT),
            border: `1px dashed ${tokens.accent}`,
            pointerEvents: "none",
          }}
        />
      ))}
      {alignGuides?.map((guide, i) => (
        <div
          key={`${guide.axis}-${i}`}
          data-testid="align-guide"
          style={{
            position: "absolute",
            left: guide.axis === "x" ? pct(guide.position, SLIDE_WIDTH) : 0,
            top: guide.axis === "y" ? pct(guide.position, SLIDE_HEIGHT) : 0,
            width: guide.axis === "x" ? 2 : "100%",
            height: guide.axis === "y" ? 2 : "100%",
            background: "#db2777",
            pointerEvents: "none",
          }}
        />
      ))}
      {elements.map((el) => renderElement(el))}
    </div>
  );
}
