"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import {
  emptyCanvasDocument,
  validateDiagram,
  type CanvasDocument,
  type DiagramLayoutMode,
} from "@onesource/shared";
import { duplicateCanvas, getCanvas, listCanvasComments, listCanvases } from "@/lib/api/canvas";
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
import { useCanvasActionEvents, useCanvasSearch } from "./use-canvas-ux";
import { useCanvasHistory, useCanvasSelectionActions, useCanvasSpawns } from "./use-canvas-actions";
import { useCanvasLoader } from "./use-canvas-loader";
import { createCanvasCollab } from "@/lib/realtime/canvas-collab";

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
  const {
    canvasId,
    title,
    canvasType,
    document,
    setDocument,
    revision,
    setRevision,
    loaded,
    loadError,
    viewMode,
    setViewMode,
  } = useCanvasLoader(artifactId, projectId);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [paletteOpen, setPaletteOpen] = useState(false);
  // 3.6.20 lean UX state.
  const [focusMode, setFocusMode] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [commentCount, setCommentCount] = useState(0);
  const sectionRef = useRef<HTMLElement | null>(null);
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

  // Stage 3.15.9: Yjs collaborative editing over the realtime gateway.
  // Local mutations publish per-element through applyChange; remote
  // updates replace the document from the shared maps.
  const collab = useMemo(() => createCanvasCollab(artifactId), [artifactId]);
  useEffect(() => () => collab.dispose(), [collab]);
  const collabHydratedRef = useRef(false);
  const [peerSelectedIds, setPeerSelectedIds] = useState<string[]>([]);

  const { undoStack, redoStack, undo, redo, recordSnapshot } = useCanvasHistory({
    docRef,
    setDocument,
    setDirty,
  });

  const applyChange = useCallback(
    (mutate: (doc: CanvasDocument) => void) => {
      recordSnapshot();
      // Compute synchronously from docRef (kept fresh every render): a
      // functional setState updater would run later during render,
      // which is too late to publish this mutation to collaborators.
      const next = structuredClone(docRef.current);
      mutate(next);
      docRef.current = next;
      setDocument(next);
      // 3.15.9: stream the mutation to collaborators (per-element diff).
      collab.publish(next);
      setDirty(true);
      setNotice(null);
    },
    [recordSnapshot, collab],
  );

  // Hydration: once the loader settles, prefer synced room content;
  // seed the room when we are the first opener (mirrors 3.15.8).
  useEffect(() => {
    if (!loaded || collabHydratedRef.current) return;
    collabHydratedRef.current = true;
    void (async () => {
      await collab.whenReady();
      if (collab.isSeeded()) {
        const remote = collab.toDocument();
        if (remote) {
          setDocument(remote);
          setDirty(true);
        }
      } else {
        await collab.seedIfEmpty(docRef.current);
      }
    })();
  }, [loaded, collab, setDocument]);

  // Remote updates (after hydration) flow straight into React state;
  // autosave persists them as the next revision snapshot.
  useEffect(() => {
    return collab.onRemote(() => {
      if (!collabHydratedRef.current) return;
      const remote = collab.toDocument();
      if (remote) {
        setDocument(remote);
        setDirty(true);
      }
    });
  }, [collab, setDocument]);

  // Selection awareness: publish ours, track peers' (amber rings).
  useEffect(() => {
    collab.setSelection(selectedIds);
  }, [collab, selectedIds]);
  useEffect(() => {
    const update = () => {
      setPeerSelectedIds(Object.values(collab.peerSelections()).flat());
    };
    update();
    return collab.onAwarenessChange(update);
  }, [collab]);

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

  // 3.6.16 badge: unresolved top-level comment count for the toolbar.
  useEffect(() => {
    if (!canvasId || !loaded) return;
    let cancelled = false;
    void listCanvasComments(canvasId)
      .then((list) => {
        if (!cancelled) setCommentCount(list.filter((c) => !c.resolvedAt).length);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canvasId, loaded, revision]);

  const search = useCanvasSearch(document, searchText, setSelectedIds);

  useCanvasActionEvents(artifactId, {
    "open-history": () => setDialog("history", true),
    "open-comments": () => setDialog("comments", true),
    "open-critique": () => setDialog("critique", true),
    "open-export": () => setDialog("export", true),
    "open-ai": () => setDialog("ai", true),
    "add-node": () => spawn("node"),
    layout: (detail) => {
      if (detail.layout) applyLayout(detail.layout as DiagramLayoutMode);
    },
    "toggle-focus": () => setFocusMode((on) => !on),
    "toggle-presentation": () => setPresentationMode((on) => !on),
  });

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

  const { onAlign, onDistribute, onZOrder } = useCanvasSelectionActions({
    applyChange,
    getDocument: () => docRef.current,
    selectedIds,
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
        <p role="alert" className="mt-2 text-sm text-error">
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
    <section
      ref={sectionRef}
      aria-label="Canvas studio"
      className="relative flex min-h-0 flex-1 flex-col"
    >
      <style>{`.canvas-element:focus-visible{outline:2px solid var(--primary);outline-offset:2px}`}</style>
      {presentationMode ? null : (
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
          onOpenHistory={canvasId ? () => setDialog("history", true) : undefined}
          onOpenComments={canvasId ? () => setDialog("comments", true) : undefined}
          commentCount={commentCount}
          onOpenCritique={canvasId ? () => setDialog("critique", true) : undefined}
          onOpenExport={canvasId ? () => setDialog("export", true) : undefined}
          focusMode={focusMode}
          onToggleFocus={() => setFocusMode((on) => !on)}
          presentationMode={presentationMode}
          onTogglePresent={() => {
            setPresentationMode((on) => {
              if (!on) void sectionRef.current?.requestFullscreen?.().catch(() => undefined);
              return !on;
            });
          }}
          searchText={searchText}
          onSearchChange={setSearchText}
          onSearchNext={search.next}
          searchMatchCount={search.matchCount}
        />
      )}
      <CanvasStudioStatus
        notice={notice}
        warnings={diagramWarnings}
        staleCount={staleLinks.length}
        brokenCount={brokenLinks.length}
        onReviewStale={() => setDialog("ai", true)}
      />
      {document.elements.length > 1500 ? (
        <p role="note" className="border-b px-3 py-1 text-xs" style={{ color: "var(--muted)" }}>
          Large canvas ({document.elements.length} elements): rendering and autosave may feel
          slower. Consider splitting it into linked canvases.
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {paletteOpen && !focusMode && !presentationMode ? (
          <aside
            aria-label="Elements palette panel"
            className="w-44 shrink-0 overflow-y-auto border-r border-outline-variant bg-surface-container-lowest"
          >
            <ElementsPalette onPlace={(spec) => spawnSpec(spec)} />
          </aside>
        ) : null}
        <div className="canvas-dot-grid flex min-w-0 flex-1">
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
              peerSelectedIds={peerSelectedIds}
              onSelect={setSelectedIds}
              onChange={applyChange}
              onUndo={undo}
              onRedo={redo}
              selectedConnectionId={selectedConnectionId}
              onSelectConnection={setSelectedConnectionId}
              onPlaceAt={(spec, world) => spawnSpec(spec, world)}
            />
          )}
        </div>
        {focusMode || presentationMode ? null : (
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
        )}
      </div>
      <CanvasSelectionBar
        visible={selectedIds.length > 0 && !presentationMode && !dialogs.ai}
        canDistribute={selectedIds.length >= 3}
        onAlign={onAlign}
        onDistribute={onDistribute}
        onZOrder={onZOrder}
        onAskAi={() => setDialog("ai", true)}
      />
      {presentationMode ? (
        <button
          type="button"
          aria-label="Exit presentation"
          className="absolute right-3 top-3 z-30 rounded-full border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-label-md text-on-surface shadow"
          onClick={() => {
            setPresentationMode(false);
            if (globalThis.document.fullscreenElement) void globalThis.document.exitFullscreen();
          }}
        >
          Exit presentation
        </button>
      ) : null}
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
        onOpenAiPanel={() => setDialog("ai", true)}
      />
    </section>
  );
}
