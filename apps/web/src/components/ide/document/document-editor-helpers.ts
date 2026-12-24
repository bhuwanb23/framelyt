"use client";

import type { Editor } from "@tiptap/core";

import {
  DOCUMENT_BLOCK_NODE_TYPES,
  proseMirrorNodeText,
  type ProseMirrorNodeLike,
  type SuggestEditResultDto,
} from "@onesource/shared";

import { type AiBlockTintMap } from "./tiptap-extensions";

// Split from document-editor.tsx by the Validation & Refactor Sweep
// (S3b, doc 180): verbatim move of the module-level helpers.

/**
 * 3.4.9–3.4.11: paint resolution states onto chip DOM nodes (missing
 * references and unsupported/stale citations warn; outdated embeds get
 * an "Update available" badge; broken embeds look disabled). Node views
 * are plain renderHTML, so styling is applied after load by block id.
 */
export function patchResolutionStyles(
  refs: { blockId: string; entityId: string; found: boolean }[],
  cits: { blockId: string; sourceId: string; status: string }[],
  embeds: { blockId: string; artifactId: string; state: string }[],
): void {
  const byBlock = (blockId: string): Element | null =>
    blockId ? document.querySelector(`[data-block-id="${CSS.escape(blockId)}"]`) : null;
  const byChipId = (selector: string, id: string): Element | null =>
    id
      ? document.querySelector(
          `${selector}[data-entity-id="${CSS.escape(id)}"], ${selector}[data-artifact-id="${CSS.escape(id)}"]`,
        )
      : null;
  for (const r of refs) {
    if (!r.found)
      (byBlock(r.blockId) ?? byChipId("[data-reference-chip]", r.entityId))?.classList.add(
        "doc-chip-warn",
      );
  }
  for (const c of cits) {
    if (c.status !== "supported")
      (byBlock(c.blockId) ?? byChipId("[data-reference-chip]", c.sourceId))?.classList.add(
        "doc-chip-warn",
      );
  }
  for (const e of embeds) {
    const el = byBlock(e.blockId) ?? byChipId("[data-embed-chip]", e.artifactId);
    if (!el) continue;
    if (e.state === "outdated" && !el.querySelector(".doc-embed-badge")) {
      const badge = document.createElement("span");
      badge.className = "doc-embed-badge";
      badge.textContent = "Update available";
      el.append(" ", badge);
    }
    if (e.state === "missing" || e.state === "forbidden") el.classList.add("doc-chip-broken");
  }
}

/**
 * 3.4.13: block-id -> tint class map for the AiBlockTint PM decorations
 * (amber = modified/insert anchor, red = delete). Decorations render
 * from editor state, so they survive the view recreating block DOM
 * nodes — unlike the earlier DOM class patch, which the view wiped
 * within milliseconds (and whose MutationObserver re-apply loop
 * starved the main thread; see tiptap-extensions.ts).
 */
export function aiTintMapFor(ops: SuggestEditResultDto["ops"]): AiBlockTintMap {
  const tints: AiBlockTintMap = {};
  for (const op of ops) {
    if (op.blockId) {
      tints[op.blockId] = op.type === "delete_block" ? "doc-ai-delete" : "doc-ai-modified";
    }
  }
  return tints;
}

/** 3.4.13: reconstruct proposed block texts for the side-by-side view. */
export function proposedBlockTexts(
  base: ProseMirrorNodeLike,
  ops: SuggestEditResultDto["ops"],
  editedTexts: Record<number, string>,
): string[] {
  const blocks = (base.content ?? []).map((node) => ({
    id: typeof node.attrs?.id === "string" ? node.attrs.id : "",
    text: proseMirrorNodeText(node),
  }));
  const out: { id: string; text: string }[] = [];
  for (const block of blocks) {
    const matching = ops
      .map((op, index) => ({ op, index }))
      .filter(({ op }) => op.blockId === block.id);
    let current: string | null = block.text;
    const inserts: string[] = [];
    for (const { op, index } of matching) {
      if (op.type === "delete_block") current = null;
      if (op.type === "replace_block") current = editedTexts[index] ?? op.afterText;
      if (op.type === "insert_after") inserts.push(editedTexts[index] ?? op.afterText);
    }
    if (current !== null) out.push({ id: block.id, text: current });
    for (const text of inserts) out.push({ id: "", text });
  }
  return out.map((b) => b.text);
}

export function scrollToBlock(blockId: string): void {
  if (!blockId) return;
  document
    .querySelector(`[data-block-id="${CSS.escape(blockId)}"]`)
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
}

/** 3.4.7: stable block ids intersecting the current editor selection. */
export function selectedBlockIds(ed: Editor): string[] {
  const { from, to } = ed.state.selection;
  const ids: string[] = [];
  ed.state.doc.descendants((node, pos) => {
    if (DOCUMENT_BLOCK_NODE_TYPES.has(node.type.name)) {
      const end = pos + node.nodeSize;
      if (end > from && pos < to) {
        const id = node.attrs.id;
        if (typeof id === "string" && id && !ids.includes(id)) ids.push(id);
      }
    }
    return true;
  });
  return ids;
}
