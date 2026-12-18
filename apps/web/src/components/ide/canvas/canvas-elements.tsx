"use client";

import { useState, type JSX, type PointerEvent } from "react";
import type { CanvasElement } from "@onesource/shared";

/**
 * 3.6.3: SVG renderers for every canvas element type.
 *
 * One <g> per element, array order = z-order. Pointer handling is owned
 * by the freeform viewport (drag/pan/select); these views only render
 * and forward pointer-downs via `onElementPointerDown`.
 */
export const DEFAULT_ELEMENT_SIZES: Record<
  CanvasElement["type"],
  { width: number; height: number }
> = {
  sticky: { width: 180, height: 140 },
  text: { width: 220, height: 48 },
  shape: { width: 180, height: 110 },
  draw: { width: 200, height: 120 },
  image: { width: 240, height: 160 },
  frame: { width: 420, height: 300 },
  "product-card": { width: 240, height: 118 },
  node: { width: 190, height: 84 },
};

function elementSize(el: CanvasElement): { width: number; height: number } {
  return el.size ?? DEFAULT_ELEMENT_SIZES[el.type];
}

function wrapLines(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split("\n")) {
    if (rawLine.length <= maxChars) {
      lines.push(rawLine);
      continue;
    }
    let rest = rawLine;
    while (rest.length > maxChars) {
      const cut = rest.lastIndexOf(" ", maxChars);
      const at = cut > maxChars * 0.4 ? cut : maxChars;
      lines.push(rest.slice(0, at));
      rest = rest.slice(at).trimStart();
    }
    if (rest.length > 0) lines.push(rest);
  }
  return lines.length > 0 ? lines : [""];
}

function TextLines({
  text,
  x,
  y,
  fontSize,
  maxChars,
  fill,
  anchor = "start",
}: {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  maxChars: number;
  fill: string;
  anchor?: "start" | "middle" | "end";
}): JSX.Element {
  const lines = wrapLines(text, maxChars).slice(0, 12);
  return (
    <text x={x} y={y} fontSize={fontSize} fill={fill} textAnchor={anchor} pointerEvents="none">
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : fontSize * 1.3}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function shapePath(kind: string, w: number, h: number): string {
  switch (kind) {
    case "ELLIPSE":
      return "";
    case "DIAMOND":
      return `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`;
    case "TRIANGLE":
      return `${w / 2},0 ${w},${h} 0,${h}`;
    case "PARALLELOGRAM":
      return `${w * 0.18},0 ${w},0 ${w * 0.82},${h} 0,${h}`;
    case "HEXAGON":
      return `${w * 0.25},0 ${w * 0.75},0 ${w},${h / 2} ${w * 0.75},${h} ${w * 0.25},${h} 0,${h / 2}`;
    default: // RECTANGLE / ROUNDED_RECTANGLE handled by <rect>
      return "";
  }
}

function ImageElement({
  url,
  alt,
  width,
  height,
}: {
  url: string;
  alt?: string;
  width: number;
  height: number;
}): JSX.Element {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <g pointerEvents="none">
        <rect
          width={width}
          height={height}
          rx={6}
          fill="var(--muted)"
          opacity={0.15}
          stroke="var(--border)"
        />
        <TextLines
          text={alt ?? "Image unavailable"}
          x={8}
          y={20}
          fontSize={12}
          maxChars={28}
          fill="var(--muted)"
        />
      </g>
    );
  }
  return (
    <image
      href={url}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid slice"
      onError={() => setFailed(true)}
      pointerEvents="none"
    />
  );
}

export function CanvasElementView({
  element,
  selected,
  dragOffset,
  onPointerDown,
}: {
  element: CanvasElement;
  selected: boolean;
  dragOffset?: { dx: number; dy: number };
  onPointerDown: (el: CanvasElement, event: PointerEvent<SVGGElement>) => void;
}): JSX.Element {
  const { width, height } = elementSize(element);
  const x = element.position.x + (dragOffset?.dx ?? 0);
  const y = element.position.y + (dragOffset?.dy ?? 0);
  const rotation = element.rotation ?? 0;
  const label = `${element.type} ${element.id}`;

  let body: JSX.Element = <g />;
  switch (element.type) {
    case "sticky": {
      const fill = element.content.color ?? "#ffd966";
      const dark = fill === "#ffd966" || fill === "#ffe599" || fill === "#fff3bf";
      body = (
        <g pointerEvents="none">
          <rect width={width} height={height} rx={4} fill={fill} stroke="rgba(0,0,0,0.18)" />
          <TextLines
            text={element.content.text}
            x={10}
            y={22}
            fontSize={14}
            maxChars={Math.max(8, Math.floor(width / 9))}
            fill={dark ? "#3a2f00" : "#ffffff"}
          />
        </g>
      );
      break;
    }
    case "text": {
      body = (
        <TextLines
          text={element.content.text}
          x={0}
          y={element.content.fontSize ?? 16}
          fontSize={element.content.fontSize ?? 16}
          maxChars={Math.max(8, Math.floor(width / 9))}
          fill={element.content.color ?? "var(--foreground)"}
          anchor={
            element.content.align === "CENTER"
              ? "middle"
              : element.content.align === "RIGHT"
                ? "end"
                : "start"
          }
        />
      );
      break;
    }
    case "shape": {
      const { shape, fill, stroke, strokeWidth, label: shapeLabel } = element.content;
      const common = {
        fill: fill ?? "var(--background)",
        stroke: stroke ?? "var(--foreground)",
        strokeWidth: strokeWidth ?? 1.5,
      } as const;
      body = (
        <g pointerEvents="none">
          {shape === "ELLIPSE" ? (
            <ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} {...common} />
          ) : shape === "RECTANGLE" || shape === "ROUNDED_RECTANGLE" ? (
            <rect
              width={width}
              height={height}
              rx={shape === "ROUNDED_RECTANGLE" ? 14 : 0}
              {...common}
            />
          ) : (
            <polygon points={shapePath(shape, width, height)} {...common} />
          )}
          {shapeLabel ? (
            <TextLines
              text={shapeLabel}
              x={width / 2}
              y={height / 2 - 6}
              fontSize={14}
              maxChars={Math.max(6, Math.floor(width / 10))}
              fill="var(--foreground)"
              anchor="middle"
            />
          ) : null}
        </g>
      );
      break;
    }
    case "draw": {
      const pts = element.content.points.map((p) => `${p.x},${p.y}`).join(" ");
      body = (
        <polyline
          points={pts}
          fill="none"
          stroke={element.content.color ?? "var(--foreground)"}
          strokeWidth={element.content.strokeWidth ?? 3}
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="none"
        />
      );
      break;
    }
    case "image": {
      body = (
        <ImageElement
          url={element.content.url}
          alt={element.content.alt}
          width={width}
          height={height}
        />
      );
      break;
    }
    case "frame": {
      body = (
        <g pointerEvents="none">
          <rect
            width={width}
            height={height}
            rx={8}
            fill="transparent"
            stroke={element.content.color ?? "var(--muted)"}
            strokeWidth={1.5}
            strokeDasharray="8 5"
          />
          <text x={10} y={20} fontSize={13} fontWeight={600} fill="var(--foreground)">
            {element.content.title}
          </text>
        </g>
      );
      break;
    }
    case "product-card": {
      const snap = element.content.snapshot;
      body = (
        <g pointerEvents="none">
          <rect
            width={width}
            height={height}
            rx={8}
            fill="var(--background)"
            stroke="var(--border)"
            strokeWidth={1.5}
          />
          <rect width={width} height={26} rx={8} fill="var(--muted)" opacity={0.18} />
          <text x={10} y={17} fontSize={11} fontWeight={700} fill="var(--foreground)">
            {element.content.entityType.replace(/_/g, " ")}
          </text>
          <TextLines
            text={snap.title}
            x={10}
            y={48}
            fontSize={14}
            maxChars={Math.max(8, Math.floor(width / 9.5))}
            fill="var(--foreground)"
          />
          <text x={10} y={height - 26} fontSize={11} fill="var(--muted)">
            {[snap.status, snap.priority].filter(Boolean).join(" · ")}
          </text>
          {snap.linkedCount !== undefined ? (
            <text x={width - 10} y={height - 26} fontSize={11} fill="var(--muted)" textAnchor="end">
              {snap.linkedCount} linked
            </text>
          ) : null}
        </g>
      );
      break;
    }
    case "node": {
      body = (
        <g pointerEvents="none">
          <rect
            width={width}
            height={height}
            rx={10}
            fill="var(--background)"
            stroke="var(--border)"
            strokeWidth={2}
          />
          <TextLines
            text={element.content.label}
            x={width / 2}
            y={height / 2 - 6}
            fontSize={14}
            maxChars={Math.max(6, Math.floor(width / 10))}
            fill="var(--foreground)"
            anchor="middle"
          />
          <text x={width / 2} y={height - 10} fontSize={10} fill="var(--muted)" textAnchor="middle">
            {element.content.nodeKind.replace(/_/g, " ")}
          </text>
        </g>
      );
      break;
    }
  }

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotation} ${width / 2} ${height / 2})`}
      role="button"
      aria-label={`Element ${label}`}
      data-element-id={element.id}
      tabIndex={0}
      style={{ cursor: "grab", outline: "none" }}
      onPointerDown={(event) => onPointerDown(element, event)}
    >
      {/* Hit rect: children are pointer-events:none; without it the group gets no events. */}
      <rect
        x={0}
        y={0}
        width={Math.max(width, 8)}
        height={Math.max(height, 8)}
        fill="transparent"
      />
      {selected ? (
        <rect
          x={-4}
          y={-4}
          width={width + 8}
          height={height + 8}
          rx={6}
          fill="none"
          stroke="#2563eb"
          strokeWidth={2}
          strokeDasharray="6 4"
          pointerEvents="none"
        />
      ) : null}
      {body}
    </g>
  );
}

export function elementBounds(el: CanvasElement): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const { width, height } = elementSize(el);
  if (el.type === "draw") {
    const xs = el.content.points.map((p) => p.x);
    const ys = el.content.points.map((p) => p.y);
    return {
      x: el.position.x + Math.min(...xs),
      y: el.position.y + Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  }
  return { x: el.position.x, y: el.position.y, width, height };
}

export function elementCenter(el: CanvasElement): { x: number; y: number } {
  const b = elementBounds(el);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
