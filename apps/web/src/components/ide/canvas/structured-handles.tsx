"use client";

import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import { elementCenter, type CanvasDocument, type CanvasElement } from "@onesource/shared";
import { elementBounds } from "./canvas-elements";
import { connectionPath } from "./canvas-connections";

/**
 * 3.6.4 (extracted): invisible wide-stroke hit paths for edges
 * (double-click to edit the label, click to select for Delete) and
 * the port handles drawn on nodes. Declared ports render at their
 * side positions; nodes without ports get synthetic in/out handles
 * whose connections carry no port ids (border-trimmed endpoints).
 */
type PortLike = { id: string; side?: "TOP" | "BOTTOM" | "LEFT" | "RIGHT" };

const DEFAULT_PORTS: PortLike[] = [
  { id: "in", side: "LEFT" },
  { id: "out", side: "RIGHT" },
];

function handlePoint(el: CanvasElement, port: PortLike, frac: number): { x: number; y: number } {
  const b = elementBounds(el);
  const side = port.side ?? "RIGHT";
  if (side === "TOP") return { x: b.x + b.width * frac, y: b.y };
  if (side === "BOTTOM") return { x: b.x + b.width * frac, y: b.y + b.height };
  if (side === "LEFT") return { x: b.x, y: b.y + b.height * frac };
  return { x: b.x + b.width, y: b.y + b.height * frac };
}

export function EdgeHitPaths({
  document,
  byId,
  onSelectEdge,
  onEditEdge,
}: {
  document: CanvasDocument;
  byId: Map<string, CanvasElement>;
  onSelectEdge: (connId: string) => void;
  onEditEdge: (connId: string, label: string) => void;
}): JSX.Element {
  return (
    <>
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
              onSelectEdge(conn.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onEditEdge(conn.id, conn.label ?? "");
            }}
          />
        );
      })}
    </>
  );
}

export function NodePortHandles({
  document,
  pendingFromId,
  pendingFromPortId,
  onPortPointerDown,
}: {
  document: CanvasDocument;
  pendingFromId: string | null;
  pendingFromPortId: string | undefined;
  onPortPointerDown: (
    el: CanvasElement,
    portId: string | undefined,
    event: ReactPointerEvent<SVGCircleElement>,
  ) => void;
}): JSX.Element {
  return (
    <>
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
            const frac = (siblings.findIndex((p) => p.id === port.id) + 1) / (siblings.length + 1);
            const pt = handlePoint(el, port, frac);
            const isPending =
              pendingFromId === el.id && pendingFromPortId === (synthetic ? undefined : port.id);
            return (
              <circle
                key={`${el.id}-${port.id}`}
                cx={pt.x}
                cy={pt.y}
                r={isPending ? 8 : 6}
                fill={isPending ? "var(--primary)" : "var(--surface-container-lowest)"}
                stroke="var(--primary)"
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
    </>
  );
}

/**
 * Inline edge-label editor (extracted from structured-diagram):
 * absolutely-positioned input at the connection midpoint, converted
 * from world to screen space with the current view transform.
 */
export function EdgeLabelEditor({
  document,
  byId,
  editing,
  view,
  onChange,
  onCommit,
  onCancel,
}: {
  document: CanvasDocument;
  byId: Map<string, CanvasElement>;
  editing: { connId: string; value: string } | null;
  view: { x: number; y: number; k: number };
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}): JSX.Element | null {
  if (!editing) return null;
  const conn = document.connections.find((c) => c.id === editing.connId);
  if (!conn) return null;
  const from = byId.get(conn.fromElementId);
  const to = byId.get(conn.toElementId);
  if (!from || !to) return null;
  const fc = elementCenter(from);
  const tc = elementCenter(to);
  const mid = { x: (fc.x + tc.x) / 2, y: (fc.y + tc.y) / 2 };
  return (
    <input
      aria-label="Edge label"
      autoFocus
      value={editing.value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === "Enter") onCommit();
        if (e.key === "Escape") onCancel();
      }}
      className="absolute z-10 w-40 rounded border px-1 py-0.5 text-xs"
      style={{
        left: view.x + mid.x * view.k - 80,
        top: view.y + mid.y * view.k - 10,
        borderColor: "var(--border)",
        background: "var(--background)",
        color: "var(--foreground)",
      }}
    />
  );
}
