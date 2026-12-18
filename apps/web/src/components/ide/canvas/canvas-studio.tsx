"use client";

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  canvasDocumentSchema,
  emptyCanvasDocument,
  validateCanvasDocument,
  type CanvasDocument,
  type CanvasElement,
} from "@onesource/shared";
import { duplicateCanvas, getCanvas, listCanvases, saveCanvasRevision } from "@/lib/api/canvas";
import { ApiError } from "@/lib/api-client";
import { FreeformCanvas, type CanvasTool } from "./freeform-canvas";
import { DEFAULT_ELEMENT_SIZES } from "./canvas-elements";

/**
 * 3.6.3: Canvas Studio shell.
 *
 * Owns the document state both renderers edit (freeform now, structured
 * in 3.6.4), the undo/redo snapshot stacks, and debounced autosave with
 * optimistic `expectedRevision` handling: a 409 stops autosave with a
 * visible conflict notice instead of overwriting someone else's work.
 * Resolves the canvas row from its artifactId (editor tabs are
 * artifact-based) via the project canvas list.
 */
export function CanvasStudio({
  artifactId,
  projectId,
}: {
  artifactId: string;
  projectId: string;
}): JSX.Element {
  const [canvasId, setCanvasId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [canvasType, setCanvasType] = useState("");
  const [document, setDocument] = useState<CanvasDocument>(emptyCanvasDocument());
  const [revision, setRevision] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const docRef = useRef(document);
  docRef.current = document;
  const revisionRef = useRef(revision);
  revisionRef.current = revision;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const summaries = await listCanvases(projectId);
        const summary = summaries.find((s) => s.artifactId === artifactId);
        if (!summary) {
          if (!cancelled)
            setLoadError(
              "This artifact is not a canvas. Create one from the Explorer's Canvas section.",
            );
          return;
        }
        const dto = await getCanvas(summary.id);
        if (cancelled) return;
        setCanvasId(dto.id);
        setTitle(dto.title);
        setCanvasType(dto.canvasType);
        setDocument(dto.document);
        setRevision(dto.currentRevision);
        setLoaded(true);
      } catch {
        if (!cancelled)
          setLoadError("Could not load this canvas. Check your connection and reopen the tab.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [artifactId, projectId]);

  const applyChange = useCallback((mutate: (doc: CanvasDocument) => void) => {
    setUndoStack((stack) => [...stack.slice(-49), JSON.stringify(docRef.current)]);
    setRedoStack([]);
    setDocument((prev) => {
      const next = structuredClone(prev);
      mutate(next);
      return next;
    });
    setDirty(true);
    setNotice(null);
  }, []);

  const undo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1]!;
      setRedoStack((redo) => [...redo, JSON.stringify(docRef.current)]);
      const parsed = canvasDocumentSchema.safeParse(JSON.parse(previous) as unknown);
      if (parsed.success) {
        setDocument(parsed.data);
        setDirty(true);
      }
      return stack.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1]!;
      setUndoStack((undo) => [...undo, JSON.stringify(docRef.current)]);
      const parsed = canvasDocumentSchema.safeParse(JSON.parse(next) as unknown);
      if (parsed.success) {
        setDocument(parsed.data);
        setDirty(true);
      }
      return stack.slice(0, -1);
    });
  }, []);

  // Debounced autosave; validation mirrors the server rule set so an
  // invalid graph explains itself locally instead of bouncing off the API.
  useEffect(() => {
    if (!loaded || !dirty || conflict || !canvasId) return;
    const timer = setTimeout(async () => {
      const errors = validateCanvasDocument(document);
      if (errors.length > 0) {
        setNotice(`Not saved: ${errors[0]}`);
        return;
      }
      setSaving(true);
      try {
        const dto = await saveCanvasRevision(canvasId, {
          expectedRevision: revisionRef.current,
          document,
        });
        setRevision(dto.currentRevision);
        setDirty(false);
        setNotice(`Saved revision ${dto.currentRevision}`);
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setConflict(true);
          setNotice(
            "This canvas changed elsewhere. Reload the tab before editing again — your local edits are kept on screen, not saved over theirs.",
          );
        } else {
          setNotice("Autosave failed; your edits are kept locally. Retrying on the next change.");
        }
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [document, dirty, conflict, loaded, canvasId]);

  const spawn = useCallback(
    (type: CanvasElement["type"]) => {
      const n = docRef.current.elements.length;
      const position = { x: 120 + (n % 5) * 40, y: 100 + (n % 4) * 40 };
      const id = crypto.randomUUID();
      const base = { id, position, size: DEFAULT_ELEMENT_SIZES[type] };
      const element: CanvasElement =
        type === "sticky"
          ? { ...base, type, content: { text: "New note" } }
          : type === "text"
            ? { ...base, type, content: { text: "Text" } }
            : type === "shape"
              ? { ...base, type, content: { shape: "RECTANGLE", label: "Shape" } }
              : type === "frame"
                ? { ...base, type, content: { title: "Frame" } }
                : { ...base, type: "text", content: { text: "Text" } };
      applyChange((doc) => {
        doc.elements.push(element);
      });
      setSelectedIds([id]);
      setTool("select");
    },
    [applyChange],
  );

  const selected = document.elements.filter((el) => selectedIds.includes(el.id));
  const selectedOne = selected.length === 1 ? selected[0]! : null;

  const editableText = (el: CanvasElement): { value: string; set: (v: string) => void } | null => {
    if (el.type === "sticky" || el.type === "text") {
      return {
        value: el.content.text,
        set: (v) =>
          applyChange((doc) => {
            const target = doc.elements.find((e) => e.id === el.id);
            if (target && (target.type === "sticky" || target.type === "text"))
              target.content.text = v;
          }),
      };
    }
    if (el.type === "shape" || el.type === "node") {
      return {
        value: el.type === "shape" ? (el.content.label ?? "") : el.content.label,
        set: (v) =>
          applyChange((doc) => {
            const target = doc.elements.find((e) => e.id === el.id);
            if (target?.type === "shape") target.content.label = v;
            if (target?.type === "node") target.content.label = v;
          }),
      };
    }
    if (el.type === "frame") {
      return {
        value: el.content.title,
        set: (v) =>
          applyChange((doc) => {
            const target = doc.elements.find((e) => e.id === el.id);
            if (target?.type === "frame") target.content.title = v;
          }),
      };
    }
    return null;
  };

  if (loadError) {
    return (
      <div className="p-6" aria-label="Canvas studio">
        <h2 className="text-lg font-semibold">{title || "Canvas"}</h2>
        <p role="alert" className="mt-2 text-sm text-red-600">
          {loadError}
        </p>
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className="p-6" aria-label="Canvas studio">
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Loading canvas…
        </p>
      </div>
    );
  }

  const toolButton = (value: CanvasTool, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={tool === value}
      aria-label={label}
      className="rounded border px-2 py-1 text-xs"
      style={{
        borderColor: "var(--border)",
        fontWeight: tool === value ? 700 : 400,
        background: tool === value ? "var(--muted)" : "transparent",
      }}
      onClick={() => setTool(value)}
    >
      {label}
    </button>
  );

  return (
    <section aria-label="Canvas studio" className="flex min-h-0 flex-1 flex-col">
      <div
        className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5 text-xs"
        style={{ borderColor: "var(--border)" }}
      >
        <span className="mr-1 font-semibold">{title || "Canvas"}</span>
        <span
          className="rounded px-1.5 py-0.5"
          style={{ background: "var(--muted)", color: "var(--background)" }}
        >
          {canvasType.replace(/_/g, " ")}
        </span>
        {toolButton("select", "Select")}
        {toolButton("draw", "Draw")}
        {toolButton("connect", "Connect")}
        <span className="mx-1" style={{ color: "var(--border)" }}>
          |
        </span>
        <button
          type="button"
          aria-label="Add sticky note"
          className="rounded border px-2 py-1"
          style={{ borderColor: "var(--border)" }}
          onClick={() => spawn("sticky")}
        >
          Sticky
        </button>
        <button
          type="button"
          aria-label="Add text"
          className="rounded border px-2 py-1"
          style={{ borderColor: "var(--border)" }}
          onClick={() => spawn("text")}
        >
          Text
        </button>
        <button
          type="button"
          aria-label="Add shape"
          className="rounded border px-2 py-1"
          style={{ borderColor: "var(--border)" }}
          onClick={() => spawn("shape")}
        >
          Shape
        </button>
        <button
          type="button"
          aria-label="Add frame"
          className="rounded border px-2 py-1"
          style={{ borderColor: "var(--border)" }}
          onClick={() => spawn("frame")}
        >
          Frame
        </button>
        <span className="mx-1" style={{ color: "var(--border)" }}>
          |
        </span>
        <button
          type="button"
          aria-label="Undo"
          disabled={undoStack.length === 0}
          className="rounded border px-2 py-1 disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
          onClick={undo}
        >
          Undo
        </button>
        <button
          type="button"
          aria-label="Redo"
          disabled={redoStack.length === 0}
          className="rounded border px-2 py-1 disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
          onClick={redo}
        >
          Redo
        </button>
        {canvasId ? (
          <button
            type="button"
            aria-label="Duplicate canvas"
            className="rounded border px-2 py-1"
            style={{ borderColor: "var(--border)" }}
            onClick={() => {
              void duplicateCanvas(canvasId)
                .then((dto) =>
                  setNotice(
                    `Duplicated as “${dto.title}”. Open it from the Explorer Canvas section.`,
                  ),
                )
                .catch(() => setNotice("Could not duplicate this canvas."));
            }}
          >
            Duplicate
          </button>
        ) : null}
        <span role="status" className="ml-auto" style={{ color: "var(--muted)" }}>
          {conflict
            ? "Conflict — reload needed"
            : saving
              ? "Saving…"
              : dirty
                ? "Unsaved changes"
                : `Saved revision ${revision}`}
        </span>
      </div>
      {notice ? (
        <p
          className="border-b px-2 py-1 text-xs"
          role="status"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          {notice}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <FreeformCanvas
          document={document}
          tool={tool}
          selectedIds={selectedIds}
          onSelect={setSelectedIds}
          onChange={applyChange}
          onUndo={undo}
          onRedo={redo}
        />
        {selected.length > 0 ? (
          <aside
            aria-label="Element inspector"
            className="w-56 shrink-0 overflow-y-auto border-l p-2 text-xs"
            style={{ borderColor: "var(--border)" }}
          >
            <h3 className="font-semibold">
              {selected.length === 1 ? "Element" : `${selected.length} elements selected`}
            </h3>
            {selectedOne ? (
              <>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  {selectedOne.type} · x {Math.round(selectedOne.position.x)}, y{" "}
                  {Math.round(selectedOne.position.y)}
                </p>
                {(() => {
                  const ed = editableText(selectedOne);
                  if (!ed) return null;
                  return (
                    <label className="mt-2 block">
                      Content
                      <textarea
                        aria-label="Element content"
                        className="mt-1 w-full rounded border bg-transparent p-1"
                        style={{ borderColor: "var(--border)" }}
                        rows={4}
                        value={ed.value}
                        onChange={(e) => ed.set(e.target.value)}
                      />
                    </label>
                  );
                })()}
              </>
            ) : null}
            <button
              type="button"
              aria-label="Delete selected"
              className="mt-2 rounded border px-2 py-1 text-red-600"
              style={{ borderColor: "var(--border)" }}
              onClick={() => {
                const ids = new Set(selectedIds);
                applyChange((doc) => {
                  doc.elements = doc.elements.filter((el) => !ids.has(el.id));
                  doc.connections = doc.connections.filter(
                    (c) => !ids.has(c.fromElementId) && !ids.has(c.toElementId),
                  );
                });
                setSelectedIds([]);
              }}
            >
              Delete
            </button>
          </aside>
        ) : null}
      </div>
    </section>
  );
}
