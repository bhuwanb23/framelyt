"use client";

import { useState, type JSX } from "react";
import type { SlideElement } from "@onesource/shared";

/**
 * Stage 3.13.22: layer panel — z-order is the elements array
 * order (last = topmost). Rows list topmost first with move
 * controls, multi-select checkboxes for grouping, and group
 * badges. Persistence stays in the workspace.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "2px 8px",
  fontSize: 11,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

export function elementLayerLabel(element: SlideElement): string {
  if (element.kind === "TEXT") {
    const text = element.text.trim().slice(0, 28);
    return text ? `Text "${text}"` : "Text (empty)";
  }
  return element.kind;
}

interface LayerPanelProps {
  elements: SlideElement[];
  selectedElementId: string | null;
  busy: boolean;
  onSelectElement: (elementId: string) => void;
  onReorderElements: (elements: SlideElement[]) => void;
  onGroupElements: (elementIds: string[]) => void;
  onUngroupElement: (elementId: string) => void;
}

export function LayerPanel({
  elements,
  selectedElementId,
  busy,
  onSelectElement,
  onReorderElements,
  onGroupElements,
  onUngroupElement,
}: LayerPanelProps): JSX.Element {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const selected = elements.find((el) => el.id === selectedElementId) ?? null;
  // Topmost first: last array entries render on top.
  const rows = [...elements].reverse();

  const move = (elementId: string, dir: 1 | -1) => {
    const at = elements.findIndex((el) => el.id === elementId);
    const to = at + dir;
    if (at < 0 || to < 0 || to >= elements.length) return;
    const next = [...elements];
    [next[at], next[to]] = [next[to] as SlideElement, next[at] as SlideElement];
    onReorderElements(next);
  };

  const toggleChecked = (elementId: string) => {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(elementId)) next.delete(elementId);
      else next.add(elementId);
      return next;
    });
  };

  const groupChecked = () => {
    const ids = elements.filter((el) => checked.has(el.id)).map((el) => el.id);
    if (ids.length < 2) return;
    onGroupElements(ids);
    setChecked(new Set());
  };

  return (
    <section aria-label="Slide layers" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        LAYERS
      </h3>
      {elements.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No elements on this slide yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((el) => {
            const label = elementLayerLabel(el);
            const active = el.id === selectedElementId;
            return (
              <li
                key={el.id}
                className="flex items-center gap-1 rounded border px-1 py-0.5 text-xs"
                style={{
                  borderColor: active ? "var(--primary)" : "var(--outline-variant)",
                  borderWidth: active ? 2 : 1,
                }}
              >
                <input
                  type="checkbox"
                  aria-label={`Group select ${label}`}
                  checked={checked.has(el.id)}
                  disabled={busy}
                  onChange={() => toggleChecked(el.id)}
                />
                <button
                  type="button"
                  className="min-w-0 flex-1 cursor-pointer truncate text-left"
                  onClick={() => onSelectElement(el.id)}
                >
                  {label}
                  {el.groupId ? (
                    <span style={{ color: "var(--on-surface-variant)" }}>
                      {" "}
                      · group {el.groupId.slice(0, 8)}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  style={btnStyle}
                  disabled={busy || el === elements[elements.length - 1]}
                  aria-label={`Bring layer forward ${label}`}
                  onClick={() => move(el.id, 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  style={btnStyle}
                  disabled={busy || el === elements[0]}
                  aria-label={`Send layer backward ${label}`}
                  onClick={() => move(el.id, -1)}
                >
                  ↓
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          style={btnStyle}
          disabled={busy || checked.size < 2}
          onClick={groupChecked}
        >
          Group checked ({checked.size})
        </button>
        <button
          type="button"
          style={btnStyle}
          disabled={busy || !selected?.groupId}
          onClick={() => selected && onUngroupElement(selected.id)}
        >
          Ungroup selected
        </button>
      </div>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Grouped elements drag, nudge, and delete together.
      </p>
    </section>
  );
}
