"use client";

import { useEffect, type JSX } from "react";
import { buildCanvasSvg } from "@onesource/shared";
import { getCanvas, getCanvasRevision, listCanvases } from "@/lib/api/canvas";

/**
 * 3.6.18: renders canvas embeds inside a document. The existing
 * embeddedArtifact chips carry only artifactId in the DOM (the
 * pinned version rides the chip label suffix "· v3" / "· live" per
 * the node renderHTML) — canvas artifacts resolve to their canvas
 * row via the project canvas list and the shared SVG builder draws
 * the diagram inline. A MutationObserver keeps chips rendered as
 * the editor content changes; non-canvas chips are left untouched
 * for the chip-resolution patcher.
 */

export function CanvasEmbedRenderer({
  projectId,
  getEditorDom,
}: {
  projectId: string;
  getEditorDom: () => HTMLElement | null;
}): JSX.Element | null {
  useEffect(() => {
    if (!projectId) return;
    let disposed = false;
    let observer: MutationObserver | null = null;
    const canvasByArtifact = new Map<string, string>();

    const renderChip = async (chip: Element): Promise<void> => {
      const artifactId = chip.getAttribute("data-artifact-id") ?? "";
      const canvasId = canvasByArtifact.get(artifactId);
      if (!canvasId) return;
      const text = chip.textContent ?? "";
      const pinMatch = text.match(/·\s*v(\d+)\s*$/);
      const pinned = pinMatch ? Number(pinMatch[1]) : null;
      const marker = `${canvasId}@${pinned ?? "live"}`;
      if (chip.getAttribute("data-canvas-embed") === marker) return;
      chip.setAttribute("data-canvas-embed", marker);
      try {
        const dto = pinned ? await getCanvasRevision(canvasId, pinned) : await getCanvas(canvasId);
        if (disposed) return;
        const svg = buildCanvasSvg(dto.document);
        chip.innerHTML = svg;
        const svgEl = chip.querySelector("svg");
        if (svgEl) {
          svgEl.setAttribute("style", "width:100%;height:auto;display:block");
          svgEl.setAttribute("role", "img");
          svgEl.setAttribute("aria-label", `Canvas embed: ${dtoTitle(dto)}`);
        }
      } catch {
        // Leave the chip text as-is; the resolution badge explains staleness.
        chip.removeAttribute("data-canvas-embed");
      }
    };

    const scan = (root: HTMLElement) => {
      for (const chip of root.querySelectorAll("[data-embed-chip]")) {
        void renderChip(chip);
      }
    };

    const attach = (attempt: number) => {
      if (disposed) return;
      const dom = getEditorDom();
      if (!dom) {
        if (attempt < 20) window.setTimeout(() => attach(attempt + 1), 250);
        return;
      }
      scan(dom);
      observer = new MutationObserver(() => scan(dom));
      observer.observe(dom, { childList: true, subtree: true });
    };

    void listCanvases(projectId)
      .then((list) => {
        if (disposed) return;
        for (const summary of list) canvasByArtifact.set(summary.artifactId, summary.id);
        attach(0);
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      observer?.disconnect();
    };
  }, [projectId, getEditorDom]);

  return null;
}

function dtoTitle(dto: { document: { elements: unknown[] } }): string {
  return `canvas (${dto.document.elements.length} elements)`;
}
