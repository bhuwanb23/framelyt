import type {
  RoadmapExportAudience,
  RoadmapExportDocument,
  RoadmapExportItem,
} from "@onesource/shared";

/**
 * Stage 3.9.19 export rendering: deterministic CSV + SVG timeline
 * from the projected export document. Same document always renders
 * byte-identical SVG (sorted rows, fixed palette, escaped text).
 */

const STATUS_COLORS: Record<string, string> = {
  PROPOSED: "#94a3b8",
  PLANNED: "#3b82f6",
  IN_PROGRESS: "#f59e0b",
  BLOCKED: "#dc2626",
  COMPLETED: "#16a34a",
  CANCELLED: "#6b7280",
};

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function csvCell(value: string | number | null): string {
  if (value === null) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function renderCsv(doc: RoadmapExportDocument): string {
  const audience: RoadmapExportAudience = doc.audience;
  const columns: Array<{ key: keyof RoadmapExportItem; label: string }> =
    audience === "ENGINEERING"
      ? [
          { key: "id", label: "id" },
          { key: "title", label: "title" },
          { key: "itemType", label: "itemType" },
          { key: "planningStatus", label: "planningStatus" },
          { key: "parentId", label: "parentId" },
          { key: "priority", label: "priority" },
          { key: "estimateValue", label: "estimateValue" },
          { key: "estimateUnit", label: "estimateUnit" },
          { key: "ownerId", label: "ownerId" },
          { key: "startDate", label: "startDate" },
          { key: "endDate", label: "endDate" },
          { key: "targetDate", label: "targetDate" },
          { key: "committedDate", label: "committedDate" },
          { key: "nowNextLater", label: "nowNextLater" },
          { key: "dependsOnTitles", label: "dependsOn" },
        ]
      : audience === "RELEASE"
        ? [
            { key: "id", label: "id" },
            { key: "title", label: "title" },
            { key: "itemType", label: "itemType" },
            { key: "planningStatus", label: "planningStatus" },
            { key: "parentId", label: "parentId" },
            { key: "estimateValue", label: "estimateValue" },
            { key: "estimateUnit", label: "estimateUnit" },
            { key: "startDate", label: "startDate" },
            { key: "endDate", label: "endDate" },
            { key: "targetDate", label: "targetDate" },
            { key: "nowNextLater", label: "nowNextLater" },
          ]
        : [
            { key: "id", label: "id" },
            { key: "title", label: "title" },
            { key: "itemType", label: "itemType" },
            { key: "planningStatus", label: "planningStatus" },
            { key: "parentId", label: "parentId" },
            { key: "startDate", label: "startDate" },
            { key: "endDate", label: "endDate" },
            { key: "targetDate", label: "targetDate" },
            { key: "nowNextLater", label: "nowNextLater" },
          ];
  const header = columns.map((c) => c.label).join(",");
  const rows = doc.items.map((item) =>
    columns
      .map((c) => {
        const value = item[c.key];
        return csvCell(Array.isArray(value) ? value.join("; ") : (value as string | number | null));
      })
      .join(","),
  );
  return [header, ...rows].join("\n") + "\n";
}

export function renderSvg(doc: RoadmapExportDocument): string {
  const width = 960;
  const labelW = 230;
  const plotX = labelW + 10;
  const plotW = width - plotX - 20;
  const rowH = 24;
  const headerH = 34;
  const footerH = 26;

  const dated = doc.items
    .map((item) => {
      const start = (item.startDate ?? item.targetDate ?? "").slice(0, 10);
      const end = (item.endDate ?? item.targetDate ?? item.startDate ?? "").slice(0, 10);
      return { item, start, end };
    })
    .filter((d) => d.start !== "" && d.end !== "")
    .sort((a, b) => a.start.localeCompare(b.start) || a.item.title.localeCompare(b.item.title))
    .slice(0, 40);

  const day = (iso: string): number => Date.parse(`${iso}T00:00:00.000Z`);
  let min = Infinity;
  let max = -Infinity;
  for (const d of dated) {
    min = Math.min(min, day(d.start));
    max = Math.max(max, day(d.end));
  }
  if (!Number.isFinite(min)) {
    min = day("2026-01-01");
    max = min + 90 * 86_400_000;
  }
  const span = Math.max(max - min, 86_400_000);
  const xFor = (iso: string): number => Math.round(plotX + ((day(iso) - min) / span) * plotW);

  const height = headerH + Math.max(dated.length, 1) * rowH + footerH;
  const sourceLabel =
    doc.source.type === "baseline"
      ? `baseline "${doc.source.baselineName ?? doc.source.baselineId ?? ""}"`
      : "canonical";
  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
    `<text x="12" y="22" font-family="sans-serif" font-size="16" font-weight="bold" fill="#111827">${escapeXml(doc.roadmap.title)} — ${escapeXml(doc.audience)} roadmap</text>`,
  ];
  if (dated.length === 0) {
    lines.push(
      `<text x="12" y="${headerH + 16}" font-family="sans-serif" font-size="12" fill="#6b7280">No dated items in this export.</text>`,
    );
  }
  dated.forEach((d, i) => {
    const y = headerH + i * rowH;
    const x1 = xFor(d.start);
    const x2 = Math.max(xFor(d.end), x1 + 4);
    const fill = STATUS_COLORS[d.item.planningStatus] ?? "#94a3b8";
    lines.push(
      `<text x="12" y="${y + 16}" font-family="sans-serif" font-size="12" fill="#111827">${escapeXml(d.item.title)}</text>`,
      `<rect x="${x1}" y="${y + 5}" width="${x2 - x1}" height="${rowH - 10}" rx="3" fill="${fill}"/>`,
      `<text x="${x2 + 6}" y="${y + 16}" font-family="sans-serif" font-size="11" fill="#374151">${escapeXml(d.start)} → ${escapeXml(d.end)}</text>`,
    );
  });
  lines.push(
    `<text x="12" y="${height - 8}" font-family="sans-serif" font-size="11" fill="#6b7280">Source: ${escapeXml(sourceLabel)} · Audience: ${escapeXml(doc.audience)} · Lifecycle: ${escapeXml(doc.roadmap.lifecycleStatus)} · Generated: ${escapeXml(doc.generatedAt)}</text>`,
    `</svg>`,
  );
  return lines.join("\n");
}

export function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug.length > 0 ? slug : "roadmap";
}
