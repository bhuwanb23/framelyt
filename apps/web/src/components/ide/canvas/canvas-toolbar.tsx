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
          {plainButton("Tree", "Apply tree layout", () => onLayout("TREE"))}
          {plainButton("Swimlanes", "Apply swimlane layout", () => onLayout("SWIMLANE"))}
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
            className="w-36 rounded border bg-transparent px-1.5 py-1"
            style={{ borderColor: "var(--border)" }}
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
            className="rounded border px-1.5 py-1 disabled:opacity-40"
            style={{ borderColor: "var(--border)" }}
            disabled={!searchMatchCount}
            onClick={onSearchNext}
          >
            Next{searchMatchCount ? ` (${searchMatchCount})` : ""}
          </button>
        </span>
      ) : null}
      <span role="status" className="ml-auto" style={{ color: "var(--muted)" }}>
        {statusText}
      </span>
    </div>
  );
}
