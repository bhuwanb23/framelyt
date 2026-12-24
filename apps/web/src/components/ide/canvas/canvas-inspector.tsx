"use client";

import type { JSX } from "react";
import type {
  CanvasConnection,
  CanvasDocument,
  CanvasElement,
  CanvasLinkDto,
  DiagramNodeKind,
} from "@onesource/shared";
import { CanvasLinkPicker } from "./canvas-link-picker";
import { OpenInGraphButton } from "@/components/ide/graph/open-in-graph-button";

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
  projectId,
  linkState,
  selected,
  selectedIds,
  onChange,
  onDeleteDone,
  selectedConnection,
  onChangeConnection,
  onDeleteConnection,
}: {
  projectId?: string;
  linkState?: CanvasLinkDto | null;
  selected: CanvasElement[];
  selectedIds: string[];
  onChange: (mutate: (doc: CanvasDocument) => void) => void;
  onDeleteDone: () => void;
  selectedConnection?: CanvasConnection | null;
  onChangeConnection?: (connId: string, mutate: (conn: CanvasConnection) => void) => void;
  onDeleteConnection?: (connId: string) => void;
}): JSX.Element | null {
  if (selected.length === 0 && !selectedConnection) return null;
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
          {selectedOne.type === "product-card" ? (
            <div className="mt-2 space-y-1" aria-label="Product card snapshot">
              <label className="block">
                Card title
                <input
                  aria-label="Card title"
                  className="mt-1 w-full rounded border bg-transparent p-1"
                  style={{ borderColor: "var(--border)" }}
                  value={selectedOne.content.snapshot.title}
                  onChange={(e) =>
                    onChange((doc) => {
                      const target = doc.elements.find((x) => x.id === selectedOne.id);
                      if (target?.type === "product-card")
                        target.content.snapshot.title = e.target.value;
                    })
                  }
                />
              </label>
              <label className="block">
                Status
                <input
                  aria-label="Card status"
                  className="mt-1 w-full rounded border bg-transparent p-1"
                  style={{ borderColor: "var(--border)" }}
                  value={selectedOne.content.snapshot.status ?? ""}
                  onChange={(e) =>
                    onChange((doc) => {
                      const target = doc.elements.find((x) => x.id === selectedOne.id);
                      if (target?.type === "product-card")
                        target.content.snapshot.status = e.target.value || undefined;
                    })
                  }
                />
              </label>
              <label className="block">
                Priority
                <select
                  aria-label="Card priority"
                  className="mt-1 w-full rounded border bg-transparent p-1"
                  style={{ borderColor: "var(--border)" }}
                  value={selectedOne.content.snapshot.priority ?? ""}
                  onChange={(e) =>
                    onChange((doc) => {
                      const target = doc.elements.find((x) => x.id === selectedOne.id);
                      if (target?.type === "product-card")
                        target.content.snapshot.priority = e.target.value || undefined;
                    })
                  }
                >
                  <option value="">—</option>
                  {["LOW", "MEDIUM", "HIGH", "CRITICAL"]
                    .concat(
                      selectedOne.content.snapshot.priority &&
                        !["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(
                          selectedOne.content.snapshot.priority,
                        )
                        ? [selectedOne.content.snapshot.priority]
                        : [],
                    )
                    .map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          ) : null}
          <OpenInGraphButton
            entityId={selectedOne.productEntityId}
            from="AI Canvas"
            label="Show linked canonical knowledge"
            testId="canvas-open-in-graph"
            className="mt-2 rounded border px-2 py-0.5 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
          />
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
          {projectId ? (
            <CanvasLinkPicker
              projectId={projectId}
              element={selectedOne}
              linkState={linkState ?? null}
              onChange={onChange}
            />
          ) : null}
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
      {selectedConnection && onChangeConnection ? (
        <div
          className="mt-3 space-y-1 border-t pt-2"
          aria-label="Connector editor"
          style={{ borderColor: "var(--border)" }}
        >
          <h4 className="font-semibold">Connector</h4>
          <label className="block">
            Label
            <input
              aria-label="Connector label"
              className="mt-1 w-full rounded border bg-transparent p-1"
              style={{ borderColor: "var(--border)" }}
              value={selectedConnection.label ?? ""}
              onChange={(e) =>
                onChangeConnection(selectedConnection.id, (conn) => {
                  conn.label = e.target.value || undefined;
                })
              }
            />
          </label>
          <label className="block">
            Style
            <select
              aria-label="Connector style"
              className="mt-1 w-full rounded border bg-transparent p-1"
              style={{ borderColor: "var(--border)" }}
              value={selectedConnection.style}
              onChange={(e) =>
                onChangeConnection(selectedConnection.id, (conn) => {
                  conn.style = e.target.value as CanvasConnection["style"];
                })
              }
            >
              <option value="SOLID">Solid</option>
              <option value="DASHED">Dashed</option>
            </select>
          </label>
          <label className="block">
            Routing
            <select
              aria-label="Connector routing"
              className="mt-1 w-full rounded border bg-transparent p-1"
              style={{ borderColor: "var(--border)" }}
              value={selectedConnection.kind}
              onChange={(e) =>
                onChangeConnection(selectedConnection.id, (conn) => {
                  conn.kind = e.target.value as CanvasConnection["kind"];
                })
              }
            >
              <option value="STRAIGHT">Straight</option>
              <option value="CURVED">Curved</option>
              <option value="ELBOW">Elbow</option>
            </select>
          </label>
          <label className="block">
            End arrow
            <select
              aria-label="Connector end arrow"
              className="mt-1 w-full rounded border bg-transparent p-1"
              style={{ borderColor: "var(--border)" }}
              value={selectedConnection.endArrow}
              onChange={(e) =>
                onChangeConnection(selectedConnection.id, (conn) => {
                  conn.endArrow = e.target.value as CanvasConnection["endArrow"];
                })
              }
            >
              <option value="NONE">None</option>
              <option value="ARROW">Arrow</option>
              <option value="FILLED_ARROW">Filled arrow</option>
            </select>
          </label>
          <label className="block">
            Start arrow
            <select
              aria-label="Connector start arrow"
              className="mt-1 w-full rounded border bg-transparent p-1"
              style={{ borderColor: "var(--border)" }}
              value={selectedConnection.startArrow}
              onChange={(e) =>
                onChangeConnection(selectedConnection.id, (conn) => {
                  conn.startArrow = e.target.value as CanvasConnection["startArrow"];
                })
              }
            >
              <option value="NONE">None</option>
              <option value="ARROW">Arrow</option>
              <option value="FILLED_ARROW">Filled arrow</option>
            </select>
          </label>
          {onDeleteConnection ? (
            <button
              type="button"
              aria-label="Delete connector"
              className="rounded border px-2 py-1 text-red-600"
              style={{ borderColor: "var(--border)" }}
              onClick={() => onDeleteConnection(selectedConnection.id)}
            >
              Delete connector
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
