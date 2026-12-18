"use client";

import type { JSX } from "react";
import {
  productCardEntityTypeSchema,
  type CanvasElement,
  type ProductCardEntityType,
  type ShapeKind,
} from "@onesource/shared";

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
      className="w-full rounded border px-2 py-1 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-900"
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
              className="w-full rounded border px-2 py-1 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-900"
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
