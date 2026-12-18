"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CanvasConnection, CanvasDocument, CanvasElement } from "@onesource/shared";
import { CanvasElementView, elementBounds, elementCenter } from "./canvas-elements";
import { CanvasMinimap, type CanvasViewport } from "./canvas-minimap";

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

function borderPoint(
  center: { x: number; y: number },
  toward: { x: number; y: number },
  bounds: { width: number; height: number },
): { x: number; y: number } {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  if (dx === 0 && dy === 0) return center;
  const tx = dx === 0 ? Infinity : bounds.width / 2 / Math.abs(dx);
  const ty = dy === 0 ? Infinity : bounds.height / 2 / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: center.x + dx * t, y: center.y + dy * t };
}

function connectionPath(conn: CanvasConnection, from: CanvasElement, to: CanvasElement): string {
  const fc = elementCenter(from);
  const tc = elementCenter(to);
  const fb = elementBounds(from);
  const tb = elementBounds(to);
  const s = borderPoint(fc, tc, fb);
  const e = borderPoint(tc, fc, tb);
  if (conn.kind === "STRAIGHT") return `M ${s.x} ${s.y} L ${e.x} ${e.y}`;
  if (conn.kind === "ELBOW") {
    const midX = (s.x + e.x) / 2;
    return `M ${s.x} ${s.y} H ${midX} V ${e.y} H ${e.x}`;
  }
  const mx = (s.x + e.x) / 2;
  const my = (s.y + e.y) / 2;
  const dx = e.x - s.x;
  const dy = e.y - s.y;
  const len = Math.hypot(dx, dy) || 1;
  const off = len * 0.18;
  const cx = mx + (-dy / len) * off;
  const cy = my + (dx / len) * off;
  return `M ${s.x} ${s.y} Q ${cx} ${cy} ${e.x} ${e.y}`;
}

export function FreeformCanvas({
  document,
  tool,
  selectedIds,
  onSelect,
  onChange,
  onUndo,
  onRedo,
}: {
  document: CanvasDocument;
  tool: CanvasTool;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
  onUndo: () => void;
  onRedo: () => void;
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<CanvasViewport>({ x: 60, y: 40, k: 1 });
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 800, height: 600 });
  const [pan, setPan] = useState<{ startX: number; startY: number; vx: number; vy: number } | null>(
    null,
  );
  const [drag, setDrag] = useState<DragState | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null,
  );
  const [drawPoints, setDrawPoints] = useState<Array<{ x: number; y: number }> | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const clipboardRef = useRef<CanvasElement[]>([]);
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const docRef = useRef(document);
  docRef.current = document;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - view.x) / view.k,
        y: (clientY - rect.top - view.y) / view.k,
      };
    },
    [view],
  );

  const fitToContent = useCallback(() => {
    const els = docRef.current.elements;
    if (els.length === 0) {
      setView({ x: 60, y: 40, k: 1 });
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const el of els) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    const pad = 60;
    const bw = Math.max(1, maxX - minX + pad * 2);
    const bh = Math.max(1, maxY - minY + pad * 2);
    const k = Math.min(size.width / bw, size.height / bh, 1.5);
    setView({
      k,
      x: (size.width - bw * k) / 2 - (minX - pad) * k,
      y: (size.height - bh * k) / 2 - (minY - pad) * k,
    });
  }, [size]);

  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = (mx - view.x) / view.k;
    const wy = (my - view.y) / view.k;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const k = Math.min(4, Math.max(0.1, view.k * factor));
    setView({ k, x: mx - wx * k, y: my - wy * k });
  };

  const onElementPointerDown = (el: CanvasElement, event: ReactPointerEvent<SVGGElement>) => {
    event.stopPropagation();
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
      setDrag({
        ...drag,
        offset: { dx: world.x - drag.startWorld.x, dy: world.y - drag.startWorld.y },
      });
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
      const first = drawPoints[0]!;
      const origin = { x: first.x, y: first.y };
      const points = drawPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }));
      onChange((doc) => {
        doc.elements.push({
          id: crypto.randomUUID(),
          type: "draw",
          position: origin,
          content: { points, strokeWidth: 3 },
        });
      });
    }
    setPan(null);
    setDrag(null);
    setMarquee(null);
    setDrawPoints(null);
  };

  const deleteSelected = useCallback(() => {
    const ids = new Set(selectedRef.current);
    if (ids.size === 0) return;
    onChange((doc) => {
      doc.elements = doc.elements.filter((el) => !ids.has(el.id));
      doc.connections = doc.connections.filter(
        (c) => !ids.has(c.fromElementId) && !ids.has(c.toElementId),
      );
    });
    onSelect([]);
  }, [onChange, onSelect]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "c") {
      clipboardRef.current = structuredClone(
        docRef.current.elements.filter((el) => selectedRef.current.includes(el.id)),
      );
      return;
    }
    if (mod && event.key.toLowerCase() === "v") {
      const pasted = clipboardRef.current;
      if (pasted.length === 0) return;
      event.preventDefault();
      const fresh = pasted.map((el) => ({
        ...structuredClone(el),
        id: crypto.randomUUID(),
        position: { x: el.position.x + 24, y: el.position.y + 24 },
        groupId: null,
      }));
      onChange((doc) => {
        doc.elements.push(...fresh);
      });
      onSelect(fresh.map((el) => el.id));
      return;
    }
    if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) onRedo();
      else onUndo();
      return;
    }
    if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      onRedo();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelected();
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, { dx: number; dy: number }> = {
      ArrowLeft: { dx: -step, dy: 0 },
      ArrowRight: { dx: step, dy: 0 },
      ArrowUp: { dx: 0, dy: -step },
      ArrowDown: { dx: 0, dy: step },
    };
    const move = moves[event.key];
    if (move && selectedRef.current.length > 0) {
      event.preventDefault();
      const ids = new Set(selectedRef.current);
      onChange((doc) => {
        for (const el of doc.elements) {
          if (ids.has(el.id) && !el.locked) {
            el.position = { x: el.position.x + move.dx, y: el.position.y + move.dy };
          }
        }
      });
    }
  };

  const byId = new Map(document.elements.map((el) => [el.id, el]));
  const connectPreview = (() => {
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
        <defs>
          <marker
            id="canvas-arrow"
            viewBox="0 0 10 10"
            refX={8}
            refY={5}
            markerWidth={7}
            markerHeight={7}
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
          </marker>
          <marker
            id="canvas-arrow-start"
            viewBox="0 0 10 10"
            refX={2}
            refY={5}
            markerWidth={7}
            markerHeight={7}
            orient="auto-start-reverse"
          >
            <path d="M 10 0 L 0 5 L 10 10 z" fill="context-stroke" />
          </marker>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {document.connections.map((conn) => {
            const from = byId.get(conn.fromElementId);
            const to = byId.get(conn.toElementId);
            if (!from || !to) return null;
            const labelMid = (() => {
              const fc = elementCenter(from);
              const tc = elementCenter(to);
              return { x: (fc.x + tc.x) / 2, y: (fc.y + tc.y) / 2 };
            })();
            return (
              <g key={conn.id} pointerEvents="none">
                <path
                  d={connectionPath(conn, from, to)}
                  fill="none"
                  stroke={conn.color ?? "var(--muted)"}
                  strokeWidth={1.8}
                  strokeDasharray={conn.style === "DASHED" ? "7 5" : undefined}
                  markerStart={conn.startArrow !== "NONE" ? "url(#canvas-arrow-start)" : undefined}
                  markerEnd={conn.endArrow !== "NONE" ? "url(#canvas-arrow)" : undefined}
                />
                {conn.label ? (
                  <text
                    x={labelMid.x}
                    y={labelMid.y - 4}
                    fontSize={12}
                    fill="var(--foreground)"
                    textAnchor="middle"
                    style={{ paintOrder: "stroke", stroke: "var(--background)", strokeWidth: 3 }}
                  >
                    {conn.label}
                  </text>
                ) : null}
              </g>
            );
          })}
          {connectPreview ? (
            <line
              x1={connectPreview.x1}
              y1={connectPreview.y1}
              x2={connectPreview.x2}
              y2={connectPreview.y2}
              stroke="#2563eb"
              strokeWidth={1.8}
              strokeDasharray="6 4"
              pointerEvents="none"
            />
          ) : null}
          {document.elements.map((el) => (
            <CanvasElementView
              key={el.id}
              element={el}
              selected={selectedIds.includes(el.id)}
              dragOffset={drag && drag.ids.includes(el.id) ? drag.offset : undefined}
              onPointerDown={onElementPointerDown}
            />
          ))}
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
              stroke="#2563eb"
              strokeWidth={1}
              pointerEvents="none"
            />
          ) : null}
        </g>
      </svg>
      <div className="absolute bottom-3 left-3 flex items-center gap-1 text-xs">
        <button
          type="button"
          aria-label="Zoom out"
          className="rounded border bg-transparent px-2 py-1"
          style={{ borderColor: "var(--border)", background: "var(--background)" }}
          onClick={() => setView((v) => ({ ...v, k: Math.max(0.1, v.k / 1.2) }))}
        >
          −
        </button>
        <span aria-label="Zoom level" style={{ color: "var(--muted)" }}>
          {Math.round(view.k * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          className="rounded border px-2 py-1"
          style={{ borderColor: "var(--border)", background: "var(--background)" }}
          onClick={() => setView((v) => ({ ...v, k: Math.min(4, v.k * 1.2) }))}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Fit to content"
          className="rounded border px-2 py-1"
          style={{ borderColor: "var(--border)", background: "var(--background)" }}
          onClick={fitToContent}
        >
          Fit
        </button>
      </div>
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
