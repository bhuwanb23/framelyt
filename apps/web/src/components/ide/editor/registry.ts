import type { ArtifactType } from "@onesource/shared";

/**
 * 3.1.4: editor registry. Artifact type -> editor kind.
 * All types use the generic text editor in this subphase. Later feature
 * stages register rich text, canvas, roadmap, and slide editors here.
 *
 * 3.4.1 extension contract (see
 * docs/03-architecture/document-studio-architecture.md): "document" is
 * selected when an artifact has a Document row (wired in 3.4.3),
 * regardless of the type-derived default below. Future editors add a
 * new EditorKind member + registry entry + renderTab branch; tabs,
 * session restore, and split view stay kind-agnostic.
 */
export type EditorKind = "generic" | "document" | "canvas";

export const EDITOR_REGISTRY: Record<ArtifactType, EditorKind> = {
  DOCUMENT: "generic",
  // 3.6.5: DIAGRAM opens the structured canvas editor; CANVAS opens
  // whichever renderer its Canvas row declares (freeform by default).
  DIAGRAM: "canvas",
  CANVAS: "canvas",
  ROADMAP: "generic",
  PRESENTATION: "generic",
  REPORT: "generic",
  DATASET: "generic",
};

export function resolveEditorKind(type: string): EditorKind {
  return EDITOR_REGISTRY[type as ArtifactType] ?? "generic";
}

/** Future editor labels per type, shown in the editor meta line. */
export const FUTURE_EDITOR_LABELS: Partial<Record<ArtifactType, string>> = {
  DOCUMENT: "Plain-text document. Use “New document” in the explorer for the rich-text editor.",
  CANVAS: "Canvas Studio: freeform whiteboard and structured diagrams.",
  ROADMAP: "Roadmap editor arrives in a later feature.",
  PRESENTATION: "Slide editor arrives in a later feature.",
};
