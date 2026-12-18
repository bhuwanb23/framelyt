"use client";

import type { JSX } from "react";
import type { CanvasElement, DiagramLayoutMode } from "@onesource/shared";
import type { CanvasTool } from "./freeform-canvas";

/**
 * 3.6.4 (extracted from canvas-studio): studio command bar — title +
 * type chip, freeform tools (freeform view only), view toggle,
 * structured actions (add node + explicit layout buttons), spawn
 * shortcuts, undo/redo, duplicate, and the save-status live region.
 * Layout buttons are explicit user actions; nothing auto-arranges.
 */
export function CanvasToolbar({
  title,
  canvasType,
  viewMode,
  onViewModeChange,
  tool,
  onToolChange,
  onSpawn,
  onLayout,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onDuplicate,
  statusText,
  paletteOpen,
  onTogglePalette,
  onOpenTemplates,
  onOpenAi,
  onOpenConvert,
  onOpenGenerate,
}: {
  title: string;
  canvasType: string;
  viewMode: "freeform" | "structured";
  onViewModeChange: (view: "freeform" | "structured") => void;
  tool: CanvasTool;
  onToolChange: (tool: CanvasTool) => void;
  onSpawn: (type: CanvasElement["type"]) => void;
  onLayout: (mode: DiagramLayoutMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicate: (() => void) | null;
  statusText: string;
  paletteOpen?: boolean;
  onTogglePalette?: () => void;
  onOpenTemplates?: () => void;
  onOpenAi?: () => void;
  onOpenConvert?: () => void;
  onOpenGenerate?: () => void;
}): JSX.Element {
  const toolButton = (value: CanvasTool, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={tool === value}
      aria-label={label}
      className="rounded border px-2 py-1 text-xs"
      style={{
        borderColor: "var(--border)",
        fontWeight: tool === value ? 700 : 400,
        background: tool === value ? "var(--muted)" : "transparent",
      }}
      onClick={() => onToolChange(value)}
    >
      {label}
    </button>
  );

  const viewButton = (value: "freeform" | "structured", label: string) => (
    <button
      key={value}
      type="button"
      aria-label={`${label} view`}
      aria-pressed={viewMode === value}
      className="rounded border px-2 py-1"
      style={{
        borderColor: "var(--border)",
        fontWeight: viewMode === value ? 700 : 400,
        background: viewMode === value ? "var(--muted)" : "transparent",
      }}
      onClick={() => onViewModeChange(value)}
    >
      {label}
    </button>
  );

  const plainButton = (
    label: string,
    ariaLabel: string,
    onClick: () => void,
    disabled?: boolean,
  ) => (
    <button
      key={ariaLabel}
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      className="rounded border px-2 py-1 disabled:opacity-40"
      style={{ borderColor: "var(--border)" }}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div
      className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5 text-xs"
      style={{ borderColor: "var(--border)" }}
    >
      <span className="mr-1 font-semibold">{title || "Canvas"}</span>
      <span
        className="rounded px-1.5 py-0.5"
        style={{ background: "var(--muted)", color: "var(--background)" }}
      >
        {canvasType.replace(/_/g, " ")}
      </span>
      {viewMode === "freeform" ? (
        <>
          {toolButton("select", "Select")}
          {toolButton("draw", "Draw")}
          {toolButton("connect", "Connect")}
        </>
      ) : null}
      {viewButton("freeform", "Freeform")}
      {viewButton("structured", "Structured")}
      {viewMode === "structured" ? (
        <>
          {plainButton("Node", "Add node", () => onSpawn("node"))}
          {plainButton("Layered", "Apply layered layout", () => onLayout("LAYERED"))}
          {plainButton("Grid", "Apply grid layout", () => onLayout("GRID"))}
          {plainButton("Radial", "Apply radial layout", () => onLayout("RADIAL"))}
        </>
      ) : null}
      <span className="mx-1" style={{ color: "var(--border)" }}>
        |
      </span>
      {onOpenTemplates ? plainButton("Templates", "Open templates", onOpenTemplates) : null}
      {onOpenGenerate
        ? plainButton("AI generate", "Generate diagram with AI", onOpenGenerate)
        : null}
      {onOpenAi ? plainButton("AI edit", "Open AI edit panel", onOpenAi) : null}
      {onOpenConvert ? plainButton("Convert", "Open conversion", onOpenConvert) : null}
      {plainButton("Sticky", "Add sticky note", () => onSpawn("sticky"))}
      {plainButton("Text", "Add text", () => onSpawn("text"))}
      {plainButton("Shape", "Add shape", () => onSpawn("shape"))}
      {plainButton("Frame", "Add frame", () => onSpawn("frame"))}
      {onTogglePalette ? (
        <button
          type="button"
          aria-label="Elements palette"
          aria-pressed={paletteOpen ?? false}
          className="rounded border px-2 py-1"
          style={{
            borderColor: "var(--border)",
            fontWeight: paletteOpen ? 700 : 400,
            background: paletteOpen ? "var(--muted)" : "transparent",
          }}
          onClick={onTogglePalette}
        >
          Elements
        </button>
      ) : null}
      <span className="mx-1" style={{ color: "var(--border)" }}>
        |
      </span>
      {plainButton("Undo", "Undo", onUndo, !canUndo)}
      {plainButton("Redo", "Redo", onRedo, !canRedo)}
      {onDuplicate ? plainButton("Duplicate", "Duplicate canvas", onDuplicate) : null}
      <span role="status" className="ml-auto" style={{ color: "var(--muted)" }}>
        {statusText}
      </span>
    </div>
  );
}
