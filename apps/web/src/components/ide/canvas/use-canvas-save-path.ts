"use client";

import { useCallback, useEffect, useRef } from "react";
import { validateCanvasDocument, type CanvasDocument } from "@onesource/shared";
import { saveCanvasRevision } from "@/lib/api/canvas";
import { ApiError } from "@/lib/api-client";

/**
 * 3.6.15 (extracted from canvas-studio) + 3.6.21 draft recovery:
 * shared save path for debounced autosave and the command palette's
 * canvas.save event. Validation mirrors the server rule set so an
 * invalid graph explains itself locally. Unsaved work is mirrored
 * to localStorage (`framelyt-canvas-draft-<canvasId>`) so a crashed
 * tab can recover it on next load; a successful save clears it.
 */

function draftKey(canvasId: string): string {
  return `framelyt-canvas-draft-${canvasId}`;
}

export function useCanvasSavePath({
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
  onRecoverDraft,
}: {
  canvasId: string | null;
  artifactId: string;
  document: CanvasDocument;
  dirty: boolean;
  loaded: boolean;
  conflict: boolean;
  revision: number;
  setRevision: (next: number) => void;
  setDirty: (next: boolean) => void;
  setConflict: (next: boolean) => void;
  setSaving: (next: boolean) => void;
  setNotice: (next: string | null) => void;
  onRecoverDraft?: (draft: CanvasDocument) => void;
}): { performSave: (snapshot: CanvasDocument) => Promise<void> } {
  const docRef = useRef(document);
  docRef.current = document;
  const revisionRef = useRef(revision);
  revisionRef.current = revision;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const savingRef = useRef(false);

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
        try {
          localStorage.removeItem(draftKey(canvasId));
        } catch {
          // Storage unavailable (private mode): autosave still works.
        }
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
    [canvasId, setRevision, setDirty, setConflict, setSaving, setNotice],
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

  // 3.6.21: mirror unsaved edits to localStorage for crash recovery.
  useEffect(() => {
    if (!canvasId || !loaded || !dirty) return;
    try {
      localStorage.setItem(
        draftKey(canvasId),
        JSON.stringify({ document, baseRevision: revisionRef.current }),
      );
    } catch {
      // Storage unavailable: recovery is best-effort only.
    }
  }, [canvasId, loaded, dirty, document]);

  // 3.6.21: offer a recovered draft once, right after the canvas loads.
  const recoveryCheckedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!canvasId || !loaded || !onRecoverDraft) return;
    if (recoveryCheckedRef.current === canvasId) return;
    recoveryCheckedRef.current = canvasId;
    try {
      const raw = localStorage.getItem(draftKey(canvasId));
      if (!raw) return;
      const parsed = JSON.parse(raw) as { document?: CanvasDocument };
      if (parsed.document && JSON.stringify(parsed.document) !== JSON.stringify(docRef.current)) {
        onRecoverDraft(parsed.document);
        setNotice("Recovered your unsaved draft from this browser. It will autosave shortly.");
      }
    } catch {
      // Corrupt draft: ignore it (the saved revision remains authoritative).
    }
  }, [canvasId, loaded, onRecoverDraft, setNotice]);

  return { performSave };
}
