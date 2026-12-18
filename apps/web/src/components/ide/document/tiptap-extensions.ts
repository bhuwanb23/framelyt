"use client";

import { Extension, Node, type Editor } from "@tiptap/core";
import {
  Suggestion,
  type SuggestionKeyDownProps,
  type SuggestionOptions,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { DOCUMENT_BLOCK_NODE_TYPES } from "@onesource/shared";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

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
  "reference",
  "embeddedArtifact",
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

// --- 3.4.9/3.4.10: Product Brain reference + citation chips ----------------
// Rendered as plain (non-React) HTML so the atom round-trips through
// ProseMirror JSON untouched; click handling lives in the editor
// component (editorProps) and opens the linked entity tab. A citation
// is the same node carrying excerpt/sourceVersion attrs.

export const ReferenceNode = Node.create({
  name: "reference",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      entityId: { default: "" },
      entityType: { default: null },
      label: { default: "" },
      // 3.4.14: baseline entity version stamped server-side on save.
      entityVersion: { default: null },
      sourceVersion: { default: null },
      sourceLocation: { default: null },
      excerpt: { default: null },
      verificationStatus: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-reference-chip]" }];
  },
  renderHTML({ node }) {
    const isCitation = Boolean(node.attrs.excerpt) || node.attrs.sourceVersion != null;
    const text =
      typeof node.attrs.label === "string" && node.attrs.label ? node.attrs.label : "Reference";
    return [
      "div",
      {
        "data-reference-chip": "",
        "data-entity-id": typeof node.attrs.entityId === "string" ? node.attrs.entityId : "",
        class: isCitation ? "doc-citation-chip" : "doc-reference-chip",
      },
      isCitation ? `❝ ${text}` : text,
    ];
  },
});

// --- 3.4.13: AI suggestion block tints (PM decorations) ---------------------
// DOM class patching proved unreliable in this editor: the view
// recreates block nodes during autosave setContent/reconciliation,
// wiping foreign classes within milliseconds (and a
// MutationObserver re-apply loop starved the main thread). PM node
// decorations are rendered by the view itself, so they survive
// transactions; positions are mapped through edits and recomputed
// when the tint map changes.

/** blockId -> CSS class ("doc-ai-modified" | "doc-ai-delete"). */
export type AiBlockTintMap = Record<string, string>;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    aiBlockTint: {
      setAiBlockTint: (tints: AiBlockTintMap) => ReturnType;
    };
  }
}

interface AiTintState {
  tints: AiBlockTintMap;
  decos: DecorationSet;
}

const aiTintPluginKey = new PluginKey<AiTintState>("aiBlockTint");

function buildTintDecos(doc: PMNode, tints: AiBlockTintMap): DecorationSet {
  const decos: Decoration[] = [];
  const ranges: Array<{ from: number; to: number }> = [];
  doc.descendants((node, pos) => {
    const id = node.attrs?.id;
    if (typeof id !== "string" || !tints[id]) return true;
    const from = pos;
    const to = pos + node.nodeSize;
    // PM rejects overlapping node decorations; keep the outermost/first.
    if (ranges.some((r) => from < r.to && to > r.from)) return true;
    ranges.push({ from, to });
    decos.push(Decoration.node(from, to, { class: tints[id] as string }));
    return false;
  });
  return DecorationSet.create(doc, decos);
}

export const AiBlockTintExtension = Extension.create({
  name: "aiBlockTint",
  addCommands() {
    return {
      setAiBlockTint:
        (tints: AiBlockTintMap) =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(aiTintPluginKey, tints));
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<AiTintState>({
        key: aiTintPluginKey,
        state: {
          init: (_config, state) => ({
            tints: {},
            decos: buildTintDecos(state.doc, {}),
          }),
          apply: (tr, old, _oldState, newState) => {
            const meta = tr.getMeta(aiTintPluginKey) as AiBlockTintMap | undefined;
            if (meta) {
              return { tints: meta, decos: buildTintDecos(newState.doc, meta) };
            }
            return { tints: old.tints, decos: old.decos.map(tr.mapping, newState.doc) };
          },
        },
        props: {
          decorations: (state) => aiTintPluginKey.getState(state)?.decos ?? DecorationSet.empty,
        },
      }),
    ];
  },
});

// --- 3.4.18: find & replace (search decorations) ------------------------------
// Same meta-driven plugin pattern as AiBlockTint: query/current ride
// transaction meta, matches recompute on doc change while a query is
// active. Matches are per-text-node (cannot span nodes) — acceptable
// v1. Replace operations run from the editor component against
// current plugin state.

export interface SearchMatch {
  from: number;
  to: number;
}

interface DocumentSearchState {
  query: string;
  matches: SearchMatch[];
  current: number;
  decos: DecorationSet;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    documentSearch: {
      setSearchQuery: (query: string) => ReturnType;
      findNext: () => ReturnType;
      findPrevious: () => ReturnType;
    };
  }
}

const searchPluginKey = new PluginKey<DocumentSearchState>("documentSearch");

function computeMatches(doc: PMNode, query: string): SearchMatch[] {
  if (!query) return [];
  const needle = query.toLowerCase();
  const matches: SearchMatch[] = [];
  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      const haystack = node.text.toLowerCase();
      let idx = haystack.indexOf(needle);
      while (idx >= 0) {
        matches.push({ from: pos + idx, to: pos + idx + needle.length });
        idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
      }
    }
    return true;
  });
  return matches;
}

function buildSearchDecos(doc: PMNode, matches: SearchMatch[], current: number): DecorationSet {
  return DecorationSet.create(
    doc,
    matches.map((m, i) =>
      Decoration.inline(m.from, m.to, {
        class: i === current ? "doc-find-current" : "doc-find-match",
      }),
    ),
  );
}

/** Read current find state for the editor UI (counts, current match). */
export function getDocumentSearchState(
  editor: Editor,
): { query: string; matches: SearchMatch[]; current: number } | null {
  const state = searchPluginKey.getState(editor.view.state);
  if (!state) return null;
  return { query: state.query, matches: state.matches, current: state.current };
}

export const SearchExtension = Extension.create({
  name: "documentSearch",
  addCommands() {
    return {
      setSearchQuery:
        (query: string) =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(searchPluginKey, { query }));
          return true;
        },
      findNext:
        () =>
        ({ editor, tr, dispatch }) => {
          const state = searchPluginKey.getState(editor.view.state);
          if (!state || state.matches.length === 0) return false;
          const next = (state.current + 1) % state.matches.length;
          const match = state.matches[next]!;
          if (dispatch) {
            dispatch(
              tr
                .setSelection(TextSelection.create(tr.doc, match.from, match.to))
                .scrollIntoView()
                .setMeta(searchPluginKey, { current: next }),
            );
          }
          return true;
        },
      findPrevious:
        () =>
        ({ editor, tr, dispatch }) => {
          const state = searchPluginKey.getState(editor.view.state);
          if (!state || state.matches.length === 0) return false;
          const prev = (state.current - 1 + state.matches.length) % state.matches.length;
          const match = state.matches[prev]!;
          if (dispatch) {
            dispatch(
              tr
                .setSelection(TextSelection.create(tr.doc, match.from, match.to))
                .scrollIntoView()
                .setMeta(searchPluginKey, { current: prev }),
            );
          }
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<DocumentSearchState>({
        key: searchPluginKey,
        state: {
          init: () => ({ query: "", matches: [], current: 0, decos: DecorationSet.empty }),
          apply: (tr, old, _oldState, newState) => {
            const meta = tr.getMeta(searchPluginKey) as
              { query?: string; current?: number } | undefined;
            if (meta && typeof meta.query === "string") {
              if (!meta.query) {
                return { query: "", matches: [], current: 0, decos: DecorationSet.empty };
              }
              const matches = computeMatches(newState.doc, meta.query);
              return {
                query: meta.query,
                matches,
                current: 0,
                decos: buildSearchDecos(newState.doc, matches, 0),
              };
            }
            if (meta && typeof meta.current === "number") {
              const current =
                old.matches.length === 0
                  ? 0
                  : ((meta.current % old.matches.length) + old.matches.length) % old.matches.length;
              return {
                ...old,
                current,
                decos: buildSearchDecos(newState.doc, old.matches, current),
              };
            }
            if (tr.docChanged && old.query) {
              const matches = computeMatches(newState.doc, old.query);
              const current = matches.length ? Math.min(old.current, matches.length - 1) : 0;
              return {
                query: old.query,
                matches,
                current,
                decos: buildSearchDecos(newState.doc, matches, current),
              };
            }
            return { ...old, decos: old.decos.map(tr.mapping, newState.doc) };
          },
        },
        props: {
          decorations: (state) => searchPluginKey.getState(state)?.decos ?? DecorationSet.empty,
        },
      }),
    ];
  },
});

// --- 3.4.11: embedded artifact cards ---------------------------------------

export const EmbeddedArtifactNode = Node.create({
  name: "embeddedArtifact",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      artifactId: { default: "" },
      pinnedVersion: { default: null },
      label: { default: null },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-embed-chip]" }];
  },
  renderHTML({ node }) {
    const label =
      typeof node.attrs.label === "string" && node.attrs.label
        ? node.attrs.label
        : "Embedded artifact";
    const version =
      typeof node.attrs.pinnedVersion === "number" ? `v${node.attrs.pinnedVersion}` : "live";
    return [
      "div",
      {
        "data-embed-chip": "",
        "data-artifact-id": typeof node.attrs.artifactId === "string" ? node.attrs.artifactId : "",
        class: "doc-embed-chip",
      },
      `${label} · ${version}`,
    ];
  },
});
