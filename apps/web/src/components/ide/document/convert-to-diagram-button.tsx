"use client";

import { useState, type JSX } from "react";
import { useIde } from "@/features/ide/state/ide-context";
import { CanvasFromArtifactDialog } from "@/components/ide/canvas/canvas-from-artifact-dialog";

/**
 * 3.6.14: "Convert to diagram" entry in the Document Studio toolbar
 * row. Self-contained (button + dialog state) so the large legacy
 * document-editor only gains a one-line render. The project id is
 * read lazily because the editor resolves it during load.
 */
export function ConvertToDiagramButton({
  artifactId,
  getProjectId,
}: {
  artifactId: string;
  getProjectId: () => string;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const ide = useIde();
  const projectId = getProjectId();
  if (!projectId) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Convert to diagram"
        onClick={() => setOpen(true)}
        className="mt-2 rounded-lg border border-outline-variant px-2 py-1 text-xs text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
      >
        Convert to diagram
      </button>
      {open ? (
        <CanvasFromArtifactDialog
          projectId={projectId}
          sourceArtifactId={artifactId}
          onCreated={(dto) => {
            setOpen(false);
            ide.bumpDataVersion();
            ide.openTab({
              kind: "artifact",
              id: `artifact:${dto.artifactId}`,
              title: dto.title,
              projectId,
            });
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
