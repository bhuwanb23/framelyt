"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  validateCanvasDocument,
  type CanvasConnection,
  type CanvasDocument,
  type CanvasElement,
} from "@onesource/shared";
import { CanvasElementView, elementBounds, elementCenter } from "./canvas-elements";
import {
  ConnectionLayer,
  connectionPath,
  portPoint,
  type ConnectPreview,
} from "./canvas-connections";
import { useCanvasShortcuts } from "./use-canvas-shortcuts";

/**
 * 3.6.4: structured diagram editor over the SAME CanvasDocument the
 * freeform renderer edits. Nodes render through CanvasElementView;
 * declared ports get handles — drag port→port (or click-click) to
 * connect; connections are validated against the shared rule set
 * (validateCanvasDocument) before they commit, exactly like a save.
 * Edge labels edit inline on double-click; layout is an explicit
 * studio action (diagram-layout), never automatic. Viewport is a
 * local pan/zoom transform mirroring the freeform canvas.
 */
type PortLike = { id: string; side?: "TOP" | "BOTTOM" | "LEFT" | "RIGHT" };

interface PendingPort {
  fromId: string;
  fromPortId?: string;
}

const DEFAULT_PORTS: PortLike[] = [
  { id: "in", side: "LEFT" },
  { id: "out", side: "RIGHT" },
];

export function StructuredDiagram({
  document,
  selectedIds,
  onSelect,
  onChange,
  onUndo,
  onRedo,
}: {
  document: CanvasDocument;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
  onUndo: () => void;
  onRedo: () => void;
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState({ x: 40, y: 30, k: 1 });
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [pan, setPan] = useState<{ startX: number; startY: number; vx: number; vy: number } | null>(
    null,
  );
  const [drag, setDrag] = useState<{
    ids: string[];
    startWorld: { x: number; y: number };
    offset: { dx: number; dy: number };
  } | null>(null);
  const [pending, setPendingState] = useState<PendingPort | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ connId: string; value: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const pendingRef = useRef<PendingPort | null>(null);
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const docRef = useRef(document);
  docRef.current = document;
  const clipboardRef = useRef<CanvasElement[]>([]);

  const setPending = (p: PendingPort | null) => {
    pendingRef.current = p;
    setPendingState(p);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shortcuts = useCanvasShortcuts({
    selectedRef,
    docRef,
    clipboardRef,
    onChange,
    onSelect,
    onUndo,
    onRedo,
  });

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (selectedConnId && (event.key === "Delete" || event.key === "Backspace")) {
      const target = event.target as HTMLElement;
      if (target.tagName !== "TEXTAREA" && target.tagName !== "INPUT") {
        const connId = selectedConnId;
        onChange((doc) => {
          doc.connections = doc.connections.filter((c) => c.id !== connId);
        });
        setSelectedConnId(null);
        return;
      }
    }
    shortcuts(event);
  };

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

  const completeConnect = (toId: string, toPortId?: string) => {
    const from = pendingRef.current;
    setPending(null);
    if (!from) return;
    if (toId === from.fromId) {
      setMessage("A node cannot connect to itself.");
      return;
    }
    const duplicate = docRef.current.connections.some(
      (c) =>
        c.fromElementId === from.fromId &&
        c.toElementId === toId &&
        (c.fromPortId ?? "") === (from.fromPortId ?? "") &&
        (c.toPortId ?? "") === (toPortId ?? ""),
    );
    if (duplicate) {
      setMessage("That connection already exists.");
      return;
    }
    const conn: CanvasConnection = {
      id: crypto.randomUUID(),
      fromElementId: from.fromId,
      toElementId: toId,
      fromPortId: from.fromPortId,
      toPortId,
      kind: "ELBOW",
      style: "SOLID",
      startArrow: "NONE",
      endArrow: "ARROW",
    };
    const probe = structuredClone(docRef.current) as CanvasDocument;
    probe.connections.push(conn);
    const errors = validateCanvasDocument(probe);
    if (errors.length > 0) {
      setMessage(errors[0]!);
      return;
    }
    setMessage(null);
    onChange((doc) => {
      doc.connections.push(conn);
    });
  };

  const onNodePointerDown = (el: CanvasElement, event: ReactPointerEvent<SVGGElement>) => {
    event.stopPropagation();
    if (pendingRef.current && el.id !== pendingRef.current.fromId) {
      completeConnect(el.id);
      return;
    }
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    let ids = selectedRef.current;
    if (additive) {
      ids = ids.includes(el.id) ? ids.filter((id) => id !== el.id) : [...ids, el.id];
    } else if (!ids.includes(el.id)) {
      ids = [el.id];
    }
    onSelect(ids);
    setSelectedConnId(null);
    setDrag({ ids, startWorld: toWorld(event.clientX, event.clientY), offset: { dx: 0, dy: 0 } });
  };

  const onPortPointerDown = (
    el: CanvasElement,
    portId: string | undefined,
    event: ReactPointerEvent<SVGCircleElement>,
  ) => {
    event.stopPropagation();
    downPosRef.current = { x: event.clientX, y: event.clientY };
    const current = pendingRef.current;
    if (current && current.fromId !== el.id) {
      completeConnect(el.id, portId);
      return;
    }
    setPending({ fromId: el.id, fromPortId: portId });
    setMessage(null);
  };

  const onBackgroundPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pendingRef.current) setPending(null);
    setSelectedConnId(null);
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
    }
  };

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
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
    setDrag(null);
    setPan(null);
    const from = pendingRef.current;
    const down = downPosRef.current;
    if (from && down) {
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      if (moved > 6) {
        const hit = globalThis.document.elementFromPoint(event.clientX, event.clientY);
        const targetEl = hit?.closest("[data-element-id]");
        const toId = targetEl?.getAttribute("data-element-id");
        const toPort = hit?.closest("[data-port-id]")?.getAttribute("data-port-id") || undefined;
        downPosRef.current = null;
        if (toId && toId !== from.fromId) {
          completeConnect(toId, toPort);
        } else if (!toId) {
          setPending(null);
        }
      }
    }
  };

  const onWheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const wx = (mx - view.x) / view.k;
    const wy = (my - view.y) / view.k;
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    const k = Math.min(4, Math.max(0.1, view.k * factor));
    setView({ k, x: mx - wx * k, y: my - wy * k });
  };

  const fitToContent = () => {
    const els = docRef.current.elements;
    if (els.length === 0) {
      setView({ x: 40, y: 30, k: 1 });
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
  };

  const byId = new Map(document.elements.map((el) => [el.id, el]));
  const preview: ConnectPreview | null = (() => {
    if (!pending || !cursorWorld) return null;
    const fromEl = byId.get(pending.fromId);
    if (!fromEl) return null;
    const start = portPoint(fromEl, pending.fromPortId) ?? elementCenter(fromEl);
    return { x1: start.x, y1: start.y, x2: cursorWorld.x, y2: cursorWorld.y };
  })();

  const commitEditing = () => {
    if (!editing) return;
    const { connId, value } = editing;
    onChange((doc) => {
      const target = doc.connections.find((c) => c.id === connId);
      if (target) target.label = value.trim() || undefined;
    });
    setEditing(null);
  };

  const handlePoint = (el: CanvasElement, port: PortLike, frac: number) => {
    const b = elementBounds(el);
    const side = port.side ?? "RIGHT";
    if (side === "TOP") return { x: b.x + b.width * frac, y: b.y };
    if (side === "BOTTOM") return { x: b.x + b.width * frac, y: b.y + b.height };
    if (side === "LEFT") return { x: b.x, y: b.y + b.height * frac };
    return { x: b.x + b.width, y: b.y + b.height * frac };
  };

  const editingConn = editing
    ? document.connections.find((c) => c.id === editing.connId)
    : undefined;
  const editingMid = editingConn
    ? (() => {
        const f = byId.get(editingConn.fromElementId);
        const t = byId.get(editingConn.toElementId);
        if (!f || !t) return null;
        const fc = elementCenter(f);
        const tc = elementCenter(t);
        return { x: (fc.x + tc.x) / 2, y: (fc.y + tc.y) / 2 };
      })()
    : null;

  return (
    <div
      ref={containerRef}
      className="relative min-h-0 flex-1 overflow-hidden outline-none"
      tabIndex={0}
      role="application"
      aria-label="Structured diagram"
      onKeyDown={onKeyDown}
    >
      <svg
        width="100%"
        height="100%"
        className="block touch-none"
        style={{ background: "var(--background)", cursor: pan ? "grabbing" : "default" }}
        onPointerDown={onBackgroundPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setCursorWorld(null)}
        onWheel={onWheel}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <ConnectionLayer document={document} byId={byId} preview={preview} />
          {document.connections.map((conn) => {
            const from = byId.get(conn.fromElementId);
            const to = byId.get(conn.toElementId);
            if (!from || !to) return null;
            return (
              <path
                key={`hit-${conn.id}`}
                d={connectionPath(conn, from, to)}
                fill="none"
                stroke="transparent"
                strokeWidth={12}
                data-connection-id={conn.id}
                aria-label={`Edge ${conn.id}`}
                role="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedConnId(conn.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditing({ connId: conn.id, value: conn.label ?? "" });
                }}
              />
            );
          })}
          {document.elements.map((el) => (
            <CanvasElementView
              key={el.id}
              element={el}
              selected={selectedIds.includes(el.id)}
              dragOffset={drag && drag.ids.includes(el.id) ? drag.offset : undefined}
              onPointerDown={onNodePointerDown}
            />
          ))}
          {document.elements
            .filter((el) => el.type === "node")
            .flatMap((el) => {
              const declared = (el.type === "node" ? el.content.ports : undefined) as
                PortLike[] | undefined;
              const ports: PortLike[] = declared && declared.length > 0 ? declared : DEFAULT_PORTS;
              const synthetic = !declared || declared.length === 0;
              return ports.map((port) => {
                const side = port.side ?? "RIGHT";
                const siblings = ports.filter((p) => (p.side ?? "RIGHT") === side);
                const frac =
                  (siblings.findIndex((p) => p.id === port.id) + 1) / (siblings.length + 1);
                const pt = handlePoint(el, port, frac);
                const isPending =
                  pending?.fromId === el.id &&
                  pending.fromPortId === (synthetic ? undefined : port.id);
                return (
                  <circle
                    key={`${el.id}-${port.id}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={isPending ? 8 : 6}
                    fill={isPending ? "#2563eb" : "#ffffff"}
                    stroke="#2563eb"
                    strokeWidth={2}
                    data-port-id={synthetic ? "" : port.id}
                    data-element-id={el.id}
                    aria-label={`Port ${port.id} on ${el.id}`}
                    role="button"
                    style={{ cursor: "crosshair" }}
                    onPointerDown={(e) => onPortPointerDown(el, synthetic ? undefined : port.id, e)}
                  />
                );
              });
            })}
        </g>
      </svg>
      {message ? (
        <div
          aria-label="Diagram message"
          className="absolute left-3 top-3 rounded border px-2 py-1 text-xs"
          style={{
            borderColor: "var(--border)",
            background: "var(--background)",
            color: "var(--foreground)",
          }}
        >
          {message}
        </div>
      ) : null}
      {editing && editingMid ? (
        <input
          aria-label="Edge label"
          autoFocus
          value={editing.value}
          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
          onBlur={commitEditing}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitEditing();
            if (e.key === "Escape") setEditing(null);
          }}
          className="absolute z-10 w-40 rounded border px-1 py-0.5 text-xs"
          style={{
            left: view.x + editingMid.x * view.k - 80,
            top: view.y + editingMid.y * view.k - 10,
            borderColor: "var(--border)",
            background: "var(--background)",
            color: "var(--foreground)",
          }}
        />
      ) : null}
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
    </div>
  );
}
