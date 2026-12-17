"use client";

import type { JSX } from "react";
import type { Editor } from "@tiptap/core";

/**
 * 3.4.3: document formatting toolbar. Buttons toggle Tiptap commands and
 * reflect active state (parent re-renders on editor transactions via
 * `tick`). Link/image use the browser prompt — deliberate minimal UX for
 * the foundation; richer pickers belong to later subphases.
 */
export function EditorToolbar({ editor }: { editor: Editor | null }): JSX.Element | null {
  if (!editor) return null;

  const btn =
    "rounded border px-2 py-1 text-xs hover:bg-neutral-100 disabled:opacity-40 dark:hover:bg-neutral-800";
  const active = "bg-neutral-200 font-semibold dark:bg-neutral-700";

  const setLink = (): void => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL", previous ?? "https://");
    if (url === null) return;
    if (url.trim() === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  const insertImage = (): void => {
    const url = window.prompt("Image URL");
    if (url?.trim()) editor.chain().focus().setImage({ src: url.trim() }).run();
  };

  return (
    <div className="flex flex-wrap items-center gap-1" aria-label="Document formatting">
      <button
        type="button"
        className={`${btn} ${editor.isActive("heading", { level: 1 }) ? active : ""}`}
        aria-label="Heading 1"
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
      >
        H1
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("heading", { level: 2 }) ? active : ""}`}
        aria-label="Heading 2"
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        H2
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("heading", { level: 3 }) ? active : ""}`}
        aria-label="Heading 3"
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
      >
        H3
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("bold") ? active : ""}`}
        aria-label="Bold"
        aria-pressed={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        Bold
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("italic") ? active : ""}`}
        aria-label="Italic"
        aria-pressed={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        Italic
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("underline") ? active : ""}`}
        aria-label="Underline"
        aria-pressed={editor.isActive("underline")}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        Underline
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("bulletList") ? active : ""}`}
        aria-label="Bullet list"
        aria-pressed={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        Bullets
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("orderedList") ? active : ""}`}
        aria-label="Numbered list"
        aria-pressed={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        Numbered
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("taskList") ? active : ""}`}
        aria-label="Checklist"
        aria-pressed={editor.isActive("taskList")}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        Checklist
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("blockquote") ? active : ""}`}
        aria-label="Quote"
        aria-pressed={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        Quote
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive("codeBlock") ? active : ""}`}
        aria-label="Code block"
        aria-pressed={editor.isActive("codeBlock")}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        Code
      </button>
      <button type="button" className={btn} aria-label="Insert link" onClick={setLink}>
        Link
      </button>
      <button
        type="button"
        className={btn}
        aria-label="Insert table"
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
      >
        Table
      </button>
      <button type="button" className={btn} aria-label="Insert image" onClick={insertImage}>
        Image
      </button>
      <span className="mx-1 h-4 w-px" style={{ background: "var(--border)" }} aria-hidden />
      <button
        type="button"
        className={`${btn} ${editor.isActive({ textAlign: "left" }) ? active : ""}`}
        aria-label="Align left"
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
      >
        Left
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive({ textAlign: "center" }) ? active : ""}`}
        aria-label="Align center"
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
      >
        Center
      </button>
      <button
        type="button"
        className={`${btn} ${editor.isActive({ textAlign: "right" }) ? active : ""}`}
        aria-label="Align right"
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
      >
        Right
      </button>
    </div>
  );
}
