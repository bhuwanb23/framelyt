"use client";

import { useState, type JSX } from "react";
import type { CanvasDocument, CanvasElement } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { TemplateGallery } from "./template-gallery";
import { CanvasAiGenerateDialog } from "./canvas-ai-generate-dialog";
import { CanvasAiPanel } from "./canvas-ai-panel";
import { CanvasConvertDialog } from "./canvas-convert-dialog";
import { CanvasHistoryPanel } from "./canvas-history-panel";
import { CanvasCommentsPanel } from "./canvas-comments-panel";
import { CanvasCritiquePanel } from "./canvas-critique-panel";
import { CanvasExportDialog } from "./canvas-export-dialog";

/**
 * 3.6.8–3.6.14 (extracted from canvas-studio): conditionally mounted
 * studio overlays — template gallery, AI generate dialog, AI edit
 * panel, and conversion dialog. Creation handlers share the
 * bump-data-version + open-tab plumbing.
 */
export interface CanvasStudioDialogState {
  templates: boolean;
  ai: boolean;
  convert: boolean;
  generate: boolean;
  // 3.6.15–3.6.19 lifecycle overlays.
  history: boolean;
  comments: boolean;
  critique: boolean;
  export: boolean;
}

export function CanvasStudioDialogs({
  open,
  onClose,
  projectId,
  canvasId,
  canvasType,
  revision,
  document,
  selected,
  selectedIds,
  selectedConnectionId,
  staleElementIds,
  onAiApplied,
  onOpenAiPanel,
}: {
  open: CanvasStudioDialogState;
  onClose: (which: keyof CanvasStudioDialogState) => void;
  projectId: string;
  canvasId: string | null;
  canvasType: string;
  revision: number;
  document: CanvasDocument;
  selected: CanvasElement[];
  selectedIds: string[];
  selectedConnectionId: string | null;
  staleElementIds: string[];
  onAiApplied: (dto: { document: CanvasDocument; currentRevision: number }) => void;
  /** 3.6.19: critique Draft-fix opens the AI panel (studio owns dialog state). */
  onOpenAiPanel?: () => void;
}): JSX.Element {
  const ide = useIde();
  // 3.6.19: critique "Draft fix" seeds the AI panel and opens it.
  const [aiSeed, setAiSeed] = useState<string | undefined>(undefined);
  const openCreated = (artifactId: string, title: string) => {
    ide.bumpDataVersion();
    ide.openTab({ kind: "artifact", id: `artifact:${artifactId}`, title, projectId });
  };

  return (
    <>
      {open.templates ? (
        <TemplateGallery
          projectId={projectId}
          onCreated={(dto) => openCreated(dto.artifactId, dto.title)}
          onClose={() => onClose("templates")}
        />
      ) : null}
      {open.ai && canvasId ? (
        <CanvasAiPanel
          canvasId={canvasId}
          baseRevision={revision}
          document={document}
          selected={selected}
          selectedConnectionId={selectedConnectionId}
          staleElementIds={staleElementIds}
          seedPrompt={aiSeed}
          onApplied={onAiApplied}
          onClose={() => onClose("ai")}
        />
      ) : null}
      {open.convert && canvasId ? (
        <CanvasConvertDialog
          canvasId={canvasId}
          canvasType={canvasType}
          selectedIds={selectedIds}
          onCreated={(artifactId, title) => {
            onClose("convert");
            openCreated(artifactId, title);
          }}
          onClose={() => onClose("convert")}
        />
      ) : null}
      {open.generate ? (
        <CanvasAiGenerateDialog
          projectId={projectId}
          onCreated={(dto) => {
            onClose("generate");
            openCreated(dto.artifactId, dto.title);
          }}
          onClose={() => onClose("generate")}
        />
      ) : null}
      {open.history && canvasId ? (
        <CanvasHistoryPanel
          canvasId={canvasId}
          projectId={projectId}
          currentRevision={revision}
          onApplied={onAiApplied}
          onOpenCanvas={(artifactId, title) => {
            onClose("history");
            openCreated(artifactId, title);
          }}
          onClose={() => onClose("history")}
        />
      ) : null}
      {open.comments && canvasId ? (
        <CanvasCommentsPanel
          canvasId={canvasId}
          document={document}
          selectedIds={selectedIds}
          onClose={() => onClose("comments")}
        />
      ) : null}
      {open.critique && canvasId ? (
        <CanvasCritiquePanel
          canvasId={canvasId}
          onDraftFix={(seed) => {
            setAiSeed(seed);
            onClose("critique");
            onOpenAiPanel?.();
          }}
          onClose={() => onClose("critique")}
        />
      ) : null}
      {open.export && canvasId ? (
        <CanvasExportDialog
          canvasId={canvasId}
          selectedIds={selectedIds}
          onClose={() => onClose("export")}
        />
      ) : null}
    </>
  );
}
