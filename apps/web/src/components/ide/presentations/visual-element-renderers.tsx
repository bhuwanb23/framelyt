"use client";

import type { JSX } from "react";
import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  type ChartSlideElement,
  type DiagramEdge,
  type DiagramNode,
  type DiagramSlideElement,
  type MetricSlideElement,
  type PresentationThemeTokens,
  type ProductReferenceSlideElement,
  type RoadmapSlideElement,
  type TableSlideElement,
  type VisualResolution,
} from "@onesource/shared";

/**
 * Stage 3.13.11: live visual element renderers.
 *
 * CHART / TABLE / DIAGRAM render their inline payload directly.
 * ROADMAP / METRIC / PRODUCT_REFERENCE render the server-resolved
 * binding (see presentations-visuals.service); a `missing`
 * resolution — or no resolution yet — shows a placeholder, never a
 * crash. All coordinates use the logical 1280x720 canvas.
 */

const fill = (tokens: PresentationThemeTokens): React.CSSProperties => ({
  width: "100%",
  height: "100%",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
  fontFamily: tokens.bodyFont,
  color: tokens.text,
});

// ---------------------------------------------------------------- CHART

export function ChartVisual({
  element,
  tokens,
}: {
  element: ChartSlideElement;
  tokens: PresentationThemeTokens;
}): JSX.Element {
  const { labels, values } = element.data;
  const max = Math.max(1, ...values.map((v) => Math.abs(v)));
  const W = 100;
  const H = 62;
  const base = 52;
  const top = 8;

  let body: JSX.Element;
  if (element.chartType === "LINE") {
    const points = values
      .map((v, i) => {
        const x = values.length <= 1 ? W / 2 : 4 + (i * (W - 8)) / (values.length - 1);
        const y = base - (Math.abs(v) / max) * (base - top);
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(" ");
    body = (
      <>
        <polyline points={points} fill="none" stroke={tokens.accent} strokeWidth="1.6" />
        {values.map((v, i) => {
          const x = values.length <= 1 ? W / 2 : 4 + (i * (W - 8)) / (values.length - 1);
          const y = base - (Math.abs(v) / max) * (base - top);
          return <circle key={i} cx={x} cy={y} r="1.4" fill={tokens.accent} />;
        })}
      </>
    );
  } else if (element.chartType === "PIE") {
    const total = values.reduce((sum, v) => sum + Math.abs(v), 0) || 1;
    const cx = 50;
    const cy = 30;
    const r = 20;
    let angle = -90;
    body = (
      <>
        {values.map((v, i) => {
          const frac = Math.abs(v) / total;
          const a0 = (angle * Math.PI) / 180;
          const a1 = ((angle + frac * 360) * Math.PI) / 180;
          angle += frac * 360;
          const x0 = cx + r * Math.cos(a0);
          const y0 = cy + r * Math.sin(a0);
          const x1 = cx + r * Math.cos(a1);
          const y1 = cy + r * Math.sin(a1);
          const large = frac > 0.5 ? 1 : 0;
          const shades = [tokens.accent, tokens.muted, tokens.border, tokens.text];
          return (
            <path
              key={i}
              d={`M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`}
              fill={shades[i % shades.length]}
              stroke={tokens.background}
              strokeWidth="0.4"
            />
          );
        })}
      </>
    );
  } else {
    const slot = W / Math.max(1, values.length);
    body = (
      <>
        {values.map((v, i) => {
          const h = (Math.abs(v) / max) * (base - top);
          return (
            <rect
              key={i}
              x={4 + i * slot + slot * 0.15}
              y={base - h}
              width={Math.max(1, slot * 0.7)}
              height={h}
              fill={tokens.accent}
            />
          );
        })}
      </>
    );
  }

  return (
    <div data-testid="visual-chart" style={fill(tokens)}>
      {element.title ? (
        <div
          style={{
            fontSize: "13px",
            fontWeight: 600,
            fontFamily: tokens.headingFont,
            padding: "2px 4px",
          }}
        >
          {element.title}
        </div>
      ) : null}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ flex: 1, width: "100%" }}>
        <line x1="2" y1={base} x2={W - 2} y2={base} stroke={tokens.border} strokeWidth="0.6" />
        {body}
      </svg>
      <div
        style={{
          display: "flex",
          gap: "8px",
          fontSize: "9px",
          color: tokens.muted,
          padding: "0 4px",
        }}
      >
        {labels.map((label, i) => (
          <span key={i} style={{ flex: 1, textAlign: "center", overflow: "hidden" }}>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- TABLE

export function TableVisual({
  element,
  tokens,
}: {
  element: TableSlideElement;
  tokens: PresentationThemeTokens;
}): JSX.Element {
  const cell: React.CSSProperties = {
    border: `1px solid ${tokens.border}`,
    padding: "3px 6px",
    fontSize: "11px",
    textAlign: "left",
  };
  return (
    <div data-testid="visual-table" style={fill(tokens)}>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        {element.headers && element.headers.length > 0 ? (
          <thead>
            <tr>
              {element.headers.map((h, i) => (
                <th
                  key={i}
                  style={{ ...cell, background: tokens.surface, fontFamily: tokens.headingFont }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {element.rows.map((row, r) => (
            <tr key={r}>
              {row.map((c, i) => (
                <td key={i} style={cell}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- DIAGRAM

const NODE_W = 220;
const NODE_H = 56;

export interface DiagramLayoutNode {
  id: string;
  label: string;
  x: number;
  y: number;
}

/**
 * Deterministic layered layout: longest-path depth levels, input
 * order preserved within a level, horizontally centered rows.
 * Synchronous and dependency-free (the IDE graph's ELK layout is
 * async/ReactFlow-bound and cannot serve slide rendering).
 */
export function layoutDiagramNodes(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
): DiagramLayoutNode[] {
  const ids = new Set(nodes.map((n) => n.id));
  const depth = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  // Bounded relaxation: cycles stop after N passes.
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false;
    for (const edge of edges) {
      if (!ids.has(edge.from) || !ids.has(edge.to)) continue;
      const candidate = (depth.get(edge.from) ?? 0) + 1;
      if (candidate > (depth.get(edge.to) ?? 0)) {
        depth.set(edge.to, candidate);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const maxDepth = Math.max(0, ...depth.values());
  const levels = new Map<number, DiagramNode[]>();
  for (const node of nodes) {
    const d = depth.get(node.id) ?? 0;
    const bucket = levels.get(d) ?? [];
    bucket.push(node);
    levels.set(d, bucket);
  }
  const levelHeight = Math.min(150, (SLIDE_HEIGHT - 80) / Math.max(1, maxDepth + 1));
  const placed: DiagramLayoutNode[] = [];
  for (const [d, bucket] of [...levels.entries()].sort((a, b) => a[0] - b[0])) {
    const totalWidth = bucket.length * NODE_W + (bucket.length - 1) * 40;
    const startX = Math.max(10, (SLIDE_WIDTH - totalWidth) / 2);
    bucket.forEach((node, i) => {
      placed.push({
        id: node.id,
        label: node.label,
        x: startX + i * (NODE_W + 40),
        y: 30 + d * levelHeight,
      });
    });
  }
  return placed;
}

export function DiagramVisual({
  element,
  tokens,
}: {
  element: DiagramSlideElement;
  tokens: PresentationThemeTokens;
}): JSX.Element {
  const placed = layoutDiagramNodes(element.nodes, element.edges);
  const byId = new Map(placed.map((n) => [n.id, n]));
  return (
    <div data-testid="visual-diagram" style={fill(tokens)}>
      {element.title ? (
        <div
          style={{
            fontSize: "13px",
            fontWeight: 600,
            fontFamily: tokens.headingFont,
            padding: "2px 4px",
          }}
        >
          {element.title}
        </div>
      ) : null}
      <svg
        viewBox={`0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ flex: 1, width: "100%" }}
      >
        <defs>
          <marker
            id={`diag-arrow-${element.id}`}
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <polygon points="0 0, 8 4, 0 8" fill={tokens.muted} />
          </marker>
        </defs>
        {element.edges.map((edge, i) => {
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) return null;
          const x1 = from.x + NODE_W / 2;
          const y1 = from.y + NODE_H;
          const x2 = to.x + NODE_W / 2;
          const y2 = to.y;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={tokens.muted}
              strokeWidth="2"
              markerEnd={`url(#diag-arrow-${element.id})`}
            />
          );
        })}
        {placed.map((node) => (
          <g key={node.id}>
            <rect
              x={node.x}
              y={node.y}
              width={NODE_W}
              height={NODE_H}
              rx={tokens.radius}
              fill={tokens.surface}
              stroke={tokens.accent}
              strokeWidth="2"
            />
            <text
              x={node.x + NODE_W / 2}
              y={node.y + NODE_H / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="20"
              fill={tokens.text}
              fontFamily={tokens.bodyFont}
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

// ------------------------------------------------- bound (live) visuals

function MissingVisual({
  tokens,
  text,
  testId,
}: {
  tokens: PresentationThemeTokens;
  text: string;
  testId: string;
}): JSX.Element {
  return (
    <div
      data-testid={testId}
      style={{
        ...fill(tokens),
        border: `1px dashed ${tokens.border}`,
        background: tokens.surface,
        alignItems: "center",
        justifyContent: "center",
        color: tokens.muted,
        fontSize: "12px",
        textAlign: "center",
        padding: "6px",
      }}
    >
      {text}
    </div>
  );
}

export function RoadmapVisual({
  element,
  resolution,
  tokens,
}: {
  element: RoadmapSlideElement;
  resolution?: VisualResolution;
  tokens: PresentationThemeTokens;
}): JSX.Element {
  if (!resolution) {
    return <MissingVisual tokens={tokens} testId="visual-roadmap-pending" text="Roadmap…" />;
  }
  if (resolution.status === "missing") {
    return (
      <MissingVisual tokens={tokens} testId="visual-missing" text="Missing roadmap — link broken" />
    );
  }
  const items = resolution.items ?? [];
  return (
    <div data-testid="visual-roadmap" style={fill(tokens)}>
      <div
        style={{
          fontSize: "13px",
          fontWeight: 600,
          fontFamily: tokens.headingFont,
          padding: "2px 4px",
        }}
      >
        {element.title ?? resolution.title ?? "Roadmap"}
      </div>
      <div style={{ display: "flex", gap: "6px", flex: 1, padding: "6px 4px" }}>
        {items.length === 0 ? (
          <span style={{ color: tokens.muted, fontSize: "11px" }}>No items yet</span>
        ) : (
          items.map((item, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                border: `1px solid ${tokens.border}`,
                borderTop: `3px solid ${tokens.accent}`,
                background: tokens.surface,
                borderRadius: `${tokens.radius}px`,
                padding: "6px",
                fontSize: "11px",
                overflow: "hidden",
              }}
            >
              <div style={{ fontWeight: 600 }}>{item.label}</div>
              {item.status ? (
                <div style={{ color: tokens.muted, marginTop: "2px" }}>{item.status}</div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function MetricVisual({
  element,
  resolution,
  tokens,
}: {
  element: MetricSlideElement;
  resolution?: VisualResolution;
  tokens: PresentationThemeTokens;
}): JSX.Element {
  if (!resolution) {
    return <MissingVisual tokens={tokens} testId="visual-metric-pending" text="Metric…" />;
  }
  if (resolution.status === "missing") {
    return (
      <MissingVisual tokens={tokens} testId="visual-missing" text="Missing metric — link broken" />
    );
  }
  return (
    <div
      data-testid="visual-metric"
      style={{
        ...fill(tokens),
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "6px",
      }}
    >
      <div
        style={{
          fontSize: "34px",
          fontWeight: 700,
          fontFamily: tokens.headingFont,
          color: tokens.accent,
          lineHeight: 1.1,
        }}
      >
        {resolution.value ?? "—"}
      </div>
      <div style={{ fontSize: "12px", color: tokens.muted }}>
        {element.label ?? resolution.title ?? element.metricKey}
      </div>
    </div>
  );
}

export function ProductReferenceVisual({
  element,
  resolution,
  tokens,
}: {
  element: ProductReferenceSlideElement;
  resolution?: VisualResolution;
  tokens: PresentationThemeTokens;
}): JSX.Element {
  if (!resolution) {
    return <MissingVisual tokens={tokens} testId="visual-reference-pending" text="Reference…" />;
  }
  if (resolution.status === "missing") {
    return (
      <MissingVisual
        tokens={tokens}
        testId="visual-missing"
        text="Missing reference — link broken"
      />
    );
  }
  return (
    <div
      data-testid="visual-product-reference"
      style={{
        ...fill(tokens),
        border: `1px solid ${tokens.border}`,
        background: tokens.surface,
        borderRadius: `${tokens.radius}px`,
        padding: "8px",
        justifyContent: "center",
      }}
    >
      <div style={{ fontSize: "10px", color: tokens.muted, letterSpacing: "0.05em" }}>
        {element.entityType}
      </div>
      <div style={{ fontSize: "14px", fontWeight: 600, fontFamily: tokens.headingFont }}>
        {element.label ?? resolution.title ?? element.entityId}
      </div>
    </div>
  );
}
