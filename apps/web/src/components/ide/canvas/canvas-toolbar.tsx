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
  onOpenHistory,
  onOpenComments,
  commentCount,
  onOpenCritique,
  onOpenExport,
  focusMode,
  onToggleFocus,
  presentationMode,
  onTogglePresent,
  searchText,
  onSearchChange,
  onSearchNext,
  searchMatchCount,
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
  // 3.6.15-3.6.20 lifecycle + UX actions.
  onOpenHistory?: () => void;
  onOpenComments?: () => void;
  commentCount?: number;
  onOpenCritique?: () => void;
  onOpenExport?: () => void;
  focusMode?: boolean;
  onToggleFocus?: () => void;
  presentationMode?: boolean;
  onTogglePresent?: () => void;
  searchText?: string;
  onSearchChange?: (text: string) => void;
  onSearchNext?: () => void;
  searchMatchCount?: number;
}): JSX.Element {
  const toolButton = (value: CanvasTool, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={tool === value}
      aria-label={label}
      className={`rounded-full px-2.5 py-1 text-xs ${
        tool === value
          ? "bg-primary font-semibold text-on-primary"
          : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
      }`}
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
      className={`rounded-full px-2.5 py-1 text-xs ${
        viewMode === value
          ? "bg-secondary-container font-semibold text-on-secondary-container"
          : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
      }`}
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
      className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-xs text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:opacity-40"
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-xs">
      <span className="mr-1 font-headline text-label-md font-semibold text-on-surface">
        {title || "Canvas"}
      </span>
      <span className="rounded-full bg-secondary-container px-2 py-0.5 font-label text-label-sm text-on-secondary-container">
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
          {plainButton("Tree", "Apply tree layout", () => onLayout("TREE"))}
          {plainButton("Swimlanes", "Apply swimlane layout", () => onLayout("SWIMLANE"))}
        </>
      ) : null}
      <span className="mx-1 text-outline" aria-hidden="true">
        |
      </span>
      {onOpenTemplates ? plainButton("Templates", "Open templates", onOpenTemplates) : null}
      {onOpenGenerate
        ? plainButton("AI generate", "Generate diagram with AI", onOpenGenerate)
        : null}
      {onOpenAi ? plainButton("AI edit", "Open AI edit panel", onOpenAi) : null}
      {onOpenConvert ? plainButton("Convert", "Open conversion", onOpenConvert) : null}
      {onOpenHistory ? plainButton("History", "Open canvas history", onOpenHistory) : null}
      {onOpenComments
        ? plainButton(
            `Comments${commentCount ? ` (${commentCount})` : ""}`,
            "Open canvas comments",
            onOpenComments,
          )
        : null}
      {onOpenCritique ? plainButton("Critique", "Run AI critique", onOpenCritique) : null}
      {onOpenExport ? plainButton("Export", "Export canvas", onOpenExport) : null}
      {plainButton("Sticky", "Add sticky note", () => onSpawn("sticky"))}
      {plainButton("Text", "Add text", () => onSpawn("text"))}
      {plainButton("Shape", "Add shape", () => onSpawn("shape"))}
      {plainButton("Frame", "Add frame", () => onSpawn("frame"))}
      {onTogglePalette ? (
        <button
          type="button"
          aria-label="Elements palette"
          aria-pressed={paletteOpen ?? false}
          className={`rounded-lg border px-2 py-1 text-xs ${
            paletteOpen
              ? "border-outline bg-secondary-container font-semibold text-on-secondary-container"
              : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          }`}
          onClick={onTogglePalette}
        >
          Elements
        </button>
      ) : null}
      <span className="mx-1 text-outline" aria-hidden="true">
        |
      </span>
      {plainButton("Undo", "Undo", onUndo, !canUndo)}
      {plainButton("Redo", "Redo", onRedo, !canRedo)}
      {onDuplicate ? plainButton("Duplicate", "Duplicate canvas", onDuplicate) : null}
      {onToggleFocus
        ? plainButton(focusMode ? "Exit focus" : "Focus", "Toggle focus mode", onToggleFocus)
        : null}
      {onTogglePresent
        ? plainButton(
            presentationMode ? "Exit present" : "Present",
            "Toggle presentation mode",
            onTogglePresent,
          )
        : null}
      {onSearchChange ? (
        <span className="ml-1 flex items-center gap-1">
          <input
            aria-label="Search canvas"
            className="w-36 rounded-lg border border-outline-variant bg-surface-container-low px-2 py-1 text-on-surface placeholder:text-on-surface-variant"
            value={searchText ?? ""}
            placeholder="Search canvas"
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearchNext?.();
            }}
          />
          <button
            type="button"
            aria-label="Next search match"
            className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:opacity-40"
            disabled={!searchMatchCount}
            onClick={onSearchNext}
          >
            Next{searchMatchCount ? ` (${searchMatchCount})` : ""}
          </button>
        </span>
      ) : null}
      <span role="status" className="ml-auto text-on-surface-variant">
        {statusText}
      </span>
    </div>
  );
}
