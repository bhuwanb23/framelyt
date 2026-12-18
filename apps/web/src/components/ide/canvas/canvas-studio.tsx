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
import {
  duplicateCanvas,
  getCanvas,
  getCanvasLinks,
  listCanvases,
  saveCanvasRevision,
} from "@/lib/api/canvas";
import type { CanvasLinkDto } from "@onesource/shared";
import { ApiError } from "@/lib/api-client";
import { FreeformCanvas, type CanvasTool } from "./freeform-canvas";
import { StructuredDiagram } from "./structured-diagram";
import { CanvasInspector } from "./canvas-inspector";
import { CanvasToolbar } from "./canvas-toolbar";
import { ElementsPalette, type PaletteSpec } from "./elements-palette";
import { buildCanvasElement } from "./spawn-element";
import { TemplateGallery } from "./template-gallery";
import { CanvasAiGenerateDialog } from "./canvas-ai-generate-dialog";
import { CanvasAiPanel } from "./canvas-ai-panel";
import { CanvasConvertDialog } from "./canvas-convert-dialog";
import { useIde } from "@/features/ide/state/ide-context";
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [links, setLinks] = useState<CanvasLinkDto[]>([]);
  const ide = useIde();
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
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

  // 3.6.11/3.6.12: resolve Brain links on load and after each saved
  // revision so stale/broken badges track entity changes on reopen.
  useEffect(() => {
    if (!loaded || !canvasId) return;
    let cancelled = false;
    getCanvasLinks(canvasId)
      .then((rows) => {
        if (!cancelled) setLinks(rows);
      })
      .catch(() => {
        if (!cancelled) setLinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [loaded, canvasId, revision]);

  const handleAiApplied = useCallback(
    (dto: { document: CanvasDocument; currentRevision: number }) => {
      setDocument(dto.document);
      setRevision(dto.currentRevision);
      setDirty(false);
      setConflict(false);
      setAiOpen(false);
      setNotice(`AI changes saved as revision ${dto.currentRevision}`);
    },
    [],
  );

  const spawnSpec = useCallback(
    (spec: PaletteSpec, at?: { x: number; y: number }) => {
      const n = docRef.current.elements.length;
      const position = at ?? { x: 120 + (n % 5) * 40, y: 100 + (n % 4) * 40 };
      const id = crypto.randomUUID();
      const element = buildCanvasElement(spec, id, position, DEFAULT_ELEMENT_SIZES[spec.type]);
      applyChange((doc) => {
        doc.elements.push(element);
      });
      setSelectedIds([id]);
      setSelectedConnectionId(null);
      setTool("select");
    },
    [applyChange],
  );

  const spawn = useCallback((type: CanvasElement["type"]) => spawnSpec({ type }), [spawnSpec]);

  const applyLayout = (mode: DiagramLayoutMode) => {
    applyChange((doc) => {
      const laid = layoutDiagram(doc, mode);
      doc.elements = laid.elements;
    });
  };

  const diagramWarnings = viewMode === "structured" ? validateDiagram(document, canvasType) : [];

  const selected = document.elements.filter((el) => selectedIds.includes(el.id));
  const staleLinks = links.filter((link) => link.stale && !link.broken);
  const brokenLinks = links.filter((link) => link.broken);
  const selectedLink =
    selected.length === 1
      ? (links.find((link) => link.elementId === selected[0]!.id) ?? null)
      : null;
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
    <section aria-label="Canvas studio" className="relative flex min-h-0 flex-1 flex-col">
      <style>{`.canvas-element:focus-visible{outline:2px solid #2563eb;outline-offset:2px}`}</style>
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
        paletteOpen={paletteOpen}
        onTogglePalette={() => setPaletteOpen((open) => !open)}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenAi={canvasId ? () => setAiOpen((open) => !open) : undefined}
        onOpenConvert={canvasId ? () => setConvertOpen(true) : undefined}
        onOpenGenerate={() => setGenerateOpen(true)}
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
      {staleLinks.length > 0 || brokenLinks.length > 0 ? (
        <div
          aria-label="Stale links"
          className="border-b px-2 py-1 text-xs"
          style={{ borderColor: "var(--border)", color: "var(--muted)" }}
        >
          ⚠ {staleLinks.length} stale link{staleLinks.length === 1 ? "" : "s"}
          {brokenLinks.length > 0 ? `, ${brokenLinks.length} broken` : ""} — linked Product Brain
          entities changed.{" "}
          <button
            type="button"
            aria-label="Review stale links"
            onClick={() => setAiOpen(true)}
            className="rounded border px-1.5 py-0.5"
            style={{ borderColor: "var(--border)" }}
          >
            Review
          </button>
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {paletteOpen ? (
          <aside
            aria-label="Elements palette panel"
            className="w-44 shrink-0 overflow-y-auto border-r"
            style={{ borderColor: "var(--border)" }}
          >
            <ElementsPalette onPlace={(spec) => spawnSpec(spec)} />
          </aside>
        ) : null}
        {viewMode === "structured" ? (
          <StructuredDiagram
            document={document}
            selectedIds={selectedIds}
            onSelect={setSelectedIds}
            onChange={applyChange}
            onUndo={undo}
            onRedo={redo}
            selectedConnectionId={selectedConnectionId}
            onSelectConnection={setSelectedConnectionId}
            onPlaceAt={(spec, world) => spawnSpec(spec, world)}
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
            selectedConnectionId={selectedConnectionId}
            onSelectConnection={setSelectedConnectionId}
            onPlaceAt={(spec, world) => spawnSpec(spec, world)}
          />
        )}
        <CanvasInspector
          projectId={projectId}
          linkState={selectedLink}
          selected={selected}
          selectedIds={selectedIds}
          onChange={applyChange}
          onDeleteDone={() => setSelectedIds([])}
          selectedConnection={
            document.connections.find((c) => c.id === selectedConnectionId) ?? null
          }
          onChangeConnection={(connId, mutate) =>
            applyChange((doc) => {
              const target = doc.connections.find((c) => c.id === connId);
              if (target) mutate(target);
            })
          }
          onDeleteConnection={(connId) => {
            applyChange((doc) => {
              doc.connections = doc.connections.filter((c) => c.id !== connId);
            });
            setSelectedConnectionId(null);
          }}
        />
      </div>
      {templatesOpen ? (
        <TemplateGallery
          projectId={projectId}
          onCreated={(dto) => {
            ide.bumpDataVersion();
            ide.openTab({
              kind: "artifact",
              id: `artifact:${dto.artifactId}`,
              title: dto.title,
              projectId,
            });
          }}
          onClose={() => setTemplatesOpen(false)}
        />
      ) : null}
      {aiOpen && canvasId ? (
        <CanvasAiPanel
          canvasId={canvasId}
          baseRevision={revision}
          document={document}
          selected={selected}
          selectedConnectionId={selectedConnectionId}
          staleElementIds={staleLinks.map((link) => link.elementId)}
          onApplied={handleAiApplied}
          onClose={() => setAiOpen(false)}
        />
      ) : null}
      {convertOpen && canvasId ? (
        <CanvasConvertDialog
          canvasId={canvasId}
          canvasType={canvasType}
          selectedIds={selectedIds}
          onCreated={(createdArtifactId, createdTitle) => {
            setConvertOpen(false);
            ide.bumpDataVersion();
            ide.openTab({
              kind: "artifact",
              id: `artifact:${createdArtifactId}`,
              title: createdTitle,
              projectId,
            });
          }}
          onClose={() => setConvertOpen(false)}
        />
      ) : null}
      {generateOpen ? (
        <CanvasAiGenerateDialog
          projectId={projectId}
          onCreated={(dto) => {
            setGenerateOpen(false);
            ide.bumpDataVersion();
            ide.openTab({
              kind: "artifact",
              id: `artifact:${dto.artifactId}`,
              title: dto.title,
              projectId,
            });
          }}
          onClose={() => setGenerateOpen(false)}
        />
      ) : null}
    </section>
  );
}
