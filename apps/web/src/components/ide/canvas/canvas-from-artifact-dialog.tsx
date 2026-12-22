"use client";

import { useEffect, useState, type JSX } from "react";
import {
  canvasTypeSchema,
  type CanvasDto,
  type CanvasType,
  type FromArtifactPreviewDto,
} from "@onesource/shared";
import { createCanvas, fromArtifactPreview } from "@/lib/api/canvas";

/**
 * 3.6.14: document-to-diagram conversion dialog (opened from the
 * Document Studio toolbar). Preview shows the relationship
 * provenance breakdown; Create persists through the normal create
 * path so the diagram is validated like any other canvas.
 */
export function CanvasFromArtifactDialog({
  projectId,
  sourceArtifactId,
  onCreated,
  onClose,
}: {
  projectId: string;
  sourceArtifactId: string;
  onCreated: (dto: CanvasDto) => void;
  onClose: () => void;
}): JSX.Element {
  const [canvasType, setCanvasType] = useState<CanvasType>("DEPENDENCY_GRAPH");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FromArtifactPreviewDto | null>(null);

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
      const dto = await fromArtifactPreview(projectId, {
        sourceArtifactId,
        canvasType,
        title: title.trim() || undefined,
      });
      setPreview(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (busy || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const dto = await createCanvas(projectId, {
        title: preview.title,
        canvasType: preview.canvasType,
        rendererType: preview.rendererType,
        document: preview.document,
      });
      onCreated(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the diagram.");
    } finally {
      setBusy(false);
    }
  };

  const provenanceCount = (value: string) =>
    preview?.document.connections.filter((c) => c.provenance === value).length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-label="Convert document to diagram"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded border bg-background p-4 shadow-lg"
        style={{ borderColor: "var(--border)" }}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-sm font-semibold">Convert document to diagram</h2>
        <label className="mt-3 block text-xs text-muted-foreground" htmlFor="from-artifact-type">
          Diagram type
        </label>
        <select
          id="from-artifact-type"
          aria-label="Diagram type"
          value={canvasType}
          onChange={(event) => {
            setCanvasType(event.target.value as CanvasType);
            setPreview(null);
          }}
          className="mt-1 w-full rounded border px-2 py-1 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          {canvasTypeSchema.options
            .filter((option) => option !== "FREEFORM")
            .map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, " ")}
              </option>
            ))}
        </select>
        <input
          aria-label="Converted diagram title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Diagram title (optional)"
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
            <p>
              Preview: {preview.document.elements.length} nodes,{" "}
              {preview.document.connections.length} connections.
            </p>
            <p className="mt-1" aria-label="Relationship provenance">
              Relationships — Explicit (in document): {provenanceCount("EXPLICIT")} · Inferred:{" "}
              {provenanceCount("INFERRED")} · Missing: {provenanceCount("MISSING")}
            </p>
            {preview.assumptions.length > 0 ? (
              <p className="mt-1">Assumptions: {preview.assumptions.join(" ")}</p>
            ) : null}
            {preview.warnings.length > 0 ? (
              <p className="mt-1">⚠ {preview.warnings.join(" ")}</p>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            aria-label="Preview diagram conversion"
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
              aria-label="Create diagram from document"
              disabled={busy}
              onClick={() => void create()}
              className="rounded border px-3 py-1 text-sm font-semibold disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              Create diagram
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Close document conversion"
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
