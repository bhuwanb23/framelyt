"use client";

import { useState, type JSX } from "react";
import { canvasTypeSchema, type CanvasType } from "@onesource/shared";
import { createCanvas } from "@/lib/api/canvas";
import { TemplateGallery } from "@/components/ide/canvas/template-gallery";
import { CanvasAiGenerateDialog } from "@/components/ide/canvas/canvas-ai-generate-dialog";

/**
 * 3.6.5: Explorer "New canvas" / "New diagram" actions beside
 * "New document". Opens a small form (title + canvas-type picker);
 * creation goes through the validated 3.6.2 endpoint and the parent
 * explorer opens the returned artifact in a tab. Diagram templates
 * (3.6.7) plug into this same form's type picker later.
 */
export function CanvasCreateMenu({
  projectId,
  onCreated,
  onError,
}: {
  projectId: string;
  onCreated: (dto: { artifactId: string; title: string }) => void;
  onError: (message: string) => void;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [canvasType, setCanvasType] = useState<CanvasType>("FREEFORM");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  const openForm = (preset: CanvasType) => {
    setCanvasType(preset);
    setTitle("");
    setOpen(true);
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const dto = await createCanvas(projectId, {
        title: title.trim() || `Untitled ${canvasType.replace(/_/g, " ")}`,
        canvasType,
      });
      setOpen(false);
      setTitle("");
      onCreated({ artifactId: dto.artifactId, title: dto.title });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Create canvas failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => openForm("FREEFORM")}
          className="shrink-0 rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
        >
          New canvas
        </button>
        <button
          type="button"
          onClick={() => openForm("FLOWCHART")}
          className="shrink-0 rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
        >
          New diagram
        </button>
        <button
          type="button"
          aria-label="From template"
          onClick={() => setGalleryOpen(true)}
          className="shrink-0 rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
        >
          From template
        </button>
        <button
          type="button"
          aria-label="Generate with AI"
          onClick={() => setGenerateOpen(true)}
          className="shrink-0 rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
        >
          Generate with AI
        </button>
      </div>
      {open ? (
        <form
          aria-label="New canvas form"
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="sr-only" htmlFor="explorer-new-canvas-title">
            Canvas title
          </label>
          <input
            id="explorer-new-canvas-title"
            aria-label="New canvas title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Canvas title"
            className="w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
          />
          <label className="sr-only" htmlFor="explorer-new-canvas-type">
            New canvas type
          </label>
          <select
            id="explorer-new-canvas-type"
            aria-label="New canvas type"
            value={canvasType}
            onChange={(event) => setCanvasType(event.target.value as CanvasType)}
            className="w-full rounded-lg border border-outline-variant px-2 py-1 text-sm"
          >
            {canvasTypeSchema.options.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              aria-label="Create canvas"
              className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-900"
            >
              {busy ? "Creating…" : "Create"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-outline-variant px-2 py-1 text-sm hover:bg-surface-container"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {galleryOpen ? (
        <TemplateGallery
          projectId={projectId}
          onCreated={(dto) => onCreated(dto)}
          onClose={() => setGalleryOpen(false)}
        />
      ) : null}
      {generateOpen ? (
        <CanvasAiGenerateDialog
          projectId={projectId}
          onCreated={(dto) => {
            setGenerateOpen(false);
            onCreated(dto);
          }}
          onClose={() => setGenerateOpen(false)}
        />
      ) : null}
    </div>
  );
}
