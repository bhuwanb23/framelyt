"use client";

import { useEffect, useState, type JSX } from "react";
import type { CanvasExportFormat, CanvasRevisionSummary } from "@onesource/shared";
import { exportCanvas, listCanvasRevisions } from "@/lib/api/canvas";

/**
 * 3.6.18 export dialog: server renders SVG/PDF/JSON/Mermaid; PNG is
 * rasterized here from the server SVG (blob URL → Image → canvas).
 * Optional revision pin, selection-only scope, transparency (SVG/PDF).
 */

type ExportChoice = CanvasExportFormat | "PNG";

function downloadBase64(base64: string, filename: string, contentType: string): void {
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  const blob = new Blob([bytes], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadPng(svgBase64: string, filename: string): Promise<void> {
  const svgText = atob(svgBase64);
  const blob = new Blob([svgText], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not rasterize the SVG."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, img.naturalWidth || img.width);
    canvas.height = Math.max(1, img.naturalHeight || img.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas rasterization is unavailable in this browser.");
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!pngBlob) throw new Error("PNG encoding failed.");
    const pngUrl = URL.createObjectURL(pngBlob);
    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const FORMATS: { value: ExportChoice; label: string }[] = [
  { value: "SVG", label: "SVG (vector)" },
  { value: "PNG", label: "PNG (rasterized)" },
  { value: "PDF", label: "PDF" },
  { value: "JSON", label: "JSON (document)" },
  { value: "MERMAID", label: "Mermaid" },
];

export function CanvasExportDialog({
  canvasId,
  selectedIds,
  onClose,
}: {
  canvasId: string;
  selectedIds: string[];
  onClose: () => void;
}): JSX.Element {
  const [format, setFormat] = useState<ExportChoice>("SVG");
  const [revision, setRevision] = useState<string>("");
  const [revisions, setRevisions] = useState<CanvasRevisionSummary[]>([]);
  const [selectionOnly, setSelectionOnly] = useState(false);
  const [transparent, setTransparent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listCanvasRevisions(canvasId)
      .then((list) => {
        if (!cancelled) setRevisions(list);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load revisions.");
      });
    return () => {
      cancelled = true;
    };
  }, [canvasId]);

  const onExport = async () => {
    setBusy(true);
    setError(null);
    try {
      const serverFormat: CanvasExportFormat = format === "PNG" ? "SVG" : format;
      const result = await exportCanvas(canvasId, {
        format: serverFormat,
        revision: revision ? Number(revision) : undefined,
        elementIds: selectionOnly && selectedIds.length > 0 ? selectedIds : undefined,
        transparent: transparent || undefined,
      });
      if (format === "PNG") {
        await downloadPng(result.contentBase64, result.filename.replace(/\.svg$/, ".png"));
      } else {
        downloadBase64(result.contentBase64, result.filename, result.contentType);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.35)" }}
      role="dialog"
      aria-label="Export canvas"
    >
      <div className="w-80 rounded border bg-background p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Export canvas</h2>
          <button
            type="button"
            aria-label="Close export dialog"
            className="rounded border px-2 py-0.5 text-xs"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {error ? (
          <p role="alert" className="mt-2 text-xs text-error">
            {error}
          </p>
        ) : null}
        <fieldset className="mt-3">
          <legend className="text-xs font-semibold">Format</legend>
          <div className="mt-1 space-y-1">
            {FORMATS.map((option) => (
              <label key={option.value} className="flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="export-format"
                  value={option.value}
                  checked={format === option.value}
                  onChange={() => setFormat(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 block text-xs">
          Revision{" "}
          <select
            aria-label="Export revision"
            className="w-full rounded border bg-transparent px-1 py-1"
            value={revision}
            onChange={(e) => setRevision(e.target.value)}
          >
            <option value="">Current</option>
            {revisions.map((rev) => (
              <option key={rev.version} value={rev.version}>
                v{rev.version}
                {rev.label ? ` — ${rev.label}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-3 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={selectionOnly}
            disabled={selectedIds.length === 0}
            onChange={(e) => setSelectionOnly(e.target.checked)}
          />
          Selection only
          {selectedIds.length === 0 ? " (nothing selected)" : ` (${selectedIds.length})`}
        </label>
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={transparent}
            onChange={(e) => setTransparent(e.target.checked)}
          />
          Transparent background
        </label>
        <button
          type="button"
          className="mt-4 w-full rounded border bg-primary px-2 py-1.5 text-xs font-medium text-on-primary"
          disabled={busy}
          onClick={() => void onExport()}
        >
          {busy ? "Exporting…" : "Download"}
        </button>
      </div>
    </div>
  );
}
