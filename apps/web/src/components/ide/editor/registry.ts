import type { ArtifactType } from "@onesource/shared";

/**
 * 3.1.4: editor registry. Artifact type -> editor kind.
 * All types use the generic text editor in this subphase. Later feature
 * stages register rich text, canvas, roadmap, and slide editors here.
 */
export type EditorKind = "generic";

export const EDITOR_REGISTRY: Record<ArtifactType, EditorKind> = {
  DOCUMENT: "generic",
  DIAGRAM: "generic",
  CANVAS: "generic",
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
  DOCUMENT: "Rich-text editor arrives in a later feature.",
  CANVAS: "Visual canvas arrives in a later feature.",
  ROADMAP: "Roadmap editor arrives in a later feature.",
  PRESENTATION: "Slide editor arrives in a later feature.",
};
