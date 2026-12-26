import { z } from "zod";
import { SLIDE_HEIGHT, SLIDE_WIDTH, presentationExportFormatSchema } from "./core.js";
import type { SlideElement } from "./deck.js";
import type { PresentationThemeTokens } from "./themes.js";

/**
 * Stage 3.13.20: shared SVG serializer for the export stack.
 *
 * Pure and dependency-free so the API export service (SVG file +
 * Chromium PNG screenshots) and tests share one geometry. All
 * text is XML-escaped. Reference elements (ROADMAP/METRIC/
 * PRODUCT_REFERENCE) render their live resolved titles when the
 * caller supplies a labels map, else their stored label/title.
 * The deck serializer stacks slides vertically (20px gaps) so a
 * single SVG file stays lossless for every slide.
 */

export const createPresentationExportInputSchema = z
  .object({ format: presentationExportFormatSchema })
  .strict();
export type CreatePresentationExportInput = z.infer<typeof createPresentationExportInputSchema>;

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const num = (n: number): string => String(Math.round(n * 100) / 100);

function textLines(
  el: SlideElement & { kind: "TEXT" },
  tokens: PresentationThemeTokens,
  dy = 0,
): string {
  const fontSize = el.fontSize ?? tokens.bodySize;
  const fill = el.color ?? tokens.text;
  const anchor = el.align === "center" ? "middle" : el.align === "right" ? "end" : "start";
  const x =
    el.align === "center" ? el.x + el.width / 2 : el.align === "right" ? el.x + el.width : el.x;
  const weight =
    el.fontWeight === "bold" || el.fontWeight === "semibold"
      ? "700"
      : el.fontWeight === "medium"
        ? "500"
        : "400";
  const lines = el.text.split("\n");
  const tspans = lines
    .map(
      (line, i) =>
        `<tspan x="${num(x)}" dy="${i === 0 ? num(dy) : num(fontSize * 1.25)}">${escapeXml(line)}</tspan>`,
    )
    .join("");
  return `<text x="${num(x)}" y="${num(el.y + fontSize)}" font-family="${escapeXml(tokens.bodyFont)}" font-size="${num(fontSize)}" font-weight="${weight}" fill="${escapeXml(fill)}" text-anchor="${anchor}">${tspans}</text>`;
}

function chipText(
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  tokens: PresentationThemeTokens,
): string {
  return [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="6" fill="${escapeXml(tokens.surface)}" stroke="${escapeXml(tokens.border)}"/>`,
    `<text x="${num(x + width / 2)}" y="${num(y + height / 2 + 5)}" font-family="${escapeXml(tokens.bodyFont)}" font-size="16" fill="${escapeXml(tokens.text)}" text-anchor="middle">${escapeXml(text.slice(0, 80))}</text>`,
  ].join("");
}

const PALETTE = [
  "#2563eb",
  "#059669",
  "#d97706",
  "#9333ea",
  "#dc2626",
  "#0891b2",
  "#65a30d",
  "#db2777",
];

function chartSvg(el: SlideElement & { kind: "CHART" }, tokens: PresentationThemeTokens): string {
  const parts: string[] = [];
  if (el.title) {
    parts.push(
      `<text x="${num(el.x)}" y="${num(el.y + 20)}" font-family="${escapeXml(tokens.headingFont)}" font-size="20" font-weight="600" fill="${escapeXml(tokens.text)}">${escapeXml(el.title)}</text>`,
    );
  }
  const { labels, values } = el.data;
  if (values.length === 0) return parts.join("");
  const top = el.y + (el.title ? 36 : 8);
  const plotH = el.height - (top - el.y) - 24;
  const max = Math.max(...values, 1);
  if (el.chartType === "PIE") {
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const cx = el.x + el.width / 2;
    const cy = top + plotH / 2;
    const r = Math.min(plotH, el.width) / 2 - 4;
    let angle = -Math.PI / 2;
    values.forEach((value, i) => {
      const sweep = (value / total) * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      angle += sweep;
      const x2 = cx + r * Math.cos(angle);
      const y2 = cy + r * Math.sin(angle);
      const large = sweep > Math.PI ? 1 : 0;
      const color = PALETTE[i % PALETTE.length]!;
      parts.push(
        `<path d="M ${num(cx)} ${num(cy)} L ${num(x1)} ${num(y1)} A ${num(r)} ${num(r)} 0 ${large} 1 ${num(x2)} ${num(y2)} Z" fill="${color}"/>`,
      );
    });
  } else if (el.chartType === "LINE") {
    const stepX = values.length > 1 ? el.width / (values.length - 1) : 0;
    const points = values
      .map((v, i) => `${num(el.x + i * stepX)},${num(top + plotH - (v / max) * plotH)}`)
      .join(" ");
    parts.push(
      `<polyline points="${points}" fill="none" stroke="${escapeXml(tokens.accent)}" stroke-width="3"/>`,
    );
    values.forEach((v, i) => {
      const cx = el.x + i * stepX;
      const cy = top + plotH - (v / max) * plotH;
      parts.push(
        `<circle cx="${num(cx)}" cy="${num(cy)}" r="4" fill="${escapeXml(tokens.accent)}"/>`,
      );
    });
  } else {
    const slot = el.width / values.length;
    const barW = Math.min(slot * 0.6, 64);
    values.forEach((v, i) => {
      const h = (v / max) * plotH;
      const color = PALETTE[i % PALETTE.length]!;
      parts.push(
        `<rect x="${num(el.x + i * slot + (slot - barW) / 2)}" y="${num(top + plotH - h)}" width="${num(barW)}" height="${num(h)}" fill="${color}"/>`,
      );
    });
  }
  labels.forEach((label, i) => {
    const slot = el.width / Math.max(labels.length, 1);
    parts.push(
      `<text x="${num(el.x + i * slot + slot / 2)}" y="${num(top + plotH + 18)}" font-family="${escapeXml(tokens.bodyFont)}" font-size="12" fill="${escapeXml(tokens.muted)}" text-anchor="middle">${escapeXml(label.slice(0, 16))}</text>`,
    );
  });
  return parts.join("");
}

function tableSvg(el: SlideElement & { kind: "TABLE" }, tokens: PresentationThemeTokens): string {
  const parts: string[] = [];
  const allRows = [...(el.headers ? [el.headers] : []), ...el.rows];
  const colCount = Math.max(...allRows.map((r) => r.length), 1);
  const rowCount = allRows.length;
  if (rowCount === 0) return "";
  const colW = el.width / colCount;
  const rowH = el.height / rowCount;
  allRows.forEach((row, ri) => {
    const isHeader = el.headers !== undefined && ri === 0;
    row.forEach((cell, ci) => {
      const x = el.x + ci * colW;
      const y = el.y + ri * rowH;
      parts.push(
        `<rect x="${num(x)}" y="${num(y)}" width="${num(colW)}" height="${num(rowH)}" fill="${isHeader ? escapeXml(tokens.surface) : "none"}" stroke="${escapeXml(tokens.border)}"/>`,
      );
      parts.push(
        `<text x="${num(x + 8)}" y="${num(y + rowH / 2 + 5)}" font-family="${escapeXml(tokens.bodyFont)}" font-size="14" ${isHeader ? 'font-weight="600" ' : ""}fill="${escapeXml(tokens.text)}">${escapeXml(cell.slice(0, 40))}</text>`,
      );
    });
  });
  return parts.join("");
}

/** Layered node positions: BFS depth columns inside the element box. */
export function layoutDiagramNodesForExport(
  el: SlideElement & { kind: "DIAGRAM" },
): Array<{ id: string; label: string; cx: number; cy: number; w: number; h: number }> {
  const nodeW = 150;
  const nodeH = 48;
  const incoming = new Map<string, number>();
  for (const edge of el.edges) incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
  const depth = new Map<string, number>();
  const queue: string[] = [];
  for (const node of el.nodes) {
    if (!incoming.has(node.id)) {
      depth.set(node.id, 0);
      queue.push(node.id);
    }
  }
  if (queue.length === 0 && el.nodes[0]) {
    depth.set(el.nodes[0].id, 0);
    queue.push(el.nodes[0].id);
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    const nextDepth = (depth.get(current) ?? 0) + 1;
    for (const edge of el.edges) {
      if (edge.from === current && (depth.get(edge.to) ?? -1) < nextDepth) {
        depth.set(edge.to, nextDepth);
        queue.push(edge.to);
      }
    }
  }
  for (const node of el.nodes) if (!depth.has(node.id)) depth.set(node.id, 0);
  const maxDepth = Math.max(...[...depth.values()], 0);
  const byDepth = new Map<number, string[]>();
  for (const node of el.nodes) {
    const d = depth.get(node.id)!;
    byDepth.set(d, [...(byDepth.get(d) ?? []), node.id]);
  }
  const labelById = new Map(el.nodes.map((n) => [n.id, n.label]));
  const out: Array<{ id: string; label: string; cx: number; cy: number; w: number; h: number }> =
    [];
  byDepth.forEach((ids, d) => {
    const cx = el.x + ((d + 0.5) / (maxDepth + 1)) * el.width;
    ids.forEach((id, i) => {
      const cy = el.y + ((i + 0.5) / ids.length) * el.height;
      out.push({ id, label: labelById.get(id) ?? id, cx, cy, w: nodeW, h: nodeH });
    });
  });
  return out;
}

function diagramSvg(
  el: SlideElement & { kind: "DIAGRAM" },
  tokens: PresentationThemeTokens,
): string {
  const parts: string[] = [];
  if (el.title) {
    parts.push(
      `<text x="${num(el.x)}" y="${num(el.y + 20)}" font-family="${escapeXml(tokens.headingFont)}" font-size="20" font-weight="600" fill="${escapeXml(tokens.text)}">${escapeXml(el.title)}</text>`,
    );
  }
  const placed = layoutDiagramNodesForExport(el);
  const byId = new Map(placed.map((p) => [p.id, p]));
  for (const edge of el.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    parts.push(
      `<line x1="${num(from.cx + from.w / 2)}" y1="${num(from.cy)}" x2="${num(to.cx - to.w / 2)}" y2="${num(to.cy)}" stroke="${escapeXml(tokens.muted)}" stroke-width="2"/>`,
    );
  }
  for (const node of placed) {
    parts.push(
      chipText(node.cx - node.w / 2, node.cy - node.h / 2, node.w, node.h, node.label, tokens),
    );
  }
  return parts.join("");
}

function elementSvg(
  el: SlideElement,
  tokens: PresentationThemeTokens,
  labels: Map<string, string>,
): string {
  switch (el.kind) {
    case "TEXT":
      return textLines(el, tokens);
    case "SHAPE": {
      const fill = el.fill ?? tokens.accent;
      const stroke = el.stroke ?? tokens.border;
      const sw = el.strokeWidth ?? 1;
      const common = `fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${num(sw)}"`;
      if (el.shape === "ELLIPSE") {
        return `<ellipse cx="${num(el.x + el.width / 2)}" cy="${num(el.y + el.height / 2)}" rx="${num(el.width / 2)}" ry="${num(el.height / 2)}" ${common}/>`;
      }
      if (el.shape === "LINE") {
        return `<line x1="${num(el.x)}" y1="${num(el.y + el.height / 2)}" x2="${num(el.x + el.width)}" y2="${num(el.y + el.height / 2)}" stroke="${escapeXml(el.stroke ?? tokens.text)}" stroke-width="${num(Math.max(sw, 2))}"/>`;
      }
      const rx = el.shape === "ROUNDED" ? 12 : 0;
      return `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${rx}" ${common}/>`;
    }
    case "IMAGE":
      return /^https?:\/\//i.test(el.src)
        ? `<image x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" href="${escapeXml(el.src)}" preserveAspectRatio="xMidYMid slice"/>`
        : chipText(el.x, el.y, el.width, el.height, el.alt ?? "image", tokens);
    case "ICON":
      return chipText(el.x, el.y, el.width, el.height, el.icon, tokens);
    case "CHART":
      return chartSvg(el, tokens);
    case "TABLE":
      return tableSvg(el, tokens);
    case "DIAGRAM":
      return diagramSvg(el, tokens);
    case "ROADMAP":
      return chipText(
        el.x,
        el.y,
        el.width,
        el.height,
        el.title ?? labels.get(el.roadmapId) ?? "Roadmap",
        tokens,
      );
    case "METRIC":
      return chipText(
        el.x,
        el.y,
        el.width,
        el.height,
        el.label ?? labels.get(el.entityId) ?? el.metricKey,
        tokens,
      );
    case "PRODUCT_REFERENCE":
      return chipText(
        el.x,
        el.y,
        el.width,
        el.height,
        el.label ?? labels.get(el.entityId) ?? `${el.entityType} reference`,
        tokens,
      );
  }
}

/** Render one slide (1280x720 logical canvas) as a standalone SVG document. */
export function renderSlideSvg(input: {
  elements: SlideElement[];
  tokens: PresentationThemeTokens;
  labels?: Map<string, string>;
}): string {
  const labels = input.labels ?? new Map<string, string>();
  const body = input.elements.map((el) => elementSvg(el, input.tokens, labels)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SLIDE_WIDTH}" height="${SLIDE_HEIGHT}" viewBox="0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}"><rect width="${SLIDE_WIDTH}" height="${SLIDE_HEIGHT}" fill="${escapeXml(input.tokens.background)}"/>${body}</svg>`;
}

/** Render the whole deck as one stacked SVG (20px gaps, lossless). */
export function renderDeckSvg(input: {
  slides: Array<{ elements: SlideElement[] }>;
  tokens: PresentationThemeTokens;
  labels?: Map<string, string>;
}): string {
  const gap = 20;
  const height =
    input.slides.length === 0
      ? SLIDE_HEIGHT
      : input.slides.length * SLIDE_HEIGHT + (input.slides.length - 1) * gap;
  const labels = input.labels ?? new Map<string, string>();
  const groups = input.slides
    .map((slide, i) => {
      const body = slide.elements.map((el) => elementSvg(el, input.tokens, labels)).join("");
      return `<g transform="translate(0,${i * (SLIDE_HEIGHT + gap)})">${body}</g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SLIDE_WIDTH}" height="${height}" viewBox="0 0 ${SLIDE_WIDTH} ${height}"><rect width="${SLIDE_WIDTH}" height="${height}" fill="${escapeXml(input.tokens.background)}"/>${groups}</svg>`;
}
