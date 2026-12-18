"use client";

import { useEffect, useState, type JSX } from "react";
import {
  canvasTypeSchema,
  type CanvasDto,
  type CanvasType,
  type GenerateDiagramPreviewDto,
} from "@onesource/shared";
import { createCanvas, generateCanvasPreview } from "@/lib/api/canvas";

/**
 * 3.6.8: prompt-to-diagram dialog. Generation is preview-first: the
 * API returns a validated document + assumptions and nothing is
 * persisted until Create sends it through the normal create path.
 */
export function CanvasAiGenerateDialog({
  projectId,
  onCreated,
  onClose,
}: {
  projectId: string;
  onCreated: (dto: CanvasDto) => void;
  onClose: () => void;
}): JSX.Element {
  const [prompt, setPrompt] = useState("");
  const [canvasType, setCanvasType] = useState<CanvasType>("USER_FLOW");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<GenerateDiagramPreviewDto | null>(null);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const generate = async () => {
    if (busy || !prompt.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const dto = await generateCanvasPreview(projectId, {
        prompt: prompt.trim(),
        canvasType,
        title: title.trim() || undefined,
      });
      setPreview(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed. Nothing was saved.");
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

  const nodeCount = preview?.document.elements.filter((el) => el.type === "node").length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-label="Generate diagram with AI"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded border bg-background p-4 shadow-lg"
        style={{ borderColor: "var(--border)" }}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-sm font-semibold">Generate diagram with AI</h2>
        <label className="mt-3 block text-xs text-muted-foreground" htmlFor="ai-gen-prompt">
          Describe the diagram
        </label>
        <textarea
          id="ai-gen-prompt"
          aria-label="Diagram prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Create a user flow for booking a doctor appointment."
          className="mt-1 w-full rounded border px-2 py-1 text-sm"
          style={{ borderColor: "var(--border)" }}
          rows={3}
        />
        <div className="mt-2 flex gap-2">
          <label className="text-xs text-muted-foreground" htmlFor="ai-gen-type">
            Diagram type
          </label>
          <select
            id="ai-gen-type"
            aria-label="Diagram type"
            value={canvasType}
            onChange={(event) => setCanvasType(event.target.value as CanvasType)}
            className="rounded border px-2 py-1 text-sm"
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
            aria-label="Generated canvas title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Title (optional)"
            className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
            style={{ borderColor: "var(--border)" }}
          />
        </div>
        {error ? (
          <p role="alert" className="mt-2 text-xs text-red-600">
            {error}
          </p>
        ) : null}
        {preview ? (
          <div className="mt-3 rounded border p-3 text-xs" style={{ borderColor: "var(--border)" }}>
            <p>
              Preview: {nodeCount} nodes, {preview.document.connections.length} connections (
              {preview.canvasType.replace(/_/g, " ")}).
            </p>
            {preview.assumptions.length > 0 ? (
              <div className="mt-2" aria-label="Generation assumptions">
                <p className="font-semibold">Assumptions</p>
                <ul className="list-disc pl-4">
                  {preview.assumptions.map((assumption) => (
                    <li key={assumption}>{assumption}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {preview.warnings.length > 0 ? (
              <p className="mt-2" aria-label="Generation warnings">
                ⚠ {preview.warnings.join(" ")}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            aria-label="Generate preview"
            disabled={busy || !prompt.trim()}
            onClick={() => void generate()}
            className="rounded border px-3 py-1 text-sm disabled:opacity-40"
            style={{ borderColor: "var(--border)" }}
          >
            {busy ? "Working…" : "Generate preview"}
          </button>
          {preview ? (
            <button
              type="button"
              aria-label="Create generated diagram"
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
            aria-label="Close AI generation"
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
