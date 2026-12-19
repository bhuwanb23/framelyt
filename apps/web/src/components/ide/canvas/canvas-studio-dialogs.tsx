"use client";

import type { JSX } from "react";
import type { CanvasDocument, CanvasElement } from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { TemplateGallery } from "./template-gallery";
import { CanvasAiGenerateDialog } from "./canvas-ai-generate-dialog";
import { CanvasAiPanel } from "./canvas-ai-panel";
import { CanvasConvertDialog } from "./canvas-convert-dialog";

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
}): JSX.Element {
  const ide = useIde();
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
    </>
  );
}
