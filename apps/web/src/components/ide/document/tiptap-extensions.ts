"use client";

import { Extension, type Editor } from "@tiptap/core";
import {
  Suggestion,
  type SuggestionKeyDownProps,
  type SuggestionOptions,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { DOCUMENT_BLOCK_NODE_TYPES } from "@onesource/shared";

/**
 * 3.4.3: Tiptap extensions for the Document Studio editor.
 * - BlockId: global `id` attribute on block nodes (rendered as
 *   data-block-id) so server validation and later AI/comment features
 *   can address blocks stably (3.4.2 contract).
 * - SlashMenu: "/" suggestion popup for block insertion.
 */

const BLOCK_TYPES_WITH_ID = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "table",
  "image",
];

export const BlockIdExtension = Extension.create({
  name: "blockId",
  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES_WITH_ID,
        attributes: {
          id: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-block-id"),
            renderHTML: (attributes) =>
              typeof attributes.id === "string" && attributes.id
                ? { "data-block-id": attributes.id }
                : {},
          },
        },
      },
    ];
  },
});

function newBlockId(): string {
  return typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `block-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Fill missing-or-duplicate block ids in one transaction before
 * serializing for save, so the stored JSON always satisfies server
 * block-id validation. Splitting a block inherits its attrs (including
 * id) in ProseMirror, hence the duplicate check: the first occurrence
 * keeps its id, later ones get fresh ids. Unique existing ids are
 * never changed.
 */
export function ensureBlockIds(editor: Editor): void {
  const { doc, tr } = editor.view.state;
  const seen = new Set<string>();
  let changed = false;
  doc.descendants((node, pos) => {
    if (!DOCUMENT_BLOCK_NODE_TYPES.has(node.type.name)) return;
    const id = node.attrs.id;
    if (typeof id === "string" && id.trim() !== "" && !seen.has(id)) {
      seen.add(id);
      return;
    }
    const fresh = newBlockId();
    seen.add(fresh);
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: fresh });
    changed = true;
  });
  if (changed) editor.view.dispatch(tr);
}

// --- Slash menu -----------------------------------------------------------

interface SlashItem {
  id: string;
  label: string;
  hint: string;
  run: (editor: Editor, range: { from: number; to: number }) => void;
}

const SLASH_ITEMS: SlashItem[] = [
  {
    id: "heading1",
    label: "Heading 1",
    hint: "Large section title",
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 1 }).run(),
  },
  {
    id: "heading2",
    label: "Heading 2",
    hint: "Section title",
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 2 }).run(),
  },
  {
    id: "paragraph",
    label: "Text",
    hint: "Plain paragraph",
    run: (editor, range) => editor.chain().focus().deleteRange(range).setNode("paragraph").run(),
  },
  {
    id: "bulletList",
    label: "Bullet list",
    hint: "Unordered list",
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    id: "orderedList",
    label: "Numbered list",
    hint: "Ordered list",
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    id: "taskList",
    label: "Checklist",
    hint: "Task list with checkboxes",
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    id: "blockquote",
    label: "Quote",
    hint: "Blockquote",
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    id: "codeBlock",
    label: "Code block",
    hint: "Monospace block",
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    id: "table",
    label: "Table",
    hint: "3 × 3 table with header",
    run: (editor, range) =>
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    id: "divider",
    label: "Divider",
    hint: "Horizontal rule",
    run: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

type SlashProps = SuggestionProps<SlashItem>;

function positionPopup(popup: HTMLDivElement, props: SlashProps): void {
  const rect = props.clientRect?.();
  if (!rect) return;
  popup.style.left = `${rect.left}px`;
  popup.style.top = `${rect.bottom + 6}px`;
}

function renderSlashMenu() {
  let popup: HTMLDivElement | null = null;
  let selected = 0;
  let currentProps: SlashProps | null = null;

  const paint = (props: SlashProps): void => {
    if (!popup) return;
    popup.replaceChildren(
      ...props.items.map((item, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `block w-full px-3 py-1.5 text-left text-sm ${
          index === selected ? "bg-neutral-100 dark:bg-neutral-800" : ""
        }`;
        button.setAttribute("role", "option");
        button.setAttribute("aria-selected", String(index === selected));
        const label = document.createElement("span");
        label.className = "font-medium";
        label.textContent = item.label;
        const hint = document.createElement("span");
        hint.className = "ml-2 text-xs opacity-60";
        hint.textContent = item.hint;
        button.append(label, hint);
        button.addEventListener("mousedown", (event) => {
          event.preventDefault();
          props.command(item);
        });
        return button;
      }),
    );
    if (props.items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "px-3 py-1.5 text-sm opacity-60";
      empty.textContent = "No matching block";
      popup.append(empty);
    }
  };

  return {
    onStart(props: SlashProps) {
      currentProps = props;
      selected = 0;
      popup = document.createElement("div");
      popup.className =
        "fixed z-50 min-w-52 overflow-hidden rounded border bg-white shadow-lg dark:bg-neutral-900";
      popup.setAttribute("role", "listbox");
      popup.setAttribute("aria-label", "Block menu");
      document.body.append(popup);
      positionPopup(popup, props);
      paint(props);
    },
    onUpdate(props: SlashProps) {
      currentProps = props;
      selected = Math.min(selected, Math.max(0, props.items.length - 1));
      if (popup) {
        positionPopup(popup, props);
        paint(props);
      }
    },
    onKeyDown(props: SuggestionKeyDownProps): boolean {
      if (!currentProps) return false;
      if (props.event.key === "ArrowDown") {
        selected = Math.min(currentProps.items.length - 1, selected + 1);
        paint(currentProps);
        return true;
      }
      if (props.event.key === "ArrowUp") {
        selected = Math.max(0, selected - 1);
        paint(currentProps);
        return true;
      }
      if (props.event.key === "Enter") {
        const item = currentProps.items[selected];
        if (item) currentProps.command(item);
        return true;
      }
      return false;
    },
    onExit() {
      popup?.remove();
      popup = null;
      currentProps = null;
    },
  };
}

const slashPluginOptions: Omit<SuggestionOptions<SlashItem>, "editor"> = {
  char: "/",
  allowedPrefixes: [" ", "\n"],
  startOfLine: false,
  items: ({ query }) => {
    const q = query.trim().toLowerCase();
    return q
      ? SLASH_ITEMS.filter(
          (item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q),
        )
      : SLASH_ITEMS;
  },
  command: ({ editor, range, props }) => {
    (props as SlashItem).run(editor, range);
  },
  render: renderSlashMenu,
};

/**
 * Tiptap v3 exposes Suggestion as a plugin factory (not an Extension
 * subclass), so wrap it in a thin Extension.
 */
export const SlashMenu = Extension.create({
  name: "slashMenu",
  addProseMirrorPlugins() {
    return [Suggestion<SlashItem>({ ...slashPluginOptions, editor: this.editor })];
  },
});
