import { readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import PDFDocument from "pdfkit";
import PptxGenJS from "pptxgenjs";
import {
  layoutDiagramNodesForExport,
  renderDeckSvg,
  type PresentationThemeTokens,
  type SlideElement,
  type SlidePayload,
} from "@onesource/shared";

/**
 * Stage 3.13.20: export renderers (PPTX / PDF / PNG).
 *
 * Geometry maps the logical 1280x720 canvas onto each format:
 * PPTX 13.333x7.5in, PDF 960x540pt. SVG comes from the shared
 * serializer; PNG screenshots that SVG in headless Chromium
 * (playwright-core; browsers are resolved from
 * PRESENTATION_CHROMIUM_PATH, the playwright registry, or the
 * standard local browser cache — a clear error when none
 * exists so the job fails retryably instead of hanging).
 * Remote IMAGE embeds are fetched with a timeout/size cap and
 * degrade to labelled placeholders.
 */

export interface ExportDeckInput {
  title: string;
  slides: SlidePayload[];
  tokens: PresentationThemeTokens;
  labels: Map<string, string>;
}

const IN = 13.333 / 1280;
const PT = 0.75;
const HEX = /^#[0-9a-f]{6}$/i;

function hex(color: string | undefined, fallback: string): string {
  const value = (color ?? "").trim();
  return (HEX.test(value) ? value : fallback).replace(/^#/, "").toUpperCase();
}

async function fetchImageBuffer(src: string): Promise<Buffer | null> {
  if (!/^https?:\/\//i.test(src)) return null;
  try {
    const response = await fetch(src, {
      signal: AbortSignal.timeout(5000),
      redirect: "follow",
    });
    if (!response.ok) return null;
    const length = Number(response.headers.get("content-length") ?? "0");
    if (length > 5_000_000) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.byteLength > 5_000_000 ? null : buffer;
  } catch {
    return null;
  }
}

function imageDataUri(buffer: Buffer): string {
  const png = buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50;
  const mime = png ? "image/png" : "image/jpeg";
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

function refLabel(el: SlideElement, labels: Map<string, string>): string {
  switch (el.kind) {
    case "ROADMAP":
      return el.title ?? labels.get(el.roadmapId) ?? "Roadmap";
    case "METRIC":
      return el.label ?? labels.get(el.entityId) ?? el.metricKey;
    case "PRODUCT_REFERENCE":
      return el.label ?? labels.get(el.entityId) ?? `${el.entityType} reference`;
    default:
      return "";
  }
}

const PALETTE = ["2563EB", "059669", "D97706", "9333EA", "DC2626", "0891B2", "65A30D", "DB2777"];

// ---------------------------------------------------------------- PPTX

export async function renderDeckPptx(input: ExportDeckInput): Promise<Buffer> {
  const { tokens } = input;
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "WIDE_13x7_5", width: 13.333, height: 7.5 });
  pptx.layout = "WIDE_13x7_5";
  pptx.title = input.title;

  for (const slidePayload of input.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: hex(tokens.background, "#FFFFFF") };
    for (const el of slidePayload.elements) {
      const box = { x: el.x * IN, y: el.y * IN, w: el.width * IN, h: el.height * IN };
      switch (el.kind) {
        case "TEXT":
          slide.addText(el.text, {
            ...box,
            fontSize: (el.fontSize ?? tokens.bodySize) * PT,
            color: hex(el.color, hex(tokens.text, "#111827")),
            bold: el.fontWeight === "bold" || el.fontWeight === "semibold",
            align: el.align ?? "left",
            fontFace: "Calibri",
          });
          break;
        case "SHAPE": {
          const shapeName =
            el.shape === "ELLIPSE"
              ? "ellipse"
              : el.shape === "LINE"
                ? "line"
                : el.shape === "ROUNDED"
                  ? "roundRect"
                  : "rect";
          slide.addShape(shapeName, {
            ...box,
            fill: { color: hex(el.fill, hex(tokens.accent, "#2563EB")) },
            line: {
              color: hex(el.stroke, hex(tokens.border, "#D1D5DB")),
              width: Math.max(el.strokeWidth ?? 1, 0.5),
            },
          });
          break;
        }
        case "IMAGE": {
          const buffer = await fetchImageBuffer(el.src);
          if (buffer) {
            slide.addImage({ ...box, data: imageDataUri(buffer) });
          } else {
            slide.addShape("rect", {
              ...box,
              fill: { color: hex(tokens.surface, "#F3F4F6") },
              line: { color: hex(tokens.border, "#D1D5DB") },
            });
            slide.addText(el.alt ?? "image", {
              ...box,
              align: "center",
              color: hex(tokens.muted, "#6B7280"),
            });
          }
          break;
        }
        case "ICON":
          slide.addText(el.icon, { ...box, align: "center", color: hex(tokens.accent, "#2563EB") });
          break;
        case "CHART": {
          const chartType =
            el.chartType === "LINE" ? "line" : el.chartType === "PIE" ? "pie" : "bar";
          slide.addChart(
            chartType,
            [{ name: el.title ?? "Series", labels: el.data.labels, values: el.data.values }],
            { ...box, chartColors: PALETTE, showTitle: Boolean(el.title), title: el.title ?? "" },
          );
          break;
        }
        case "TABLE": {
          const rows = [...(el.headers ? [el.headers] : []), ...el.rows.map((r) => [...r])].map(
            (row) => row.map((cell) => ({ text: cell })),
          );
          if (rows.length > 0) {
            slide.addTable(rows, {
              ...box,
              fontSize: 10,
              border: { pt: 0.5, color: hex(tokens.border, "#D1D5DB") },
              color: hex(tokens.text, "#111827"),
              fill: { color: hex(tokens.background, "#FFFFFF") },
            });
          }
          break;
        }
        case "DIAGRAM": {
          const placed = layoutDiagramNodesForExport(el);
          const byId = new Map(placed.map((p) => [p.id, p]));
          for (const edge of el.edges) {
            const from = byId.get(edge.from);
            const to = byId.get(edge.to);
            if (!from || !to) continue;
            slide.addShape("line", {
              x: (from.cx + from.w / 2) * IN,
              y: from.cy * IN,
              w: (to.cx - to.w / 2 - (from.cx + from.w / 2)) * IN,
              h: (to.cy - from.cy) * IN,
              line: { color: hex(tokens.muted, "#6B7280"), width: 1.5 },
            });
          }
          for (const node of placed) {
            const nodeBox = {
              x: (node.cx - node.w / 2) * IN,
              y: (node.cy - node.h / 2) * IN,
              w: node.w * IN,
              h: node.h * IN,
            };
            slide.addShape("roundRect", {
              ...nodeBox,
              fill: { color: hex(tokens.surface, "#F3F4F6") },
              line: { color: hex(tokens.border, "#D1D5DB") },
            });
            slide.addText(node.label, {
              ...nodeBox,
              align: "center",
              fontSize: 10,
              color: hex(tokens.text, "#111827"),
            });
          }
          if (el.title) {
            slide.addText(el.title, {
              x: el.x * IN,
              y: el.y * IN,
              w: el.width * IN,
              h: 0.35,
              fontSize: 16,
              bold: true,
              color: hex(tokens.text, "#111827"),
            });
          }
          break;
        }
        case "ROADMAP":
        case "METRIC":
        case "PRODUCT_REFERENCE":
          slide.addShape("roundRect", {
            ...box,
            fill: { color: hex(tokens.surface, "#F3F4F6") },
            line: { color: hex(tokens.border, "#D1D5DB") },
          });
          slide.addText(refLabel(el, input.labels), {
            ...box,
            align: "center",
            fontSize: 12,
            color: hex(tokens.text, "#111827"),
          });
          break;
      }
    }
    if (slidePayload.speakerNotes) {
      slide.addNotes(slidePayload.speakerNotes);
    }
  }

  const out = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(out) ? out : Buffer.from(out as unknown as Uint8Array);
}

// ----------------------------------------------------------------- PDF

export async function renderDeckPdf(input: ExportDeckInput): Promise<Buffer> {
  const { tokens } = input;
  const doc = new PDFDocument({ size: [960, 540], margin: 0, autoFirstPage: false });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const X = (v: number) => v * PT;
  const pdfHex = (color: string | undefined, fallback: string) => `#${hex(color, fallback)}`;

  for (const slidePayload of input.slides) {
    doc.addPage({ size: [960, 540], margin: 0 });
    doc.rect(0, 0, 960, 540).fill(pdfHex(tokens.background, "#FFFFFF"));
    for (const el of slidePayload.elements) {
      const x = X(el.x);
      const y = X(el.y);
      const w = X(el.width);
      const h = X(el.height);
      switch (el.kind) {
        case "TEXT": {
          const fontSize = (el.fontSize ?? tokens.bodySize) * PT;
          doc
            .font(
              el.fontWeight === "bold" || el.fontWeight === "semibold"
                ? "Helvetica-Bold"
                : "Helvetica",
            )
            .fontSize(fontSize)
            .fillColor(pdfHex(el.color, pdfHex(tokens.text, "#111827")))
            .text(el.text, x, y, { width: w, align: el.align ?? "left" });
          break;
        }
        case "SHAPE": {
          const fill = pdfHex(el.fill, pdfHex(tokens.accent, "#2563EB"));
          const stroke = pdfHex(el.stroke, pdfHex(tokens.border, "#D1D5DB"));
          doc.lineWidth(Math.max(X(el.strokeWidth ?? 1), 0.5));
          if (el.shape === "ELLIPSE") {
            doc.ellipse(x + w / 2, y + h / 2, w / 2, h / 2).fillAndStroke(fill, stroke);
          } else if (el.shape === "LINE") {
            doc
              .moveTo(x, y + h / 2)
              .lineTo(x + w, y + h / 2)
              .stroke(stroke);
          } else if (el.shape === "ROUNDED") {
            doc.roundedRect(x, y, w, h, 9).fillAndStroke(fill, stroke);
          } else {
            doc.rect(x, y, w, h).fillAndStroke(fill, stroke);
          }
          break;
        }
        case "IMAGE": {
          const buffer = await fetchImageBuffer(el.src);
          if (buffer) {
            try {
              doc.image(buffer, x, y, { width: w, height: h });
              break;
            } catch {
              // fall through to placeholder
            }
          }
          doc.rect(x, y, w, h).fill(pdfHex(tokens.surface, "#F3F4F6"));
          doc
            .fontSize(11)
            .fillColor(pdfHex(tokens.muted, "#6B7280"))
            .text(el.alt ?? "image", x, y + h / 2, {
              width: w,
              align: "center",
            });
          break;
        }
        case "ICON":
          doc
            .fontSize(12)
            .fillColor(pdfHex(tokens.accent, "#2563EB"))
            .text(el.icon, x, y, { width: w, align: "center" });
          break;
        case "CHART": {
          const { labels, values } = el.data;
          if (values.length === 0) break;
          const top = y + (el.title ? 27 : 6);
          const plotH = h - (top - y) - 18;
          if (el.title) {
            doc
              .font("Helvetica-Bold")
              .fontSize(15)
              .fillColor(pdfHex(tokens.text, "#111827"))
              .text(el.title, x, y, { width: w });
          }
          const max = Math.max(...values, 1);
          if (el.chartType === "LINE") {
            const stepX = values.length > 1 ? w / (values.length - 1) : 0;
            doc.lineWidth(2.25).strokeColor(pdfHex(tokens.accent, "#2563EB"));
            doc.moveTo(x, top + plotH);
            values.forEach((v, i) => doc.lineTo(x + i * stepX, top + plotH - (v / max) * plotH));
            doc.stroke();
          } else if (el.chartType === "PIE") {
            const total = values.reduce((a, b) => a + b, 0) || 1;
            const cx = x + w / 2;
            const cy = top + plotH / 2;
            const r = Math.min(plotH, w) / 2 - 3;
            let angle = -Math.PI / 2;
            values.forEach((v, i) => {
              const sweep = (v / total) * Math.PI * 2;
              doc
                .fillColor(`#${PALETTE[i % PALETTE.length]}`)
                .moveTo(cx, cy)
                .lineTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
              angle += sweep;
              doc.lineTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
              doc.closePath().fill();
            });
          } else {
            const slot = w / values.length;
            const barW = Math.min(slot * 0.6, 48);
            values.forEach((v, i) => {
              const bh = (v / max) * plotH;
              doc
                .fillColor(`#${PALETTE[i % PALETTE.length]}`)
                .rect(x + i * slot + (slot - barW) / 2, top + plotH - bh, barW, bh)
                .fill();
            });
          }
          doc.font("Helvetica").fontSize(9).fillColor(pdfHex(tokens.muted, "#6B7280"));
          const slot = w / Math.max(labels.length, 1);
          labels.forEach((label, i) => {
            doc.text(label.slice(0, 16), x + i * slot, top + plotH + 4, {
              width: slot,
              align: "center",
            });
          });
          break;
        }
        case "TABLE": {
          const allRows = [...(el.headers ? [el.headers] : []), ...el.rows];
          const colCount = Math.max(...allRows.map((r) => r.length), 1);
          const rowCount = allRows.length;
          if (rowCount === 0) break;
          const colW = w / colCount;
          const rowH = h / rowCount;
          doc.lineWidth(0.5).strokeColor(pdfHex(tokens.border, "#D1D5DB"));
          allRows.forEach((row, ri) => {
            const isHeader = el.headers !== undefined && ri === 0;
            if (isHeader)
              doc.rect(x, y + ri * rowH, w, rowH).fill(pdfHex(tokens.surface, "#F3F4F6"));
            row.forEach((cell, ci) => {
              doc.rect(x + ci * colW, y + ri * rowH, colW, rowH).stroke();
              doc
                .font(isHeader ? "Helvetica-Bold" : "Helvetica")
                .fontSize(10.5)
                .fillColor(pdfHex(tokens.text, "#111827"))
                .text(cell.slice(0, 40), x + ci * colW + 6, y + ri * rowH + rowH / 2 - 5, {
                  width: colW - 12,
                });
            });
          });
          break;
        }
        case "DIAGRAM": {
          const placed = layoutDiagramNodesForExport(el);
          const byId = new Map(placed.map((p) => [p.id, p]));
          if (el.title) {
            doc
              .font("Helvetica-Bold")
              .fontSize(15)
              .fillColor(pdfHex(tokens.text, "#111827"))
              .text(el.title, x, y, { width: w });
          }
          doc.lineWidth(1.5).strokeColor(pdfHex(tokens.muted, "#6B7280"));
          for (const edge of el.edges) {
            const from = byId.get(edge.from);
            const to = byId.get(edge.to);
            if (!from || !to) continue;
            doc
              .moveTo(X(from.cx + from.w / 2), X(from.cy))
              .lineTo(X(to.cx - to.w / 2), X(to.cy))
              .stroke();
          }
          for (const node of placed) {
            const nx = X(node.cx - node.w / 2);
            const ny = X(node.cy - node.h / 2);
            const nw = X(node.w);
            const nh = X(node.h);
            doc
              .roundedRect(nx, ny, nw, nh, 4.5)
              .fillAndStroke(pdfHex(tokens.surface, "#F3F4F6"), pdfHex(tokens.border, "#D1D5DB"));
            doc
              .font("Helvetica")
              .fontSize(10.5)
              .fillColor(pdfHex(tokens.text, "#111827"))
              .text(node.label.slice(0, 30), nx, ny + nh / 2 - 5, { width: nw, align: "center" });
          }
          break;
        }
        case "ROADMAP":
        case "METRIC":
        case "PRODUCT_REFERENCE":
          doc
            .roundedRect(x, y, w, h, 4.5)
            .fillAndStroke(pdfHex(tokens.surface, "#F3F4F6"), pdfHex(tokens.border, "#D1D5DB"));
          doc
            .font("Helvetica")
            .fontSize(12)
            .fillColor(pdfHex(tokens.text, "#111827"))
            .text(refLabel(el, input.labels).slice(0, 60), x, y + h / 2 - 6, {
              width: w,
              align: "center",
            });
          break;
      }
    }
  }

  doc.end();
  return done;
}

// ----------------------------------------------------------------- PNG

async function findChromiumExecutable(): Promise<string | null> {
  const candidates: string[] = [];
  if (process.env.PRESENTATION_CHROMIUM_PATH)
    candidates.push(process.env.PRESENTATION_CHROMIUM_PATH);
  try {
    candidates.push(chromium.executablePath());
  } catch {
    // registry unavailable; fall through to cache scan
  }
  const roots = [
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "ms-playwright") : null,
    join(homedir(), ".cache", "ms-playwright"),
    join(homedir(), "AppData", "Local", "ms-playwright"),
  ].filter((r): r is string => Boolean(r));
  for (const root of roots) {
    try {
      const entries = await readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (/^(chromium-|chromium_headless_shell-)/.test(entry.name)) {
          candidates.push(
            join(root, entry.name, "chrome-win", "chrome.exe"),
            join(root, entry.name, "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
            join(root, entry.name, "chrome-linux", "chrome"),
            join(root, entry.name, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
          );
        }
      }
    } catch {
      // root missing; try next
    }
  }
  for (const candidate of candidates) {
    try {
      await readFile(candidate);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return null;
}

export async function renderDeckPng(input: ExportDeckInput): Promise<Buffer> {
  const executablePath = await findChromiumExecutable();
  if (!executablePath) {
    throw new Error(
      "Chromium is not available on this server; install a browser or set PRESENTATION_CHROMIUM_PATH, then retry the export",
    );
  }
  const svg = renderDeckSvg({
    slides: input.slides.map((s) => ({ elements: s.elements })),
    tokens: input.tokens,
    labels: input.labels,
  });
  const browser = await chromium.launch({
    executablePath,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:#888">${svg}</body></html>`,
      { waitUntil: "load" },
    );
    return await page.screenshot({ type: "png", fullPage: true });
  } finally {
    await browser.close();
  }
}
