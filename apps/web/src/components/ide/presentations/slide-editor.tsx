"use client";

import { useEffect, useState, type JSX } from "react";
import type { SlideElement } from "@onesource/shared";
import type { PresentationSlide } from "@/lib/api/presentations";
import { SlideRenderer } from "./slide-renderer";

/**
 * Stage 3.13.4: slide editor stage (toolbar + draggable canvas)
 * and element inspector (selection list, text/position editing,
 * duplicate/delete). Persistence stays in the workspace, which
 * owns slide/deck versions and reloads after each save.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--border)",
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
}: SlideEditorStageProps): JSX.Element {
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
      </div>
      <SlideRenderer
        elements={draftElements}
        selectedElementId={selectedElementId}
        onSelectElement={onSelectElement}
        onMoveElement={onMoveElement}
        onMoveEnd={onMoveEnd}
      />
      <p className="text-xs" style={{ color: "var(--muted)" }}>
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
                outline: el.id === selectedElementId ? "2px solid #2563eb" : undefined,
              }}
              onClick={() => onSelectElement(el.id)}
            >
              {el.kind} · {el.id}
            </button>
          </li>
        ))}
        {elements.length === 0 ? (
          <li className="text-xs" style={{ color: "var(--muted)" }}>
            No elements yet.
          </li>
        ) : null}
      </ul>

      {selected ? (
        <div className="flex flex-col gap-2 border-t pt-2">
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Selected: {selected.kind} · {selected.id}
          </p>
          {selected.kind === "TEXT" ? (
            <>
              <label
                className="flex flex-col gap-1 text-xs font-semibold"
                style={{ color: "var(--muted)" }}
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
              style={{ color: "var(--muted)" }}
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
              style={{ color: "var(--muted)" }}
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
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Select an element on the slide or in the list.
        </p>
      )}
    </div>
  );
}
