"use client";

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  canvasDocumentSchema,
  emptyCanvasDocument,
  layoutDiagram,
  validateCanvasDocument,
  validateDiagram,
  type CanvasDocument,
  type CanvasElement,
  type DiagramLayoutMode,
} from "@onesource/shared";
import { duplicateCanvas, getCanvas, listCanvases, saveCanvasRevision } from "@/lib/api/canvas";
import { ApiError } from "@/lib/api-client";
import { FreeformCanvas, type CanvasTool } from "./freeform-canvas";
import { StructuredDiagram } from "./structured-diagram";
import { CanvasInspector } from "./canvas-inspector";
import { CanvasToolbar } from "./canvas-toolbar";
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
  const [viewMode, setViewMode] = useState<"freeform" | "structured">("freeform");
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
        setViewMode(dto.rendererType === "STRUCTURED_SVG" ? "structured" : "freeform");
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

  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const savingRef = useRef(false);

  // Shared save path: debounced autosave and the command palette's
  // canvas.save (3.6.5, via the framelyt:canvas-save event) flush
  // through here. Validation mirrors the server rule set so an
  // invalid graph explains itself locally instead of bouncing off
  // the API. A change landing mid-flight keeps dirty set (the
  // snapshot comparison) so the effect saves it as the next revision.
  const performSave = useCallback(
    async (snapshot: CanvasDocument) => {
      if (!canvasId || savingRef.current || !dirtyRef.current) return;
      const errors = validateCanvasDocument(snapshot);
      if (errors.length > 0) {
        setNotice(`Not saved: ${errors[0]}`);
        return;
      }
      const snapshotJson = JSON.stringify(snapshot);
      savingRef.current = true;
      setSaving(true);
      try {
        const dto = await saveCanvasRevision(canvasId, {
          expectedRevision: revisionRef.current,
          document: snapshot,
        });
        setRevision(dto.currentRevision);
        if (JSON.stringify(docRef.current) === snapshotJson) setDirty(false);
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
        savingRef.current = false;
        setSaving(false);
      }
    },
    [canvasId],
  );

  useEffect(() => {
    if (!loaded || !dirty || conflict || !canvasId) return;
    const timer = setTimeout(() => {
      void performSave(document);
    }, 1200);
    return () => clearTimeout(timer);
  }, [document, dirty, conflict, loaded, canvasId, performSave]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ artifactId?: string }>).detail;
      if (detail?.artifactId && detail.artifactId !== artifactId) return;
      void performSave(docRef.current);
    };
    window.addEventListener("framelyt:canvas-save", handler);
    return () => window.removeEventListener("framelyt:canvas-save", handler);
  }, [artifactId, performSave]);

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
              : type === "node"
                ? {
                    ...base,
                    type,
                    content: {
                      label: "Node",
                      nodeKind: "PROCESS" as const,
                      ports: [
                        { id: "in", side: "LEFT" as const },
                        { id: "out", side: "RIGHT" as const },
                      ],
                    },
                  }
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

  const applyLayout = (mode: DiagramLayoutMode) => {
    applyChange((doc) => {
      const laid = layoutDiagram(doc, mode);
      doc.elements = laid.elements;
    });
  };

  const diagramWarnings = viewMode === "structured" ? validateDiagram(document, canvasType) : [];

  const selected = document.elements.filter((el) => selectedIds.includes(el.id));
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

  const statusText = conflict
    ? "Conflict — reload needed"
    : saving
      ? "Saving…"
      : dirty
        ? "Unsaved changes"
        : `Saved revision ${revision}`;
  const handleDuplicate = canvasId
    ? () => {
        void duplicateCanvas(canvasId)
          .then((dto) =>
            setNotice(`Duplicated as “${dto.title}”. Open it from the Explorer Canvas section.`),
          )
          .catch(() => setNotice("Could not duplicate this canvas."));
      }
    : null;

  return (
    <section aria-label="Canvas studio" className="flex min-h-0 flex-1 flex-col">
      <CanvasToolbar
        title={title}
        canvasType={canvasType}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        tool={tool}
        onToolChange={setTool}
        onSpawn={spawn}
        onLayout={applyLayout}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={undo}
        onRedo={redo}
        onDuplicate={handleDuplicate}
        statusText={statusText}
      />
      {notice ? (
        <p
          className="border-b px-2 py-1 text-xs"
          role="status"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          {notice}
        </p>
      ) : null}
      {viewMode === "structured" && diagramWarnings.length > 0 ? (
        <div
          aria-label="Diagram warnings"
          className="border-b px-2 py-1 text-xs"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          ⚠ {diagramWarnings.length} diagram warning{diagramWarnings.length > 1 ? "s" : ""}:{" "}
          {diagramWarnings.join(" ")}
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {viewMode === "structured" ? (
          <StructuredDiagram
            document={document}
            selectedIds={selectedIds}
            onSelect={setSelectedIds}
            onChange={applyChange}
            onUndo={undo}
            onRedo={redo}
          />
        ) : (
          <FreeformCanvas
            document={document}
            tool={tool}
            selectedIds={selectedIds}
            onSelect={setSelectedIds}
            onChange={applyChange}
            onUndo={undo}
            onRedo={redo}
          />
        )}
        <CanvasInspector
          selected={selected}
          selectedIds={selectedIds}
          onChange={applyChange}
          onDeleteDone={() => setSelectedIds([])}
        />
      </div>
    </section>
  );
}
