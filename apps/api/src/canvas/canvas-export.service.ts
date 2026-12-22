import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import PDFDocument from "pdfkit";
import {
  buildCanvasMermaid,
  buildCanvasSvg,
  documentBounds,
  elementCenter,
  elementLabel,
  elementRect,
  type CanvasDocument,
  type CanvasExportFormat,
  type CanvasExportResult,
  type ExportCanvasRequestInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { currentCanvasDocument, loadCanvasRow } from "./canvas-ai-mapper.js";
import { parseDocument, writeAudit } from "./canvas-mapper.js";

/**
 * 3.6.18 server export: SVG/PDF/JSON/Mermaid from the shared pure
 * builders (one geometry everywhere). PNG is rasterized client-side
 * from the SVG. Export is a read-gated operation (content already
 * readable via GET) and audited like every canvas mutation-adjacent
 * action; at a pinned revision it reads that revision's document.
 */

const CONTENT_TYPES: Record<CanvasExportFormat, string> = {
  SVG: "image/svg+xml",
  PDF: "application/pdf",
  JSON: "application/json",
  MERMAID: "text/plain; charset=utf-8",
};

const EXTENSIONS: Record<CanvasExportFormat, string> = {
  SVG: "svg",
  PDF: "pdf",
  JSON: "json",
  MERMAID: "mmd",
};

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "canvas";
}

function filterDocument(doc: CanvasDocument, elementIds?: string[]): CanvasDocument {
  if (!elementIds || elementIds.length === 0) return doc;
  const keep = new Set(elementIds);
  return {
    ...doc,
    elements: doc.elements.filter((el) => keep.has(el.id)),
    connections: doc.connections.filter(
      (c) => keep.has(c.fromElementId) && keep.has(c.toElementId),
    ),
  };
}

function renderPdf(doc: CanvasDocument, transparent: boolean): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const bounds = documentBounds(doc);
    const padding = 24;
    const width = Math.max(200, bounds.width + padding * 2);
    const height = Math.max(160, bounds.height + padding * 2);
    const pdf = new PDFDocument({
      size: [width, height],
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      info: { Title: "Canvas export" },
    });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    const ox = -bounds.x + padding;
    const oy = -bounds.y + padding;
    if (!transparent) {
      pdf.rect(0, 0, width, height).fill("#ffffff");
    }
    const byId = new Map(doc.elements.map((el) => [el.id, el] as const));
    pdf.strokeColor("#374151").lineWidth(1.5);
    for (const conn of doc.connections) {
      const from = byId.get(conn.fromElementId);
      const to = byId.get(conn.toElementId);
      if (!from || !to) continue;
      const a = elementCenter(from);
      const b = elementCenter(to);
      if (
        conn.style === "DASHED" ||
        conn.provenance === "INFERRED" ||
        conn.provenance === "MISSING"
      ) {
        pdf.dash(5, { space: 4 });
      } else {
        pdf.undash();
      }
      pdf
        .moveTo(a.x + ox, a.y + oy)
        .lineTo(b.x + ox, b.y + oy)
        .stroke();
      pdf.undash();
    }
    for (const el of doc.elements) {
      const r = elementRect(el);
      pdf.rect(r.x + ox, r.y + oy, r.width, r.height).fillAndStroke("#ffffff", "#2563eb");
      pdf
        .fillColor("#111827")
        .fontSize(11)
        .font("Helvetica")
        .text(elementLabel(el), r.x + ox + 8, r.y + oy + 8, {
          width: r.width - 16,
          ellipsis: true,
        });
    }
    pdf.end();
  });
}

@Injectable()
export class CanvasExportService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  async exportCanvas(
    userId: string,
    canvasId: string,
    input: ExportCanvasRequestInput,
  ): Promise<CanvasExportResult> {
    const { artifact, workspaceId } = await loadCanvasRow(this.authz, userId, canvasId, false);
    let document: CanvasDocument;
    if (input.revision) {
      const revision = await prisma.artifactRevision.findUnique({
        where: {
          artifactId_version: { artifactId: artifact.id, version: input.revision },
        },
      });
      if (!revision) throw new NotFoundException("Revision not found");
      document = parseDocument(revision.content);
    } else {
      document = await currentCanvasDocument(artifact);
    }
    const filtered = filterDocument(document, input.elementIds);
    let content: Buffer;
    switch (input.format) {
      case "SVG":
        content = Buffer.from(
          buildCanvasSvg(filtered, { transparent: input.transparent ?? false }),
          "utf8",
        );
        break;
      case "JSON":
        content = Buffer.from(JSON.stringify(filtered, null, 2), "utf8");
        break;
      case "MERMAID":
        content = Buffer.from(buildCanvasMermaid(filtered), "utf8");
        break;
      case "PDF":
        content = await renderPdf(filtered, input.transparent ?? false);
        break;
    }
    try {
      await writeAudit(userId, "canvas.exported", canvasId, workspaceId, {
        artifactId: artifact.id,
        format: input.format,
        revision: input.revision ?? artifact.currentVersion,
        selectionSize: input.elementIds?.length ?? null,
      });
    } catch {
      // Audit is best-effort; the export itself is the record.
    }
    return {
      filename: `${slugify(artifact.title)}.${EXTENSIONS[input.format]}`,
      contentType: CONTENT_TYPES[input.format],
      contentBase64: content.toString("base64"),
    };
  }
}
