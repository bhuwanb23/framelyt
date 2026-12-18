"use client";

import type { JSX } from "react";
import type { Editor } from "@tiptap/core";
import { BubbleMenu } from "@tiptap/react/menus";

/**
 * 3.4.3: selection (bubble) toolbar for inline formatting.
 * 3.4.7: "Ask AI" opens the inline-edit panel for the current selection.
 */
export function SelectionToolbar({
  editor,
  onAskAi,
}: {
  editor: Editor | null;
  onAskAi?: () => void;
}): JSX.Element | null {
  if (!editor) return null;
  const btn = "rounded px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800";
  // 3.4.18: table controls appear when the cursor is inside a table
  // (even with an empty selection); formatting/Ask AI need a selection.
  const inTable = editor.isActive("table");
  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 6 }}
      shouldShow={({ editor: ed }) => ed.isActive("table") || !ed.state.selection.empty}
      className="flex items-center gap-0.5 rounded border bg-white px-1 py-0.5 shadow dark:bg-neutral-900"
      style={{ borderColor: "var(--border)" }}
    >
      <button
        type="button"
        className={btn}
        aria-label="Bold selection"
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        B
      </button>
      <button
        type="button"
        className={btn}
        aria-label="Italic selection"
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        I
      </button>
      <button
        type="button"
        className={btn}
        aria-label="Underline selection"
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        U
      </button>
      <button
        type="button"
        className={btn}
        aria-label="Link selection"
        onClick={() => {
          const url = window.prompt("Link URL", "https://");
          if (url?.trim()) editor.chain().focus().setLink({ href: url.trim() }).run();
          else if (url === "") editor.chain().focus().unsetLink().run();
        }}
      >
        Link
      </button>
      {onAskAi ? (
        <button
          type="button"
          className={btn}
          aria-label="Ask AI about selection"
          onClick={() => onAskAi()}
        >
          Ask AI
        </button>
      ) : null}
      {inTable ? (
        <>
          <button
            type="button"
            className={btn}
            aria-label="Add table row"
            onClick={() => editor.chain().focus().addRowAfter().run()}
          >
            +Row
          </button>
          <button
            type="button"
            className={btn}
            aria-label="Add table column"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            +Col
          </button>
          <button
            type="button"
            className={btn}
            aria-label="Delete table row"
            onClick={() => editor.chain().focus().deleteRow().run()}
          >
            −Row
          </button>
          <button
            type="button"
            className={btn}
            aria-label="Delete table column"
            onClick={() => editor.chain().focus().deleteColumn().run()}
          >
            −Col
          </button>
          <button
            type="button"
            className={btn}
            aria-label="Delete table"
            onClick={() => editor.chain().focus().deleteTable().run()}
          >
            Del table
          </button>
        </>
      ) : null}
    </BubbleMenu>
  );
}
