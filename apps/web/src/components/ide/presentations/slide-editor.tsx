"use client";

import { useEffect, useState, type JSX } from "react";
import {
  PRESENTATION_LAYOUTS,
  getPresentationLayout,
  isPresentationLayoutId,
  type AlignmentSnapGuide,
  type PresentationLayoutId,
  type PresentationThemeOverrides,
  type SlideElement,
  type VisualResolution,
} from "@onesource/shared";
import type { PresentationSlide } from "@/lib/api/presentations";
import { SlideRenderer } from "./slide-renderer";

/**
 * Stage 3.13.4: slide editor stage (toolbar + draggable canvas)
 * and element inspector (selection list, text/position editing,
 * duplicate/delete). Persistence stays in the workspace, which
 * owns slide/deck versions and reloads after each save.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  width: "100%",
  background: "transparent",
  color: "inherit",
};

export function newSlideElementId(): string {
  return `el-${Math.random().toString(36).slice(2, 10)}`;
}

interface SlideEditorStageProps {
  slide: PresentationSlide;
  draftElements: SlideElement[];
  selectedElementId: string | null;
  busy: boolean;
  onSelectElement: (elementId: string) => void;
  onMoveElement: (elementId: string, x: number, y: number) => void;
  onMoveEnd: (elementId: string) => void;
  onAddElement: (kind: "TEXT" | "SHAPE") => void;
  onApplyLayout: (layoutId: PresentationLayoutId | null) => void;
  themeId?: string | null;
  themeOverrides?: PresentationThemeOverrides | null;
  /** 3.13.11: resolved live bindings for the stage slide. */
  visuals?: Record<string, VisualResolution>;
  /** 3.13.22: live alignment guides during drag snapping. */
  alignGuides?: AlignmentSnapGuide[];
}

export function SlideEditorStage({
  slide,
  draftElements,
  selectedElementId,
  busy,
  onSelectElement,
  onMoveElement,
  onMoveEnd,
  onAddElement,
  onApplyLayout,
  themeId,
  themeOverrides,
  visuals,
  alignGuides,
}: SlideEditorStageProps): JSX.Element {
  const guides =
    slide.layoutId && isPresentationLayoutId(slide.layoutId)
      ? getPresentationLayout(slide.layoutId).regions
      : undefined;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        <button type="button" style={btnStyle} disabled={busy} onClick={() => onAddElement("TEXT")}>
          Add text element
        </button>
        <button
          type="button"
          style={btnStyle}
          disabled={busy}
          onClick={() => onAddElement("SHAPE")}
        >
          Add shape element
        </button>
        <label
          className="flex items-center gap-1 text-xs"
          style={{ color: "var(--on-surface-variant)" }}
        >
          Layout
          <select
            aria-label="Slide layout"
            style={{ ...btnStyle, padding: "3px 6px" }}
            disabled={busy}
            value={slide.layoutId ?? ""}
            onChange={(e) =>
              onApplyLayout(e.target.value === "" ? null : (e.target.value as PresentationLayoutId))
            }
          >
            <option value="">Freeform</option>
            {PRESENTATION_LAYOUTS.map((layout) => (
              <option key={layout.id} value={layout.id}>
                {layout.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <SlideRenderer
        elements={draftElements}
        guides={guides}
        themeId={themeId}
        themeOverrides={themeOverrides}
        visuals={visuals}
        selectedElementId={selectedElementId}
        onSelectElement={onSelectElement}
        onMoveElement={onMoveElement}
        onMoveEnd={onMoveEnd}
        alignGuides={alignGuides}
      />
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Slide {slide.order + 1} · layout {slide.layoutId ?? "freeform"} · {draftElements.length}{" "}
        elements
      </p>
    </div>
  );
}

interface ElementInspectorProps {
  slideId: string;
  elements: SlideElement[];
  selectedElementId: string | null;
  busy: boolean;
  onSelectElement: (elementId: string) => void;
  onSaveElement: (element: SlideElement) => void;
  onDeleteElement: (elementId: string) => void;
  onDuplicateElement: (element: SlideElement) => void;
}

export function ElementInspector({
  slideId,
  elements,
  selectedElementId,
  busy,
  onSelectElement,
  onSaveElement,
  onDeleteElement,
  onDuplicateElement,
}: ElementInspectorProps): JSX.Element {
  const selected = elements.find((el) => el.id === selectedElementId) ?? null;
  const [textDraft, setTextDraft] = useState("");
  const [posX, setPosX] = useState("");
  const [posY, setPosY] = useState("");

  useEffect(() => {
    setTextDraft(selected?.kind === "TEXT" ? selected.text : "");
    setPosX(selected ? String(selected.x) : "");
    setPosY(selected ? String(selected.y) : "");
    // Sync drafts only when the selection (or slide) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideId, selectedElementId]);

  const applyPosition = () => {
    if (!selected) return;
    const x = Math.max(0, Math.round(Number(posX) || 0));
    const y = Math.max(0, Math.round(Number(posY) || 0));
    onSaveElement({ ...selected, x, y });
  };

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1">
        {elements.map((el) => (
          <li key={el.id}>
            <button
              type="button"
              style={{
                ...btnStyle,
                width: "100%",
                textAlign: "left",
                outline: el.id === selectedElementId ? "2px solid var(--primary)" : undefined,
              }}
              onClick={() => onSelectElement(el.id)}
            >
              {el.kind} · {el.id}
            </button>
          </li>
        ))}
        {elements.length === 0 ? (
          <li className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            No elements yet.
          </li>
        ) : null}
      </ul>

      {selected ? (
        <div className="flex flex-col gap-2 border-t pt-2">
          <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
            Selected: {selected.kind} · {selected.id}
          </p>
          {selected.kind === "TEXT" ? (
            <>
              <label
                className="flex flex-col gap-1 text-xs font-semibold"
                style={{ color: "var(--on-surface-variant)" }}
              >
                Element text
                <textarea
                  aria-label="Element text"
                  style={{ ...inputStyle, minHeight: 60 }}
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                />
              </label>
              <button
                type="button"
                style={btnStyle}
                disabled={busy || !textDraft.trim()}
                onClick={() => onSaveElement({ ...selected, text: textDraft })}
              >
                Save text
              </button>
            </>
          ) : null}
          <div className="flex gap-1">
            <label
              className="flex flex-1 flex-col gap-1 text-xs font-semibold"
              style={{ color: "var(--on-surface-variant)" }}
            >
              Element X
              <input
                aria-label="Element X"
                style={inputStyle}
                inputMode="numeric"
                value={posX}
                onChange={(e) => setPosX(e.target.value)}
              />
            </label>
            <label
              className="flex flex-1 flex-col gap-1 text-xs font-semibold"
              style={{ color: "var(--on-surface-variant)" }}
            >
              Element Y
              <input
                aria-label="Element Y"
                style={inputStyle}
                inputMode="numeric"
                value={posY}
                onChange={(e) => setPosY(e.target.value)}
              />
            </label>
          </div>
          <button type="button" style={btnStyle} disabled={busy} onClick={applyPosition}>
            Apply position
          </button>
          <button
            type="button"
            style={btnStyle}
            disabled={busy}
            onClick={() => onDuplicateElement(selected)}
          >
            Duplicate element
          </button>
          <button
            type="button"
            style={btnStyle}
            disabled={busy}
            onClick={() => onDeleteElement(selected.id)}
          >
            Delete element
          </button>
        </div>
      ) : (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Select an element on the slide or in the list.
        </p>
      )}
    </div>
  );
}
