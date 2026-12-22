"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { emptyCanvasDocument, type CanvasDocument } from "@onesource/shared";
import { getCanvas, listCanvases } from "@/lib/api/canvas";

/**
 * 3.6.15 (extracted from canvas-studio): resolves the canvas row
 * from its artifactId (editor tabs are artifact-based) via the
 * project canvas list, then loads the current document + revision.
 */

export interface CanvasLoaderState {
  canvasId: string | null;
  title: string;
  canvasType: string;
  document: CanvasDocument;
  setDocument: Dispatch<SetStateAction<CanvasDocument>>;
  revision: number;
  setRevision: Dispatch<SetStateAction<number>>;
  loaded: boolean;
  loadError: string | null;
  viewMode: "freeform" | "structured";
  setViewMode: Dispatch<SetStateAction<"freeform" | "structured">>;
}

export function useCanvasLoader(artifactId: string, projectId: string): CanvasLoaderState {
  const [canvasId, setCanvasId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [canvasType, setCanvasType] = useState("");
  const [document, setDocument] = useState<CanvasDocument>(emptyCanvasDocument());
  const [revision, setRevision] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"freeform" | "structured">("freeform");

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

  return {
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
  };
}
