"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type DragEvent as ReactDragEvent,
} from "react";
import type { CanvasDocument, CanvasElement } from "@onesource/shared";
import { CanvasElementView, elementBounds, elementCenter } from "./canvas-elements";
import { CanvasMinimap, type CanvasViewport } from "./canvas-minimap";
import { ConnectionLayer, type ConnectPreview } from "./canvas-connections";
import { EdgeHitPaths } from "./structured-handles";
import { usePaletteDrop, type PaletteSpec } from "./elements-palette";
import { CanvasZoomControls } from "./canvas-zoom-controls";
import { useCanvasShortcuts } from "./use-canvas-shortcuts";
import { useDiagramViewport } from "./use-diagram-viewport";
import { SnapGuideLines } from "./canvas-snap-guides";
import { documentBounds, snapDragOffset, type SnapGuide } from "@onesource/shared";

/**
 * 3.6.3: infinite freeform viewport (custom SVG renderer).
 *
 * Owns the viewport transform (pan/zoom/fit), pointer interactions
 * (drag, marquee/shift-select, draw, click-click connect), keyboard
 * editing (delete/copy/paste/nudge/undo shortcuts), and the minimap.
 * Document mutations go through `onChange` (the studio store owns
 * document state, undo history, and autosave); drags render with a
 * local offset and commit once on pointer-up so undo stays one-step.
 */
export type CanvasTool = "select" | "draw" | "connect";

interface DragState {
  ids: string[];
  startWorld: { x: number; y: number };
  offset: { dx: number; dy: number };
}

export function FreeformCanvas({
  document,
  tool,
  selectedIds,
  onSelect,
  onChange,
  onUndo,
  onRedo,
  selectedConnectionId,
  onSelectConnection,
  onPlaceAt,
  peerSelectedIds,
}: {
  document: CanvasDocument;
  tool: CanvasTool;
  selectedIds: string[];
  // Stage 3.15.9: elements collaborators currently have selected.
  peerSelectedIds?: string[];
  onSelect: (ids: string[]) => void;
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
  onUndo: () => void;
  onRedo: () => void;
  selectedConnectionId?: string | null;
  onSelectConnection?: (id: string | null) => void;
  onPlaceAt?: (spec: PaletteSpec, world: { x: number; y: number }) => void;
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState<{ startX: number; startY: number; vx: number; vy: number } | null>(
    null,
  );
  const [drag, setDrag] = useState<DragState | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null,
  );
  const [drawPoints, setDrawPoints] = useState<Array<{ x: number; y: number }> | null>(null);
  // Ref mirror for the window-level pointerup commit (below): the SVG
  // onPointerUp alone misses releases that land outside the element
  // (or are not retargeted to it), leaving strokes uncommitted.
  const drawPointsRef = useRef<Array<{ x: number; y: number }> | null>(null);
  drawPointsRef.current = drawPoints;
  const commitDraw = useCallback(() => {
    const pts = drawPointsRef.current;
    drawPointsRef.current = null;
    setDrawPoints(null);
    if (!pts || pts.length < 2) return;
    const first = pts[0]!;
    const origin = { x: first.x, y: first.y };
    const points = pts.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }));
    onChange((doc) => {
      doc.elements.push({
        id: crypto.randomUUID(),
        type: "draw",
        position: origin,
        content: { points, strokeWidth: 3 },
      });
    });
  }, [onChange]);
  useEffect(() => {
    window.addEventListener("pointerup", commitDraw);
    return () => window.removeEventListener("pointerup", commitDraw);
  }, [commitDraw]);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const clipboardRef = useRef<CanvasElement[]>([]);
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const docRef = useRef(document);
  docRef.current = document;

  const onKeyDown = useCanvasShortcuts({
    selectedRef,
    docRef,
    clipboardRef,
    onChange,
    onSelect,
    onUndo,
    onRedo,
  });

  // 3.6.20: shared viewport hook (was an inline copy of the structured one).
  const { view, setView, size, toWorld, onWheel, fitToContent } = useDiagramViewport({
    containerRef,
    getDoc: () => docRef.current,
  });
  void size;

  const onElementPointerDown = (el: CanvasElement, event: ReactPointerEvent<SVGGElement>) => {
    event.stopPropagation();
    onSelectConnection?.(null);
    (event.target as Element)?.setPointerCapture?.(event.pointerId);
    if (tool === "connect") {
      if (!connectFrom) {
        setConnectFrom(el.id);
        return;
      }
      if (connectFrom === el.id) {
        setConnectFrom(null);
        return;
      }
      const fromId = connectFrom;
      setConnectFrom(null);
      onChange((doc) => {
        doc.connections.push({
          id: crypto.randomUUID(),
          fromElementId: fromId,
          toElementId: el.id,
          kind: "CURVED",
          style: "SOLID",
          startArrow: "NONE",
          endArrow: "ARROW",
        });
      });
      return;
    }
    if (tool === "draw") return;
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    let ids = selectedRef.current;
    if (additive) {
      ids = ids.includes(el.id) ? ids.filter((id) => id !== el.id) : [...ids, el.id];
    } else if (!ids.includes(el.id)) {
      ids = [el.id];
    }
    onSelect(ids);
    const world = toWorld(event.clientX, event.clientY);
    setDrag({ ids, startWorld: world, offset: { dx: 0, dy: 0 } });
  };

  const onBackgroundPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    onSelectConnection?.(null);
    const world = toWorld(event.clientX, event.clientY);
    if (tool === "draw") {
      setDrawPoints([world]);
      return;
    }
    if (tool === "connect") {
      setConnectFrom(null);
      return;
    }
    if (event.shiftKey) {
      setMarquee({ x0: world.x, y0: world.y, x1: world.x, y1: world.y });
      return;
    }
    onSelect([]);
    setPan({ startX: event.clientX, startY: event.clientY, vx: view.x, vy: view.y });
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const world = toWorld(event.clientX, event.clientY);
    setCursorWorld(world);
    if (pan) {
      setView((v) => ({
        ...v,
        x: pan.vx + (event.clientX - pan.startX),
        y: pan.vy + (event.clientY - pan.startY),
      }));
      return;
    }
    if (drag) {
      const raw = { dx: world.x - drag.startWorld.x, dy: world.y - drag.startWorld.y };
      const snapped = snapDragOffset(docRef.current, drag.ids, raw);
      setSnapGuides(snapped.guides);
      setDrag({ ...drag, offset: { dx: snapped.dx, dy: snapped.dy } });
      return;
    }
    if (marquee) {
      setMarquee({ ...marquee, x1: world.x, y1: world.y });
      return;
    }
    if (drawPoints) {
      const last = drawPoints[drawPoints.length - 1];
      if (!last || Math.hypot(world.x - last.x, world.y - last.y) > 3) {
        setDrawPoints([...drawPoints, world]);
      }
    }
  };

  const onPointerUp = () => {
    setSnapGuides([]);
    if (drag && (drag.offset.dx !== 0 || drag.offset.dy !== 0)) {
      const { dx, dy } = drag.offset;
      const ids = new Set(drag.ids);
      onChange((doc) => {
        for (const el of doc.elements) {
          if (ids.has(el.id) && !el.locked) {
            el.position = { x: el.position.x + dx, y: el.position.y + dy };
          }
        }
      });
    }
    if (marquee) {
      const x0 = Math.min(marquee.x0, marquee.x1);
      const x1 = Math.max(marquee.x0, marquee.x1);
      const y0 = Math.min(marquee.y0, marquee.y1);
      const y1 = Math.max(marquee.y0, marquee.y1);
      const hit = docRef.current.elements
        .filter((el) => {
          const b = elementBounds(el);
          return b.x < x1 && b.x + b.width > x0 && b.y < y1 && b.y + b.height > y0;
        })
        .map((el) => el.id);
      onSelect(hit);
    }
    if (drawPoints && drawPoints.length >= 2) {
      commitDraw();
    }
    setPan(null);
    setDrag(null);
    setMarquee(null);
    setDrawPoints(null);
  };

  const { onDragOver, onDrop } = usePaletteDrop(onPlaceAt, toWorld);

  const byId = new Map(document.elements.map((el) => [el.id, el]));
  const connectPreview: ConnectPreview | null = (() => {
    if (tool !== "connect" || !connectFrom || !cursorWorld) return null;
    const from = byId.get(connectFrom);
    if (!from) return null;
    const c = elementCenter(from);
    return { x1: c.x, y1: c.y, x2: cursorWorld.x, y2: cursorWorld.y };
  })();

  return (
    <div
      ref={containerRef}
      className="relative min-h-0 flex-1 overflow-hidden outline-none"
      tabIndex={0}
      role="application"
      aria-label="Freeform canvas"
      onKeyDown={onKeyDown}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <svg
        width="100%"
        height="100%"
        className="block touch-none"
        style={{
          background: "var(--background)",
          cursor: tool === "draw" ? "crosshair" : pan ? "grabbing" : "default",
        }}
        onPointerDown={onBackgroundPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setCursorWorld(null)}
        onWheel={onWheel}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <ConnectionLayer
            document={document}
            byId={byId}
            preview={connectPreview}
            selectedId={selectedConnectionId}
          />
          <EdgeHitPaths
            document={document}
            byId={byId}
            onSelectEdge={(id) => onSelectConnection?.(id)}
            onEditEdge={(id) => onSelectConnection?.(id)}
          />
          {document.elements.map((el) => (
            <CanvasElementView
              key={el.id}
              element={el}
              selected={selectedIds.includes(el.id)}
              peerSelected={peerSelectedIds?.includes(el.id) ?? false}
              dragOffset={drag && drag.ids.includes(el.id) ? drag.offset : undefined}
              onPointerDown={onElementPointerDown}
            />
          ))}
          <SnapGuideLines guides={snapGuides} bounds={documentBounds(document)} />
          {drawPoints && drawPoints.length > 0 ? (
            <polyline
              points={drawPoints.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          ) : null}
          {marquee ? (
            <rect
              x={Math.min(marquee.x0, marquee.x1)}
              y={Math.min(marquee.y0, marquee.y1)}
              width={Math.abs(marquee.x1 - marquee.x0)}
              height={Math.abs(marquee.y1 - marquee.y0)}
              fill="rgba(37,99,235,0.08)"
              stroke="var(--primary)"
              strokeWidth={1}
              pointerEvents="none"
            />
          ) : null}
        </g>
      </svg>
      <CanvasZoomControls
        k={view.k}
        onZoomOut={() => setView((v) => ({ ...v, k: Math.max(0.1, v.k / 1.2) }))}
        onZoomIn={() => setView((v) => ({ ...v, k: Math.min(4, v.k * 1.2) }))}
        onFit={fitToContent}
      />
      <div className="absolute bottom-3 right-3">
        <CanvasMinimap
          document={document}
          viewport={view}
          containerWidth={size.width}
          containerHeight={size.height}
          onJump={(wx, wy) =>
            setView((v) => ({ ...v, x: size.width / 2 - wx * v.k, y: size.height / 2 - wy * v.k }))
          }
        />
      </div>
    </div>
  );
}
