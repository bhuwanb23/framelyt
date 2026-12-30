"use client";

import { useEffect, useMemo, useState, type JSX } from "react";
import {
  CANVAS_TEMPLATES,
  getCanvasTemplate,
  type CanvasDocument,
  type CanvasElement,
} from "@onesource/shared";
import { instantiateCanvasFromTemplate } from "@/lib/api/canvas";
import { elementBounds, elementCenter } from "./canvas-elements";

/**
 * 3.6.7: diagram template gallery. Previews render from the same
 * pure builders the API instantiates (shared registry imported
 * directly), so what you see is byte-identical to what gets saved
 * as revision 1. Title is the only variable prompt in this stage.
 */
function TemplateGlyph({ element }: { element: CanvasElement }): JSX.Element {
  const b = elementBounds(element);
  const truncated = (text: string) => (text.length > 16 ? `${text.slice(0, 15)}…` : text);
  let label = "";
  switch (element.type) {
    case "node":
      label = element.content.label;
      break;
    case "shape":
      label = element.content.label ?? "";
      break;
    case "sticky":
      label = element.content.text;
      break;
    case "frame":
      label = element.content.title;
      break;
    case "product-card":
      label = element.content.snapshot.title;
      break;
    case "text":
      label = element.content.text.split("\n")[0] ?? "";
      break;
    case "image":
      label = "Image";
      break;
    default:
      label = "";
      break;
  }
  if (element.type === "text") {
    return (
      <text x={b.x} y={b.y + 14} fontSize={13} fill="var(--foreground)">
        {truncated(label)}
      </text>
    );
  }
  return (
    <g>
      <rect
        x={b.x}
        y={b.y}
        width={Math.max(b.width, 8)}
        height={Math.max(b.height, 8)}
        rx={6}
        fill="var(--background)"
        stroke="var(--border)"
        strokeWidth={1.5}
      />
      {label ? (
        <text
          x={b.x + Math.max(b.width, 8) / 2}
          y={b.y + Math.max(b.height, 8) / 2 + 4}
          fontSize={12}
          fill="var(--foreground)"
          textAnchor="middle"
        >
          {truncated(label)}
        </text>
      ) : null}
    </g>
  );
}

function TemplatePreview({ doc }: { doc: CanvasDocument }): JSX.Element {
  const byId = useMemo(() => new Map(doc.elements.map((el) => [el.id, el])), [doc]);
  const viewBox = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of doc.elements) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    if (!Number.isFinite(minX)) return "0 0 100 100";
    const pad = 24;
    return `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  }, [doc]);

  return (
    <svg
      viewBox={viewBox}
      className="h-28 w-full"
      role="img"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      {doc.connections.map((conn) => {
        const from = byId.get(conn.fromElementId);
        const to = byId.get(conn.toElementId);
        if (!from || !to) return null;
        const fc = elementCenter(from);
        const tc = elementCenter(to);
        return (
          <line
            key={conn.id}
            x1={fc.x}
            y1={fc.y}
            x2={tc.x}
            y2={tc.y}
            stroke="var(--muted)"
            strokeWidth={2}
          />
        );
      })}
      {doc.elements.map((el) => (
        <TemplateGlyph key={el.id} element={el} />
      ))}
    </svg>
  );
}

export function TemplateGallery({
  projectId,
  onCreated,
  onClose,
}: {
  projectId: string;
  onCreated: (dto: { artifactId: string; title: string }) => void;
  onClose: () => void;
}): JSX.Element {
  const docs = useMemo(() => new Map(CANVAS_TEMPLATES.map((t) => [t.id, t.build()])), []);
  const [selectedId, setSelectedId] = useState(CANVAS_TEMPLATES[0]!.id);
  const [title, setTitle] = useState(CANVAS_TEMPLATES[0]!.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = getCanvasTemplate(selectedId);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const dto = await instantiateCanvasFromTemplate(projectId, {
        templateId: selected.id,
        title: title.trim() || selected.title,
      });
      onCreated({ artifactId: dto.artifactId, title: dto.title });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create from template.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Canvas templates"
        className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded border shadow-xl"
        style={{ borderColor: "var(--border)", background: "var(--background)" }}
      >
        <div
          className="flex items-center justify-between border-b px-3 py-2"
          style={{ borderColor: "var(--border)" }}
        >
          <h2 className="text-sm font-semibold">Canvas templates</h2>
          <button
            type="button"
            aria-label="Close templates"
            className="rounded border px-2 py-1 text-xs"
            style={{ borderColor: "var(--border)" }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
          {CANVAS_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              aria-label={`Template ${template.title}`}
              aria-pressed={selectedId === template.id}
              className="rounded border p-2 text-left"
              style={{
                borderColor: selectedId === template.id ? "var(--primary)" : "var(--border)",
                background: selectedId === template.id ? "var(--muted)" : "transparent",
              }}
              onClick={() => {
                setSelectedId(template.id);
                setTitle(template.title);
              }}
            >
              <TemplatePreview doc={docs.get(template.id)!} />
              <span className="mt-1 block text-xs font-semibold">{template.title}</span>
              <span className="block text-[11px]" style={{ color: "var(--muted)" }}>
                {template.canvasType.replace(/_/g, " ")}
              </span>
            </button>
          ))}
        </div>
        <div className="border-t px-3 py-2" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            {selected?.description}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <label className="sr-only" htmlFor="template-canvas-title">
              Template canvas title
            </label>
            <input
              id="template-canvas-title"
              aria-label="Template canvas title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
              style={{ borderColor: "var(--border)", background: "var(--background)" }}
            />
            <button
              type="button"
              aria-label="Create from template"
              disabled={busy || !selected}
              className="rounded border px-3 py-1 text-sm disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
              onClick={() => void submit()}
            >
              {busy ? "Creating…" : "Create from template"}
            </button>
          </div>
          {error ? (
            <p role="alert" className="mt-1 text-xs text-error">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
