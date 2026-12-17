"use client";

import type { JSX } from "react";
import type { Editor } from "@tiptap/core";
import { BubbleMenu } from "@tiptap/react/menus";

/**
 * 3.4.3: selection (bubble) toolbar for inline formatting. AI selection
 * actions (3.4.7) will extend this surface; formatting only here.
 */
export function SelectionToolbar({ editor }: { editor: Editor | null }): JSX.Element | null {
  if (!editor) return null;
  const btn = "rounded px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800";
  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 6 }}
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
    </BubbleMenu>
  );
}
