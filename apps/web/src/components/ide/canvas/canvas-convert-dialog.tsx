"use client";

import { useEffect, useMemo, useState, type JSX } from "react";
import {
  conversionKindsForCanvasType,
  SELECTION_CONVERSION_KINDS,
  type CanvasConversionKind,
  type ConvertCanvasPreviewDto,
} from "@onesource/shared";
import { convertCanvasApply, convertCanvasPreview } from "@/lib/api/canvas";

/**
 * 3.6.13: canvas-to-document conversion dialog. Kinds are filtered by
 * canvas type (registry in shared is the same one the API enforces);
 * the draft is previewed, then Confirm creates the document through
 * the convert/apply endpoint which stamps source provenance.
 */

function proseMirrorLines(content: string): string[] {
  let root: unknown;
  try {
    root = JSON.parse(content) as unknown;
  } catch {
    return [content.slice(0, 500)];
  }
  const lines: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (record["type"] === "text" && typeof record["text"] === "string") {
      lines.push(record["text"]);
      return;
    }
    if (Array.isArray(record["content"])) {
      const isBlock = ["heading", "paragraph", "listItem"].includes(String(record["type"] ?? ""));
      (record["content"] as unknown[]).forEach(walk);
      if (isBlock) lines.push("\n");
    }
  };
  walk(root);
  return lines
    .join("")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function CanvasConvertDialog({
  canvasId,
  canvasType,
  selectedIds,
  onCreated,
  onClose,
}: {
  canvasId: string;
  canvasType: string;
  selectedIds: string[];
  onCreated: (artifactId: string, title: string) => void;
  onClose: () => void;
}): JSX.Element {
  const kinds = useMemo(() => {
    const byKind = new Map(
      conversionKindsForCanvasType(canvasType).map((c) => [c.kind, c] as const),
    );
    for (const kind of SELECTION_CONVERSION_KINDS) {
      if (!byKind.has(kind)) {
        byKind.set(kind, {
          kind,
          title: "Research themes",
          description: "Turn a sticky-note cluster into research themes with supporting notes.",
          documentType: "RESEARCH_REPORT",
          sourceCanvasTypes: [],
          guidance: "",
        });
      }
    }
    return [...byKind.values()];
  }, [canvasType]);

  const [kind, setKind] = useState<CanvasConversionKind>(kinds[0]?.kind ?? "RESEARCH_THEMES");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ConvertCanvasPreviewDto | null>(null);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const runPreview = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const dto = await convertCanvasPreview(canvasId, {
        conversionKind: kind,
        elementIds: selectedIds.length > 0 ? selectedIds : undefined,
        title: title.trim() || undefined,
      });
      setPreview(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (busy || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const dto = await convertCanvasApply(canvasId, {
        title: preview.title,
        conversionKind: preview.conversionKind,
        documentType: preview.documentType,
        content: preview.content,
        sourceElementIds: preview.sourceElementIds,
      });
      onCreated(dto.artifactId, dto.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the document.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-label="Convert canvas to document"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded border bg-background p-4 shadow-lg"
        style={{ borderColor: "var(--border)" }}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-sm font-semibold">Convert to document</h2>
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          {selectedIds.length > 0
            ? `Converting the ${selectedIds.length} selected element(s).`
            : "Converting the whole canvas."}
        </p>
        <label className="mt-3 block text-xs text-muted-foreground" htmlFor="convert-kind">
          Conversion
        </label>
        <select
          id="convert-kind"
          aria-label="Conversion kind"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as CanvasConversionKind);
            setPreview(null);
          }}
          className="mt-1 w-full rounded border px-2 py-1 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          {kinds.map((definition) => (
            <option key={definition.kind} value={definition.kind}>
              {definition.title} — {definition.description}
            </option>
          ))}
        </select>
        <input
          aria-label="Converted document title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Document title (optional)"
          className="mt-2 w-full rounded border px-2 py-1 text-sm"
          style={{ borderColor: "var(--border)" }}
        />
        {error ? (
          <p role="alert" className="mt-2 text-xs text-red-600">
            {error}
          </p>
        ) : null}
        {preview ? (
          <div className="mt-3 rounded border p-3 text-xs" style={{ borderColor: "var(--border)" }}>
            <p className="font-semibold">{preview.title}</p>
            <div className="mt-1 space-y-0.5" aria-label="Conversion preview">
              {proseMirrorLines(preview.content)
                .slice(0, 20)
                .map((line, index) => (
                  <p key={index}>{line}</p>
                ))}
            </div>
            {preview.assumptions.length > 0 ? (
              <p className="mt-1">Assumptions: {preview.assumptions.join(" ")}</p>
            ) : null}
            <p className="mt-1" style={{ color: "var(--muted)" }}>
              Source: {preview.sourceElementIds.length} canvas element(s) will be recorded as
              provenance.
            </p>
          </div>
        ) : null}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            aria-label="Preview conversion"
            disabled={busy}
            onClick={() => void runPreview()}
            className="rounded border px-3 py-1 text-sm disabled:opacity-40"
            style={{ borderColor: "var(--border)" }}
          >
            {busy ? "Working…" : "Preview conversion"}
          </button>
          {preview ? (
            <button
              type="button"
              aria-label="Create converted document"
              disabled={busy}
              onClick={() => void apply()}
              className="rounded border px-3 py-1 text-sm font-semibold disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              Create document
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Close conversion"
            onClick={onClose}
            className="ml-auto rounded border px-3 py-1 text-sm"
            style={{ borderColor: "var(--border)" }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
