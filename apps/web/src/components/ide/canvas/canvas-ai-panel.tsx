"use client";

import { useEffect, useMemo, useState, type JSX } from "react";
import {
  describeVisualOperation,
  elementLabel,
  type AiEditPreviewDto,
  type CanvasDocument,
  type CanvasDto,
  type CanvasElement,
} from "@onesource/shared";
import { aiEditApply, aiEditPreview, aiRefreshPreview } from "@/lib/api/canvas";

/**
 * 3.6.9/3.6.10/3.6.12: AI edit panel. Prompt → operation preview →
 * explicit Apply. Selection (when non-empty) is attached as scoped
 * context and shown as chips; stale linked elements (3.6.12) can be
 * refreshed through the same preview/apply flow. Nothing applies
 * without confirm, and apply re-checks baseRevision server-side.
 */

const PRESETS = [
  "Add a cancellation flow",
  "Highlight the critical path",
  "Simplify this diagram",
  "Identify missing edge cases in this flow",
  "Group these steps by user role",
] as const;

export function CanvasAiPanel({
  canvasId,
  baseRevision,
  document,
  selected,
  selectedConnectionId,
  staleElementIds,
  seedPrompt,
  onApplied,
  onClose,
}: {
  canvasId: string;
  baseRevision: number;
  document: CanvasDocument;
  selected: CanvasElement[];
  selectedConnectionId: string | null;
  staleElementIds: string[];
  /** 3.6.19: critique "Draft fix" seeds the prompt (panel still previews). */
  seedPrompt?: string;
  onApplied: (dto: CanvasDto) => void;
  onClose: () => void;
}): JSX.Element {
  const [prompt, setPrompt] = useState("");
  useEffect(() => {
    if (seedPrompt) setPrompt(seedPrompt);
  }, [seedPrompt]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AiEditPreviewDto | null>(null);

  const labelById = useMemo(() => {
    const map = new Map(document.elements.map((el) => [el.id, elementLabel(el)] as const));
    return (id: string) => map.get(id) ?? id;
  }, [document]);

  const previewEdit = async () => {
    if (busy || !prompt.trim()) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const selection =
        selected.length > 0 || selectedConnectionId
          ? {
              elementIds: selected.map((el) => el.id),
              connectionIds: selectedConnectionId ? [selectedConnectionId] : [],
            }
          : undefined;
      const dto = await aiEditPreview(canvasId, {
        prompt: prompt.trim(),
        baseRevision,
        selection,
      });
      setPreview(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI preview failed. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const previewRefresh = async () => {
    if (busy || staleElementIds.length === 0) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const dto = await aiRefreshPreview(canvasId, {
        elementIds: staleElementIds,
        baseRevision,
      });
      setPreview(dto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh preview failed. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (busy || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const dto = await aiEditApply(canvasId, {
        baseRevision: preview.baseRevision,
        operations: preview.operations,
      });
      onApplied(dto);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} Reload the canvas before trying again.`
          : "Could not apply the AI changes.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-label="AI canvas editing"
      className="absolute right-2 top-2 z-20 w-80 rounded border bg-background p-3 shadow-lg"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">AI editing</h2>
        <button
          type="button"
          aria-label="Close AI panel"
          onClick={onClose}
          className="rounded border px-2 py-0.5 text-xs"
          style={{ borderColor: "var(--border)" }}
        >
          Close
        </button>
      </div>

      {selected.length > 0 || selectedConnectionId ? (
        <div className="mt-2" aria-label="Selection context">
          <p className="text-xs text-muted-foreground">Working on your selection:</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {selected.map((el) => (
              <span
                key={el.id}
                className="rounded px-1.5 py-0.5 text-xs"
                style={{ background: "var(--muted)", color: "var(--background)" }}
              >
                {elementLabel(el)}
              </span>
            ))}
            {selectedConnectionId ? (
              <span
                className="rounded px-1.5 py-0.5 text-xs"
                style={{ background: "var(--muted)", color: "var(--background)" }}
              >
                selected connection
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {staleElementIds.length > 0 ? (
        <div className="mt-2 rounded border p-2 text-xs" style={{ borderColor: "var(--border)" }}>
          <p>
            {staleElementIds.length} stale linked element{staleElementIds.length > 1 ? "s" : ""}{" "}
            changed in Product Brain.
          </p>
          <button
            type="button"
            aria-label="Preview stale correction"
            disabled={busy}
            onClick={() => void previewRefresh()}
            className="mt-1 rounded border px-2 py-1 text-xs disabled:opacity-40"
            style={{ borderColor: "var(--border)" }}
          >
            Preview correction
          </button>
        </div>
      ) : null}

      <label className="mt-3 block text-xs text-muted-foreground" htmlFor="canvas-ai-prompt">
        What should change?
      </label>
      <textarea
        id="canvas-ai-prompt"
        aria-label="AI edit prompt"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        placeholder="Add a cancellation flow"
        className="mt-1 w-full rounded border px-2 py-1 text-sm"
        style={{ borderColor: "var(--border)" }}
        rows={3}
      />
      <div className="mt-1 flex flex-wrap gap-1">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-label={`Preset: ${preset}`}
            onClick={() => setPrompt(preset)}
            className="rounded border px-1.5 py-0.5 text-xs"
            style={{ borderColor: "var(--border)" }}
          >
            {preset}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      ) : null}

      {preview ? (
        <div className="mt-3 rounded border p-2 text-xs" style={{ borderColor: "var(--border)" }}>
          <p className="font-semibold">Preview — nothing saved yet</p>
          {preview.summary ? <p className="mt-1">{preview.summary}</p> : null}
          <ul className="mt-1 list-disc pl-4" aria-label="Proposed operations">
            {preview.operations.map((op, index) => (
              <li key={index}>{describeVisualOperation(op, labelById)}</li>
            ))}
          </ul>
          {preview.assumptions.length > 0 ? (
            <p className="mt-1">Assumptions: {preview.assumptions.join(" ")}</p>
          ) : null}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              aria-label="Apply AI changes"
              disabled={busy}
              onClick={() => void apply()}
              className="rounded border px-2 py-1 font-semibold disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              {busy ? "Applying…" : "Apply changes"}
            </button>
            <button
              type="button"
              aria-label="Reject AI changes"
              onClick={() => setPreview(null)}
              className="rounded border px-2 py-1"
              style={{ borderColor: "var(--border)" }}
            >
              Reject
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          aria-label="Preview AI edit"
          disabled={busy || !prompt.trim()}
          onClick={() => void previewEdit()}
          className="mt-3 rounded border px-3 py-1 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
        >
          {busy ? "Working…" : "Preview edit"}
        </button>
      )}
    </aside>
  );
}
