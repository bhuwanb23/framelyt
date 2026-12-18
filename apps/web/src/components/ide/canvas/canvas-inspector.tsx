"use client";

import type { JSX } from "react";
import type { CanvasDocument, CanvasElement, DiagramNodeKind } from "@onesource/shared";

const NODE_KINDS: DiagramNodeKind[] = [
  "START",
  "END",
  "PROCESS",
  "DECISION",
  "SUBPROCESS",
  "DOCUMENT",
  "DATABASE",
  "TERMINAL",
  "INPUT_OUTPUT",
  "CUSTOM",
];

/**
 * 3.6.3 (extracted): element inspector — shows the selection's type
 * and position, edits its primary text/label/title in place, and
 * deletes the selection (with its connections). Mutations go through
 * the studio store's onChange so undo/autosave stay centralized.
 * Per-element property editing (fills, connector styles) lands in
 * 3.6.6; structured-node editing lands in 3.6.4's diagram inspector.
 */
export function CanvasInspector({
  selected,
  selectedIds,
  onChange,
  onDeleteDone,
}: {
  selected: CanvasElement[];
  selectedIds: string[];
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
  onDeleteDone: () => void;
}): JSX.Element | null {
  if (selected.length === 0) return null;
  const selectedOne = selected.length === 1 ? selected[0]! : null;

  const editableText = (el: CanvasElement): { value: string; set: (v: string) => void } | null => {
    if (el.type === "sticky" || el.type === "text") {
      return {
        value: el.content.text,
        set: (v) =>
          onChange((doc) => {
            const target = doc.elements.find((e) => e.id === el.id);
            if (target && (target.type === "sticky" || target.type === "text"))
              target.content.text = v;
          }),
      };
    }
    if (el.type === "shape" || el.type === "node") {
      return {
        value: el.type === "shape" ? (el.content.label ?? "") : el.content.label,
        set: (v) =>
          onChange((doc) => {
            const target = doc.elements.find((e) => e.id === el.id);
            if (target?.type === "shape") target.content.label = v;
            if (target?.type === "node") target.content.label = v;
          }),
      };
    }
    if (el.type === "frame") {
      return {
        value: el.content.title,
        set: (v) =>
          onChange((doc) => {
            const target = doc.elements.find((e) => e.id === el.id);
            if (target?.type === "frame") target.content.title = v;
          }),
      };
    }
    return null;
  };

  return (
    <aside
      aria-label="Element inspector"
      className="w-56 shrink-0 overflow-y-auto border-l p-2 text-xs"
      style={{ borderColor: "var(--border)" }}
    >
      <h3 className="font-semibold">
        {selected.length === 1 ? "Element" : `${selected.length} elements selected`}
      </h3>
      {selectedOne ? (
        <>
          <p className="mt-1" style={{ color: "var(--muted)" }}>
            {selectedOne.type} · x {Math.round(selectedOne.position.x)}, y{" "}
            {Math.round(selectedOne.position.y)}
          </p>
          {selectedOne.type === "node" ? (
            <label className="mt-2 block">
              Node kind
              <select
                aria-label="Node kind"
                className="mt-1 w-full rounded border bg-transparent p-1"
                style={{ borderColor: "var(--border)" }}
                value={selectedOne.content.nodeKind}
                onChange={(e) =>
                  onChange((doc) => {
                    const target = doc.elements.find((x) => x.id === selectedOne.id);
                    if (target?.type === "node")
                      target.content.nodeKind = e.target.value as DiagramNodeKind;
                  })
                }
              >
                {NODE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {(() => {
            const ed = editableText(selectedOne);
            if (!ed) return null;
            return (
              <label className="mt-2 block">
                Content
                <textarea
                  aria-label="Element content"
                  className="mt-1 w-full rounded border bg-transparent p-1"
                  style={{ borderColor: "var(--border)" }}
                  rows={4}
                  value={ed.value}
                  onChange={(e) => ed.set(e.target.value)}
                />
              </label>
            );
          })()}
        </>
      ) : null}
      <button
        type="button"
        aria-label="Delete selected"
        className="mt-2 rounded border px-2 py-1 text-red-600"
        style={{ borderColor: "var(--border)" }}
        onClick={() => {
          const ids = new Set(selectedIds);
          onChange((doc) => {
            doc.elements = doc.elements.filter((el) => !ids.has(el.id));
            doc.connections = doc.connections.filter(
              (c) => !ids.has(c.fromElementId) && !ids.has(c.toElementId),
            );
          });
          onDeleteDone();
        }}
      >
        Delete
      </button>
    </aside>
  );
}
