"use client";

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  emptyCanvasDocument,
  validateCanvasDocument,
  validateDiagram,
  type CanvasDocument,
} from "@onesource/shared";
import { duplicateCanvas, getCanvas, listCanvases, saveCanvasRevision } from "@/lib/api/canvas";
import { ApiError } from "@/lib/api-client";
import { FreeformCanvas, type CanvasTool } from "./freeform-canvas";
import { StructuredDiagram } from "./structured-diagram";
import { CanvasInspector } from "./canvas-inspector";
import { CanvasToolbar } from "./canvas-toolbar";
import { ElementsPalette, type PaletteSpec } from "./elements-palette";
import { CanvasStudioStatus } from "./canvas-studio-status";
import { CanvasStudioDialogs, type CanvasStudioDialogState } from "./canvas-studio-dialogs";
import { useCanvasLinks } from "./use-canvas-links";
import { useCanvasSavePath } from "./use-canvas-save-path";
import { CanvasSelectionBar } from "./canvas-selection-bar";
import { alignedPositions, distributedPositions, elementLabel } from "@onesource/shared";
import { useCanvasHistory, useCanvasSpawns } from "./use-canvas-actions";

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
  const [dialogs, setDialogs] = useState<CanvasStudioDialogState>({
    templates: false,
    ai: false,
    convert: false,
    generate: false,
    history: false,
    comments: false,
    critique: false,
    export: false,
  });
  const setDialog = (which: keyof CanvasStudioDialogState, open: boolean) =>
    setDialogs((d) => ({ ...d, [which]: open }));
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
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

  const { undoStack, redoStack, undo, redo, recordSnapshot } = useCanvasHistory({
    docRef,
    setDocument,
    setDirty,
  });

  const applyChange = useCallback(
    (mutate: (doc: CanvasDocument) => void) => {
      recordSnapshot();
      setDocument((prev) => {
        const next = structuredClone(prev);
        mutate(next);
        return next;
      });
      setDirty(true);
      setNotice(null);
    },
    [recordSnapshot],
  );

  // 3.6.15: save path extracted (autosave + palette save + draft
  // recovery) so lifecycle features fit the line budget.
  useCanvasSavePath({
    canvasId,
    artifactId,
    document,
    dirty,
    loaded,
    conflict,
    revision,
    setRevision,
    setDirty,
    setConflict,
    setSaving,
    setNotice,
    onRecoverDraft: (draft) => {
      setDocument(draft);
      setDirty(true);
    },
  });

  const links = useCanvasLinks(canvasId, loaded, revision);

  const handleAiApplied = useCallback(
    (dto: { document: CanvasDocument; currentRevision: number }) => {
      setDocument(dto.document);
      setRevision(dto.currentRevision);
      setDirty(false);
      setConflict(false);
      setDialog("ai", false);
      setNotice(`AI changes saved as revision ${dto.currentRevision}`);
    },
    [],
  );

  const { spawnSpec, spawn, applyLayout } = useCanvasSpawns({
    applyChange,
    getDocument: () => docRef.current,
    setSelectedIds,
    setSelectedConnectionId,
    setTool,
  });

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
        onOpenTemplates={() => setDialog("templates", true)}
        onOpenAi={canvasId ? () => setDialogs((d) => ({ ...d, ai: !d.ai })) : undefined}
        onOpenConvert={canvasId ? () => setDialog("convert", true) : undefined}
        onOpenGenerate={() => setDialog("generate", true)}
      />
      <CanvasStudioStatus
        notice={notice}
        warnings={diagramWarnings}
        staleCount={staleLinks.length}
        brokenCount={brokenLinks.length}
        onReviewStale={() => setDialog("ai", true)}
      />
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
      <CanvasStudioDialogs
        open={dialogs}
        onClose={(which) => setDialog(which, false)}
        projectId={projectId}
        canvasId={canvasId}
        canvasType={canvasType}
        revision={revision}
        document={document}
        selected={selected}
        selectedIds={selectedIds}
        selectedConnectionId={selectedConnectionId}
        staleElementIds={staleLinks.map((link) => link.elementId)}
        onAiApplied={handleAiApplied}
      />
    </section>
  );
}
