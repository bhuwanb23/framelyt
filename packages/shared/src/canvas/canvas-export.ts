import { z } from "zod";
import { idSchema } from "../schemas.js";
import type { CanvasDocument } from "./connection.js";
import type { CanvasElement } from "./element.js";
import { elementRect, documentBounds, type ElementRect } from "./geometry.js";
import { elementLabel } from "./selection-context.js";

/**
 * 3.6.18 shared export builders (pure, deterministic): SVG + Mermaid
 * serialization of a CanvasDocument. The same SVG string powers the
 * server export download, document embeds, and (client-rasterized)
 * PNG — one geometry, three surfaces. All text is XML-escaped and
 * image hrefs are protocol-allowlisted (3.6.21 safe-export rules).
 */

export function escapeXmlText(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Only http(s) image URLs render; javascript:/data:/relative become placeholders. */
export function safeImageHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export interface CanvasSvgOptions {
  selectionIds?: readonly string[];
  transparent?: boolean;
  padding?: number;
}

function wrapText(text: string, charsPerLine: number): string[] {
  const lines: string[] = [];
  for (const raw of text.split("\n")) {
    if (raw.length <= charsPerLine) {
      lines.push(raw);
      continue;
    }
    let rest = raw;
    while (rest.length > charsPerLine) {
      const cut = rest.lastIndexOf(" ", charsPerLine);
      if (cut <= 0) {
        lines.push(rest.slice(0, charsPerLine));
        rest = rest.slice(charsPerLine);
      } else {
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut + 1);
      }
    }
    if (rest) lines.push(rest);
  }
  return lines.length > 0 ? lines : [""];
}

function textLines(
  x: number,
  y: number,
  lines: readonly string[],
  opts: { size?: number; fill?: string; anchor?: string; lineHeight?: number } = {},
): string {
  const size = opts.size ?? 13;
  const lh = opts.lineHeight ?? size + 4;
  const fill = opts.fill ?? "#111827";
  const anchor = opts.anchor ?? "start";
  return lines
    .map(
      (line, i) =>
        `<text x="${x}" y="${y + i * lh}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-family="sans-serif">${escapeXmlText(line)}</text>`,
    )
    .join("\n");
}

function portPoint(
  el: CanvasElement,
  portId: string | null | undefined,
  fallback: "out" | "in",
): { x: number; y: number } {
  const r = elementRect(el);
  if (el.type === "node" && portId) {
    const port = (el.content.ports ?? []).find((p) => p.id === portId);
    if (port?.side) {
      if (port.side === "LEFT") return { x: r.x, y: r.y + r.height / 2 };
      if (port.side === "RIGHT") return { x: r.x + r.width, y: r.y + r.height / 2 };
      if (port.side === "TOP") return { x: r.x + r.width / 2, y: r.y };
      return { x: r.x + r.width / 2, y: r.y + r.height };
    }
  }
  return fallback === "out"
    ? { x: r.x + r.width, y: r.y + r.height / 2 }
    : { x: r.x, y: r.y + r.height / 2 };
}

function renderElement(el: CanvasElement): string {
  const r = elementRect(el);
  switch (el.type) {
    case "frame": {
      const title = el.content.title;
      return [
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="8" fill="none" stroke="#9ca3af" stroke-width="1.5"/>`,
        textLines(r.x + 10, r.y + 20, [title], { size: 13, fill: "#374151" }),
      ].join("\n");
    }
    case "sticky": {
      const fill = el.content.color ?? "#fef3c7";
      const lines = wrapText(el.content.text, Math.max(8, Math.floor(r.width / 7)));
      return [
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="4" fill="${escapeXmlText(fill)}" stroke="#d97706" stroke-width="1"/>`,
        textLines(r.x + 10, r.y + 22, lines.slice(0, Math.floor(r.height / 18)), { size: 13 }),
      ].join("\n");
    }
    case "text": {
      const lines = wrapText(el.content.text, Math.max(8, Math.floor(r.width / 7)));
      return textLines(r.x, r.y + (el.content.fontSize ?? 14), lines, {
        size: el.content.fontSize ?? 14,
        fill: el.content.color ?? "#111827",
      });
    }
    case "draw": {
      const points = el.content.points.map((pt) => `${r.x + pt.x},${r.y + pt.y}`).join(" ");
      return `<polyline points="${points}" fill="none" stroke="${escapeXmlText(el.content.color ?? "#111827")}" stroke-width="${el.content.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    case "image": {
      const href = safeImageHref(el.content.url);
      if (!href) {
        return [
          `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="#f3f4f6" stroke="#9ca3af"/>`,
          textLines(r.x + r.width / 2, r.y + r.height / 2, [`Image unavailable`], {
            anchor: "middle",
            fill: "#6b7280",
          }),
        ].join("\n");
      }
      return `<image href="${escapeXmlText(href)}" x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" preserveAspectRatio="xMidYMid slice"/>`;
    }
    case "shape": {
      const fill = escapeXmlText(el.content.fill ?? "#ffffff");
      const stroke = escapeXmlText(el.content.stroke ?? "#374151");
      const sw = el.content.strokeWidth ?? 1.5;
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      let body = "";
      if (el.content.shape === "ELLIPSE") {
        body = `<ellipse cx="${cx}" cy="${cy}" rx="${r.width / 2}" ry="${r.height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
      } else if (el.content.shape === "DIAMOND") {
        body = `<polygon points="${cx},${r.y} ${r.x + r.width},${cy} ${cx},${r.y + r.height} ${r.x},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
      } else if (el.content.shape === "TRIANGLE") {
        body = `<polygon points="${cx},${r.y} ${r.x + r.width},${r.y + r.height} ${r.x},${r.y + r.height}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
      } else {
        body = `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${el.content.shape === "ROUNDED_RECTANGLE" ? 10 : 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
      }
      const label = el.content.label ?? "";
      return label
        ? body +
            "\n" +
            textLines(
              cx,
              cy + 5,
              wrapText(label, Math.max(8, Math.floor(r.width / 8))).slice(0, 3),
              {
                anchor: "middle",
              },
            )
        : body;
    }
    case "node": {
      const kind = el.content.nodeKind;
      const rx = kind === "START" || kind === "END" ? r.height / 2 : 8;
      if (kind === "DECISION") {
        const cx = r.x + r.width / 2;
        const cy = r.y + r.height / 2;
        return [
          `<polygon points="${cx},${r.y} ${r.x + r.width},${cy} ${cx},${r.y + r.height} ${r.x},${cy}" fill="#ffffff" stroke="#374151" stroke-width="1.5"/>`,
          textLines(cx, cy + 5, wrapText(el.content.label, 14).slice(0, 3), { anchor: "middle" }),
        ].join("\n");
      }
      return [
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${rx}" fill="#ffffff" stroke="#374151" stroke-width="1.5"/>`,
        textLines(
          r.x + r.width / 2,
          r.y + r.height / 2 + 5,
          wrapText(el.content.label, Math.max(8, Math.floor(r.width / 8))).slice(0, 4),
          { anchor: "middle" },
        ),
      ].join("\n");
    }
    case "product-card": {
      const snap = el.content.snapshot;
      const detail = [snap.status, snap.priority].filter(Boolean).join(" · ");
      return [
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="8" fill="#ffffff" stroke="#2563eb" stroke-width="1.5"/>`,
        `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="10" rx="5" fill="#2563eb"/>`,
        textLines(
          r.x + 10,
          r.y + 38,
          wrapText(snap.title, Math.max(10, Math.floor(r.width / 8))).slice(0, 2),
          {
            size: 13,
          },
        ),
        detail ? textLines(r.x + 10, r.y + 66, [detail], { size: 11, fill: "#6b7280" }) : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
}

export function buildCanvasSvg(doc: CanvasDocument, options: CanvasSvgOptions = {}): string {
  const padding = options.padding ?? 24;
  const selected = options.selectionIds ? new Set(options.selectionIds) : null;
  const elements = selected ? doc.elements.filter((el) => selected.has(el.id)) : doc.elements;
  const elementById = new Map(doc.elements.map((el) => [el.id, el] as const));
  const connections = selected
    ? doc.connections.filter((c) => selected.has(c.fromElementId) && selected.has(c.toElementId))
    : doc.connections;
  const bounds = documentBounds(doc, selected ?? undefined);
  const width = bounds.width + padding * 2;
  const height = bounds.height + padding * 2;
  const ox = -bounds.x + padding;
  const oy = -bounds.y + padding;

  const defs = [
    `<marker id="canvas-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>`,
  ].join("\n");

  const connLines: string[] = [];
  for (const conn of connections) {
    const from = elementById.get(conn.fromElementId);
    const to = elementById.get(conn.toElementId);
    if (!from || !to) continue;
    const a = portPoint(from, conn.fromPortId, "out");
    const b = portPoint(to, conn.toPortId, "in");
    const mx = (a.x + b.x) / 2;
    const dashed = conn.style === "DASHED" || conn.provenance === "MISSING";
    const color = escapeXmlText(conn.color ?? "#374151");
    const marker =
      conn.endArrow && conn.endArrow !== "NONE" ? ' marker-end="url(#canvas-arrow)"' : "";
    connLines.push(
      `<path d="M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}" fill="none" stroke="${color}" stroke-width="1.8"${dashed ? ' stroke-dasharray="6 4"' : ""}${marker}/>`,
    );
    if (conn.label) {
      connLines.push(
        `<text x="${mx}" y="${(a.y + b.y) / 2 - 4}" font-size="11" fill="#374151" text-anchor="middle" font-family="sans-serif">${escapeXmlText(conn.label)}</text>`,
      );
    }
  }

  const body = elements.map((el) => renderElement(el as CanvasElement)).join("\n");
  const bg = options.transparent
    ? ""
    : `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs>${defs}</defs>`,
    bg,
    `<g transform="translate(${ox} ${oy})">`,
    connLines.join("\n"),
    body,
    `</g>`,
    `</svg>`,
  ].join("\n");
}

/** Mermaid flowchart for structured diagrams (nodes + product cards). */
export function buildCanvasMermaid(doc: CanvasDocument): string {
  const idByElement = new Map<string, string>();
  const lines: string[] = ["flowchart TD"];
  let seq = 0;
  const codeFor = (el: CanvasElement): string => {
    const existing = idByElement.get(el.id);
    if (existing) return existing;
    seq += 1;
    const code = `n${seq}`;
    idByElement.set(el.id, code);
    const label = elementLabel(el).replaceAll('"', "'").replaceAll("\n", " ");
    lines.push(`    ${code}["${label}"]`);
    return code;
  };
  for (const el of doc.elements) {
    if (el.type === "node" || el.type === "product-card") codeFor(el);
  }
  for (const conn of doc.connections) {
    const fromEl = doc.elements.find((e) => e.id === conn.fromElementId);
    const toEl = doc.elements.find((e) => e.id === conn.toElementId);
    if (!fromEl || !toEl) continue;
    if (!idByElement.has(fromEl.id) || !idByElement.has(toEl.id)) continue;
    const arrow = conn.provenance === "INFERRED" || conn.provenance === "MISSING" ? "-.->" : "-->";
    const label = (conn.label ?? "").replaceAll("|", "/");
    const shown = conn.provenance === "MISSING" && !label ? "missing relationship" : label;
    lines.push(
      shown
        ? `    ${idByElement.get(fromEl.id)} ${arrow}|${shown}| ${idByElement.get(toEl.id)}`
        : `    ${idByElement.get(fromEl.id)} ${arrow} ${idByElement.get(toEl.id)}`,
    );
  }
  return lines.join("\n") + "\n";
}

export type { ElementRect };

/** 3.6.18 export contracts. PNG is rasterized client-side from the
 * server SVG (no native imaging dependency); the server renders
 * SVG/PDF/JSON/Mermaid. `contentBase64` is uniform across formats so
 * the web client downloads with one code path. */
export const canvasExportFormatSchema = z.enum(["SVG", "PDF", "JSON", "MERMAID"]);
export type CanvasExportFormat = z.infer<typeof canvasExportFormatSchema>;

export const exportCanvasRequestSchema = z
  .object({
    format: canvasExportFormatSchema,
    revision: z.number().int().min(1).optional(),
    elementIds: z.array(idSchema).max(5000).optional(),
    transparent: z.boolean().optional(),
  })
  .strict();
export type ExportCanvasRequestInput = z.infer<typeof exportCanvasRequestSchema>;

export const canvasExportResultSchema = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().min(1).max(100),
  contentBase64: z.string().min(1),
});
export type CanvasExportResult = z.infer<typeof canvasExportResultSchema>;
