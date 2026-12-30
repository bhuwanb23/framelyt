"use client";

import type { JSX } from "react";
import type { CanvasConnection, CanvasDocument, CanvasElement } from "@onesource/shared";
import { elementBounds, elementCenter } from "./canvas-elements";

/**
 * 3.6.3 (extracted): connection geometry + rendering shared by the
 * freeform renderer (and, from 3.6.4, the structured renderer).
 * Endpoints are trimmed to each element's border so lines never draw
 * through boxes; ELBOW routing suits structured diagrams.
 */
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

/**
 * World-space point of a node port: distributed evenly along its side
 * (TOP/BOTTOM horizontal spread, LEFT/RIGHT vertical spread; default
 * side RIGHT). Returns null for non-node elements or unknown ports so
 * callers fall back to border-trimmed endpoints.
 */
export function portPoint(
  el: CanvasElement,
  portId: string | null | undefined,
): { x: number; y: number } | null {
  if (!portId || el.type !== "node") return null;
  const ports = el.content.ports ?? [];
  const port = ports.find((p) => p.id === portId);
  if (!port) return null;
  const side = port.side ?? "RIGHT";
  const siblings = ports.filter((p) => (p.side ?? "RIGHT") === side);
  const index = siblings.findIndex((p) => p.id === portId);
  const frac = (index + 1) / (siblings.length + 1);
  const b = elementBounds(el);
  if (side === "TOP") return { x: b.x + b.width * frac, y: b.y };
  if (side === "BOTTOM") return { x: b.x + b.width * frac, y: b.y + b.height };
  if (side === "LEFT") return { x: b.x, y: b.y + b.height * frac };
  return { x: b.x + b.width, y: b.y + b.height * frac };
}

export function connectionPath(
  conn: CanvasConnection,
  from: CanvasElement,
  to: CanvasElement,
): string {
  const fc = elementCenter(from);
  const tc = elementCenter(to);
  const fb = elementBounds(from);
  const tb = elementBounds(to);
  const s = portPoint(from, conn.fromPortId) ?? borderPoint(fc, tc, fb);
  const e = portPoint(to, conn.toPortId) ?? borderPoint(tc, fc, tb);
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

export interface ConnectPreview {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function ConnectionLayer({
  document,
  byId,
  preview,
  selectedId,
}: {
  document: CanvasDocument;
  byId: Map<string, CanvasElement>;
  preview: ConnectPreview | null;
  selectedId?: string | null;
}): JSX.Element {
  return (
    <>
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
      {document.connections.map((conn) => {
        const from = byId.get(conn.fromElementId);
        const to = byId.get(conn.toElementId);
        if (!from || !to) return null;
        const fc = elementCenter(from);
        const tc = elementCenter(to);
        const labelMid = { x: (fc.x + tc.x) / 2, y: (fc.y + tc.y) / 2 };
        return (
          <g key={conn.id} role="img" aria-label={`Connection ${conn.id}`} pointerEvents="none">
            <path
              d={connectionPath(conn, from, to)}
              fill="none"
              stroke={selectedId === conn.id ? "var(--primary)" : (conn.color ?? "var(--muted)")}
              strokeWidth={selectedId === conn.id ? 2.6 : 1.8}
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
      {preview ? (
        <line
          x1={preview.x1}
          y1={preview.y1}
          x2={preview.x2}
          y2={preview.y2}
          stroke="var(--primary)"
          strokeWidth={1.8}
          strokeDasharray="6 4"
          pointerEvents="none"
        />
      ) : null}
    </>
  );
}
