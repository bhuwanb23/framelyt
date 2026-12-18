import type { CanvasElement } from "@onesource/shared";
import type { PaletteSpec } from "./elements-palette";

/**
 * 3.6.6 (extracted): pure construction of a freshly placed canvas
 * element from a palette spec. Product cards carry the placement
 * snapshot defined in elements-palette's contract (live sync is
 * 3.6.11); tables are text-grid-lite content.
 */
export function buildCanvasElement(
  spec: PaletteSpec,
  id: string,
  position: { x: number; y: number },
  size: { width: number; height: number },
): CanvasElement {
  const base = { id, position, size };
  switch (spec.type) {
    case "sticky":
      return { ...base, type: "sticky", content: { text: "New note" } };
    case "shape":
      return {
        ...base,
        type: "shape",
        content: { shape: spec.shape ?? "RECTANGLE", label: "Shape" },
      };
    case "image":
      return {
        ...base,
        type: "image",
        content: { url: "https://placehold.co/320x200/png", alt: "Image" },
      };
    case "frame":
      return { ...base, type: "frame", content: { title: spec.title ?? "Frame" } };
    case "node":
      return {
        ...base,
        type: "node",
        content: {
          label: "Node",
          nodeKind: "PROCESS" as const,
          ports: [
            { id: "in", side: "LEFT" as const },
            { id: "out", side: "RIGHT" as const },
          ],
        },
      };
    case "product-card": {
      const entityType = spec.entityType ?? "REQUIREMENT";
      return {
        ...base,
        type: "product-card",
        content: {
          entityType,
          snapshot:
            entityType === "REQUIREMENT"
              ? { title: "Requirement", status: "PROPOSED", priority: "HIGH", linkedCount: 0 }
              : {
                  title: entityType.replace(/_/g, " "),
                  status: "DRAFT",
                  priority: "MEDIUM",
                  linkedCount: 0,
                },
        },
      };
    }
    case "text":
    default:
      return spec.table
        ? {
            ...base,
            type: "text",
            content: {
              text: "Column A | Column B | Column C\n— | — | —\nRow 1 | Row 1 | Row 1",
              fontSize: 12,
            },
          }
        : { ...base, type: "text", content: { text: spec.title ?? "Text" } };
  }
}
