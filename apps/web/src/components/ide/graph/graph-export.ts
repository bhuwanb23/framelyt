import type { GraphFreshness, GraphProjection, ProductEntityType } from "@onesource/shared";
import {
  GRAPH_KIND_ACCENTS,
  GRAPH_NODE_HEIGHT,
  GRAPH_NODE_WIDTH,
  type GraphFlowEdge,
  type GraphFlowNode,
} from "./graph-flow";

/**
 * Stage 3.12.21: client-side export serializers. Everything here is pure
 * (DTOs in, strings out) except the download helpers at the bottom. The
 * export set is exactly the projection the caller already loaded — the
 * authorized visible graph — so exports can never widen access.
 */

export interface GraphExportMeta {
  exportedAt: string;
  graphVersion: number | null;
  freshness: GraphFreshness | null;
}

export interface GraphExportLegendEntry {
  kind: ProductEntityType;
  color: string;
}

const FALLBACK_KIND_COLOR = "#525252";

export function legendForKinds(kinds: Iterable<ProductEntityType>): GraphExportLegendEntry[] {
  const seen = [...new Set(kinds)].sort();
  return seen.map((kind) => ({ kind, color: GRAPH_KIND_ACCENTS[kind] ?? FALLBACK_KIND_COLOR }));
}

export function buildExportJson(projection: GraphProjection, meta: GraphExportMeta): string {
  const payload = {
    format: "framelyt-impact-graph",
    version: 1,
    exportedAt: meta.exportedAt,
    graphVersion: meta.graphVersion,
    freshness: meta.freshness,
    centerId: projection.centerId ?? null,
    legend: legendForKinds(projection.nodes.map((n) => n.kind)),
    sourceReferences: projection.nodes.map((n) => ({
      entityId: n.id,
      kind: n.kind,
      title: n.title,
      evidenceCount: n.evidenceCount,
    })),
    nodes: projection.nodes,
    edges: projection.edges,
  };
  return JSON.stringify(payload, null, 2);
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV relationship report: one row per edge in the exported projection. */
export function buildExportCsv(projection: GraphProjection): string {
  const byId = new Map(projection.nodes.map((n) => [n.id, n]));
  const header = [
    "source_id",
    "source_title",
    "source_kind",
    "target_id",
    "target_title",
    "target_kind",
    "type",
    "provenance",
    "verification_status",
    "source_evidence_count",
  ];
  const lines = projection.edges.map((edge) => {
    const source = byId.get(edge.sourceId);
    const target = byId.get(edge.targetId);
    return [
      edge.sourceId,
      source?.title ?? "",
      source?.kind ?? "",
      edge.targetId,
      target?.title ?? "",
      target?.kind ?? "",
      edge.type,
      edge.provenance,
      edge.verificationStatus,
      source?.evidenceCount ?? 0,
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.join(","), ...lines].join("\n") + "\n";
}

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Render the visible flow graph as a standalone SVG: node rects at their
 * laid-out positions, labeled edges, kind legend, and an XML metadata
 * comment carrying the export timestamp + graph version.
 */
export function buildExportSvg(
  flowNodes: GraphFlowNode[],
  flowEdges: GraphFlowEdge[],
  meta: GraphExportMeta & { centerId: string | null },
): string {
  const pad = 24;
  const headerHeight = 52;
  const legendLineHeight = 18;
  const legend = legendForKinds(flowNodes.map((n) => n.data.kind));
  const legendHeight = 14 + legend.length * legendLineHeight + 12;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of flowNodes) {
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + GRAPH_NODE_WIDTH);
    maxY = Math.max(maxY, node.position.y + GRAPH_NODE_HEIGHT);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = GRAPH_NODE_WIDTH;
    maxY = GRAPH_NODE_HEIGHT;
  }
  const width = Math.ceil(maxX - minX + pad * 2);
  const height = Math.ceil(maxY - minY + pad * 2 + headerHeight + legendHeight);
  const originX = pad - minX;
  const originY = pad + headerHeight - minY;
  const nodePos = new Map(
    flowNodes.map((n) => [n.id, { x: n.position.x + originX, y: n.position.y + originY }]),
  );

  const edges = flowEdges
    .map((edge) => {
      const source = nodePos.get(edge.source);
      const target = nodePos.get(edge.target);
      if (!source || !target) return "";
      const x1 = source.x + GRAPH_NODE_WIDTH;
      const y1 = source.y + GRAPH_NODE_HEIGHT / 2;
      const x2 = target.x;
      const y2 = target.y + GRAPH_NODE_HEIGHT / 2;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const stale = edge.data?.verificationStatus === "STALE";
      const inferred = edge.data?.provenance === "INFERRED";
      const stroke = stale ? "#dc2626" : "#737373";
      return [
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1.5"${
          inferred ? ' stroke-dasharray="6 4"' : ""
        } marker-end="url(#arrow)"/>`,
        `<text x="${midX}" y="${midY - 4}" font-size="10" fill="#525252" text-anchor="middle">${xmlEscape(edge.data?.type ?? (typeof edge.label === "string" ? edge.label : ""))}</text>`,
      ].join("");
    })
    .join("");

  const nodes = flowNodes
    .map((node) => {
      const pos = nodePos.get(node.id)!;
      const accent = GRAPH_KIND_ACCENTS[node.data.kind] ?? FALLBACK_KIND_COLOR;
      return [
        `<rect x="${pos.x}" y="${pos.y}" width="${GRAPH_NODE_WIDTH}" height="${GRAPH_NODE_HEIGHT}" rx="8" fill="#ffffff" stroke="#d4d4d8"/>`,
        `<rect x="${pos.x}" y="${pos.y}" width="6" height="${GRAPH_NODE_HEIGHT}" rx="3" fill="${accent}"/>`,
        `<text x="${pos.x + 14}" y="${pos.y + 22}" font-size="11" font-weight="600" fill="#171717">${xmlEscape(truncate(node.data.title, 30))}</text>`,
        `<text x="${pos.x + 14}" y="${pos.y + 40}" font-size="10" fill="#737373">${xmlEscape(node.data.kind)} · ${xmlEscape(node.data.status)}</text>`,
        `<text x="${pos.x + 14}" y="${pos.y + 55}" font-size="10" fill="#737373">evidence ${node.data.evidenceCount}</text>`,
      ].join("");
    })
    .join("");

  const legendY = pad + headerHeight + (maxY - minY) + pad;
  const legendLines = legend
    .map(
      (entry, i) =>
        `<rect x="${pad}" y="${legendY + i * legendLineHeight}" width="10" height="10" fill="${entry.color}"/><text x="${pad + 16}" y="${legendY + i * legendLineHeight + 10}" font-size="11" fill="#404040">${xmlEscape(entry.kind)}</text>`,
    )
    .join("");

  return [
    `<!-- framelyt-impact-graph exportedAt=${meta.exportedAt} graphVersion=${meta.graphVersion ?? "unknown"} centerId=${meta.centerId ?? "none"} nodes=${flowNodes.length} edges=${flowEdges.length} -->`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui, sans-serif">`,
    `<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L7,3 L0,6 Z" fill="#737373"/></marker></defs>`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#fafafa"/>`,
    `<text x="${pad}" y="24" font-size="16" font-weight="700" fill="#171717">Impact graph export</text>`,
    `<text x="${pad}" y="42" font-size="11" fill="#737373">Exported ${xmlEscape(meta.exportedAt)} · graph version ${meta.graphVersion ?? "unknown"} · ${flowNodes.length} nodes · ${flowEdges.length} edges</text>`,
    edges,
    nodes,
    `<text x="${pad}" y="${legendY - 4}" font-size="11" font-weight="600" fill="#404040">Legend</text>`,
    legendLines,
    `</svg>`,
    ``,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Browser download helpers (not unit-tested; exercised by the E2E journey).
// ---------------------------------------------------------------------------

export function downloadTextFile(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Rasterize the export SVG (already containing the full picture) to PNG. */
export async function downloadSvgAsPng(svg: string, filename: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not rasterize the graph SVG."));
      image.src = url;
    });
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(image.width * scale));
    canvas.height = Math.max(1, Math.ceil(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable in this browser.");
    context.fillStyle = "#fafafa";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Could not encode the graph PNG.");
    const pngUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = pngUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** PDF via a print window holding the SVG (browser "Save as PDF"). */
export function printSvgAsPdf(svg: string, meta: GraphExportMeta): void {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;
  printWindow.document.write(
    `<!doctype html><html><head><title>Impact graph export</title></head><body>` +
      `<p>Exported ${xmlEscape(meta.exportedAt)} · graph version ${meta.graphVersion ?? "unknown"}</p>` +
      svg +
      `<script>window.addEventListener('load', () => window.print());</script></body></html>`,
  );
  printWindow.document.close();
}
