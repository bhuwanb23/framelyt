"use client";

import { type DragEvent as ReactDragEvent, type JSX } from "react";
import {
  productCardEntityTypeSchema,
  shapeKindSchema,
  type CanvasElement,
  type ProductCardEntityType,
} from "@onesource/shared";

export type ShapeKind = (typeof shapeKindSchema.options)[number];

/**
 * 3.6.6: visual elements palette. Click-to-place (studio spawns at a
 * staggered position) or drag into the canvas (HTML5 drag carrying a
 * JSON PaletteSpec under application/x-canvas-palette; the canvas
 * viewports convert the drop point to world coordinates). Product
 * cards place with a snapshot copied at placement time — live
 * Product Brain sync is 3.6.11.
 */
export interface PaletteSpec {
  type: CanvasElement["type"];
  shape?: ShapeKind;
  entityType?: ProductCardEntityType;
  title?: string;
  table?: boolean;
}

export const PALETTE_MIME = "application/x-canvas-palette";

interface PaletteEntry {
  label: string;
  spec: PaletteSpec;
}

const BASICS: PaletteEntry[] = [
  { label: "Rectangle", spec: { type: "shape", shape: "RECTANGLE" } },
  { label: "Rounded rectangle", spec: { type: "shape", shape: "ROUNDED_RECTANGLE" } },
  { label: "Ellipse", spec: { type: "shape", shape: "ELLIPSE" } },
  { label: "Diamond", spec: { type: "shape", shape: "DIAMOND" } },
  { label: "Sticky", spec: { type: "sticky" } },
  { label: "Text", spec: { type: "text" } },
  { label: "Image", spec: { type: "image" } },
];

const ADVANCED: PaletteEntry[] = [
  { label: "Frame", spec: { type: "frame", title: "Frame" } },
  { label: "Swimlane", spec: { type: "frame", title: "Swimlane" } },
  { label: "Table", spec: { type: "text", table: true } },
];

const CARD_LABELS: Record<ProductCardEntityType, string> = {
  REQUIREMENT: "Requirement",
  FEATURE: "Feature",
  DECISION: "Decision",
  INSIGHT: "Research insight",
  OPPORTUNITY: "Opportunity",
  TASK: "Task",
  MILESTONE: "Milestone",
  METRIC: "Metric",
  RISK: "Risk",
};

export function ElementsPalette({
  onPlace,
}: {
  onPlace: (spec: PaletteSpec) => void;
}): JSX.Element {
  const renderEntry = (entry: PaletteEntry) => (
    <button
      key={entry.label}
      type="button"
      draggable
      aria-label={`Place ${entry.label.toLowerCase()}`}
      className="w-full rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-left text-xs text-on-surface hover:bg-surface-container-high"
      style={{ borderColor: "var(--border)" }}
      onClick={() => onPlace(entry.spec)}
      onDragStart={(event) => {
        event.dataTransfer.setData(PALETTE_MIME, JSON.stringify(entry.spec));
        event.dataTransfer.effectAllowed = "copy";
      }}
    >
      {entry.label}
    </button>
  );

  return (
    <div aria-label="Elements palette" className="space-y-3 p-2 text-xs">
      <section aria-label="Basic elements">
        <h3 className="font-semibold" style={{ color: "var(--muted)" }}>
          BASIC
        </h3>
        <div className="mt-1 space-y-1">{BASICS.map(renderEntry)}</div>
      </section>
      <section aria-label="Advanced elements">
        <h3 className="font-semibold" style={{ color: "var(--muted)" }}>
          ADVANCED
        </h3>
        <div className="mt-1 space-y-1">{ADVANCED.map(renderEntry)}</div>
      </section>
      <section aria-label="Product cards">
        <h3 className="font-semibold" style={{ color: "var(--muted)" }}>
          PRODUCT CARDS
        </h3>
        <div className="mt-1 space-y-1">
          {productCardEntityTypeSchema.options.map((entityType) => (
            <button
              key={entityType}
              type="button"
              draggable
              aria-label={`Place ${CARD_LABELS[entityType].toLowerCase()} card`}
              className="w-full rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-1.5 text-left text-xs text-on-surface hover:bg-surface-container-high"
              style={{ borderColor: "var(--border)" }}
              onClick={() => onPlace({ type: "product-card", entityType })}
              onDragStart={(event) => {
                event.dataTransfer.setData(
                  PALETTE_MIME,
                  JSON.stringify({ type: "product-card", entityType } satisfies PaletteSpec),
                );
                event.dataTransfer.effectAllowed = "copy";
              }}
            >
              {CARD_LABELS[entityType]} card
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/**
 * Shared HTML5 drop handling for both viewports: accepts palette
 * drags (application/x-canvas-palette) and reports the spec plus
 * the drop point in WORLD coordinates (via the caller's toWorld).
 */
export function usePaletteDrop(
  onPlaceAt: ((spec: PaletteSpec, world: { x: number; y: number }) => void) | undefined,
  toWorld: (clientX: number, clientY: number) => { x: number; y: number },
): {
  onDragOver: (event: ReactDragEvent<HTMLDivElement>) => void;
  onDrop: (event: ReactDragEvent<HTMLDivElement>) => void;
} {
  return {
    onDragOver: (event) => {
      if (event.dataTransfer.types.includes(PALETTE_MIME)) event.preventDefault();
    },
    onDrop: (event) => {
      const raw = event.dataTransfer.getData(PALETTE_MIME);
      if (!raw || !onPlaceAt) return;
      event.preventDefault();
      try {
        onPlaceAt(JSON.parse(raw) as PaletteSpec, toWorld(event.clientX, event.clientY));
      } catch {
        // Foreign drop payload; ignore.
      }
    },
  };
}
