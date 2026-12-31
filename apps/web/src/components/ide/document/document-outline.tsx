"use client";

import type { JSX } from "react";
import type { Editor } from "@tiptap/core";
import type { ProseMirrorNode } from "@onesource/shared";

export interface OutlineEntry {
  id: string;
  level: number;
  text: string;
  pos: number;
}

function nodeText(node: ProseMirrorNode): string {
  if (typeof node.text === "string") return node.text;
  return (node.content ?? []).map(nodeText).join("");
}

/** Walk the editor doc (with positions) collecting headings. */
export function outlineFromDoc(editor: Editor | null): OutlineEntry[] {
  if (!editor) return [];
  const entries: OutlineEntry[] = [];
  editor.view.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const level = typeof node.attrs.level === "number" ? node.attrs.level : 2;
      const id = typeof node.attrs.id === "string" ? node.attrs.id : `pos-${pos}`;
      entries.push({
        id,
        level,
        text: nodeText(node.toJSON() as ProseMirrorNode).trim() || "(untitled)",
        pos,
      });
    }
  });
  return entries;
}

/**
 * 3.4.3: document outline (headings TOC). Clicking an entry scrolls the
 * heading into view and places the cursor there.
 */
export function DocumentOutline({
  editor,
  entries,
}: {
  editor: Editor | null;
  entries: OutlineEntry[];
}): JSX.Element {
  return (
    <nav
      aria-label="Document outline"
      className="m-3 w-52 shrink-0 self-start overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest p-3"
    >
      <p className="text-xs font-semibold tracking-wide text-on-surface-variant">OUTLINE</p>
      {entries.length === 0 ? (
        <p className="mt-2 text-xs text-on-surface-variant">Headings you add will appear here.</p>
      ) : (
        <ul className="mt-2 space-y-0.5">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="block w-full truncate rounded-lg px-1.5 py-1 text-left text-xs text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                style={{ paddingLeft: `${6 + (entry.level - 1) * 12}px` }}
                aria-label={`Go to heading ${entry.text}`}
                onClick={() => {
                  if (!editor) return;
                  (editor.view.nodeDOM(entry.pos) as HTMLElement | null)?.scrollIntoView({
                    block: "start",
                  });
                  editor
                    .chain()
                    .focus()
                    .setTextSelection(Math.min(entry.pos + 1, editor.state.doc.content.size))
                    .run();
                }}
              >
                {entry.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
