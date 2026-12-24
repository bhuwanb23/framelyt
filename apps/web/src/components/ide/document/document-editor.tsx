"use client";

import { useCallback, useEffect, useReducer, useRef, useState, type JSX } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableCell } from "@tiptap/extension-table-cell";
import { TaskList } from "@tiptap/extension-task-list";
import { TaskItem } from "@tiptap/extension-task-item";
import { TextAlign } from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Image } from "@tiptap/extension-image";
import {
  diffProseMirrorBlocks,
  DOCUMENT_BLOCK_NODE_TYPES,
  documentEditActionSchema,
  proseMirrorNodeText,
  type ArtifactDto,
  type BlockDiff,
  type ProseMirrorNodeLike,
  type ArtifactRevisionDto,
  type CitationResolutionDto,
  type DocumentBranchCompareDto,
  type DocumentBranchDto,
  type DocumentCommentDto,
  type DocumentDto,
  type DocumentEditAction,
  type DocumentExportFormat,
  type DocumentImpactEntryDto,
  type ImportDocumentRequestInput,
  type ProductEntityDto,
  type QualityReportDto,
  type SearchResultDto,
  type StagedChangeDto,
  type SuggestEditResultDto,
} from "@onesource/shared";
import { ApiError, apiFetch } from "@/lib/api-client";
import {
  applyPartialSuggestion,
  compareDocumentBranch,
  createDocumentBranch,
  createDocumentComment,
  generateSection,
  getCitationResolutions,
  getDocument,
  getDocumentImpact,
  exportDocument,
  getEmbedResolutions,
  getLatestQualityReport,
  importDocument,
  getReferenceResolutions,
  getReviewHistory,
  labelDocumentVersion,
  listDocumentBranches,
  listDocumentComments,
  replyDocumentComment,
  resolveQualityFinding,
  setDocumentCommentResolved,
  runQualityReport,
  reviseSuggestion,
  suggestEdit,
  updateDocument,
} from "@/lib/api/documents";
import { useIde } from "@/features/ide/state/ide-context";
import {
  AiBlockTintExtension,
  BlockIdExtension,
  EmbeddedArtifactNode,
  ReferenceNode,
  SearchExtension,
  SlashMenu,
  ensureBlockIds,
  getDocumentSearchState,
  type AiBlockTintMap,
} from "./tiptap-extensions";
import { EditorToolbar } from "./editor-toolbar";
import { ConvertToDiagramButton } from "./convert-to-diagram-button";
import { InsertCanvasEmbedButton } from "../canvas/canvas-embed-button";
import { CanvasEmbedRenderer } from "../canvas/canvas-embed-renderer";
import { SelectionToolbar } from "./selection-toolbar";
import { DocumentOutline, outlineFromDoc, type OutlineEntry } from "./document-outline";
import { SaveStatus, type SaveStatusKind } from "./save-status";
import { OpenInGraphButton } from "@/components/ide/graph/open-in-graph-button";

/**
 * 3.4.9–3.4.11: paint resolution states onto chip DOM nodes (missing
 * references and unsupported/stale citations warn; outdated embeds get
 * an "Update available" badge; broken embeds look disabled). Node views
 * are plain renderHTML, so styling is applied after load by block id.
 */
function patchResolutionStyles(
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
function aiTintMapFor(ops: SuggestEditResultDto["ops"]): AiBlockTintMap {
  const tints: AiBlockTintMap = {};
  for (const op of ops) {
    if (op.blockId) {
      tints[op.blockId] = op.type === "delete_block" ? "doc-ai-delete" : "doc-ai-modified";
    }
  }
  return tints;
}

/** 3.4.13: reconstruct proposed block texts for the side-by-side view. */
function proposedBlockTexts(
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

function scrollToBlock(blockId: string): void {
  if (!blockId) return;
  document
    .querySelector(`[data-block-id="${CSS.escape(blockId)}"]`)
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
}

/** 3.4.7: stable block ids intersecting the current editor selection. */
function selectedBlockIds(ed: Editor): string[] {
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

/**
 * 3.4.3: Tiptap rich-text document editor.
 * Loads the Document DTO (artifact + metadata), edits ProseMirror JSON,
 * and autosaves debounced through the revision-aware documents API.
 * A stale save (409) shows a conflict banner — local text is kept and
 * never silently overwritten (same semantics as the generic editor).
 * Dirty state is reported to IdeContext so tabs/Ctrl+S/close flows work.
 */
export function DocumentEditor({ artifactId }: { artifactId: string }): JSX.Element {
  const ide = useIde();
  const tabId = `artifact:${artifactId}`;
  const [saved, setSaved] = useState<DocumentDto | null>(null);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatusKind>("saved");
  const [conflict, setConflict] = useState(false);
  const [saveError, setSaveError] = useState("");
  // 3.4.17: export/import controls.
  const [exportFormat, setExportFormat] = useState<DocumentExportFormat>("markdown");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState("");
  // 3.4.18: find & replace, focus mode, shortcuts dialog.
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [findStats, setFindStats] = useState<{ count: number; current: number }>({
    count: 0,
    current: 0,
  });
  const [focusMode, setFocusMode] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  // 3.4.4: version history dialog + palette-driven notices.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<ArtifactRevisionDto[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [notice, setNotice] = useState("");
  // 3.4.7: inline AI editing panel.
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiAction, setAiAction] = useState<DocumentEditAction>("REWRITE");
  const [aiInstruction, setAiInstruction] = useState("");
  const [suggestion, setSuggestion] = useState<SuggestEditResultDto | null>(null);
  const [editedTexts, setEditedTexts] = useState<Record<number, string>>({});
  // 3.4.13: per-change acceptance, side-by-side compare, review history.
  const [acceptedOps, setAcceptedOps] = useState<number[]>([]);
  const [aiCompareOpen, setAiCompareOpen] = useState(false);
  const [reviewHistoryRows, setReviewHistoryRows] = useState<StagedChangeDto[] | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  // 3.4.12: block-level compare result for the history dialog.
  const [compareDiffs, setCompareDiffs] = useState<BlockDiff[] | null>(null);
  const [compareTitle, setCompareTitle] = useState("");
  // 3.4.14: Living Documents impact scan results.
  const [impactRows, setImpactRows] = useState<DocumentImpactEntryDto[] | null>(null);
  // 3.4.16: comments panel + drafts.
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<DocumentCommentDto[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  // 3.4.18: lean Document Branches panel (duplicate-backed, read-only compare).
  const [branchesOpen, setBranchesOpen] = useState(false);
  const [branchList, setBranchList] = useState<DocumentBranchDto[]>([]);
  const [branchName, setBranchName] = useState("");
  const [branchCompare, setBranchCompare] = useState<DocumentBranchCompareDto | null>(null);
  const [branchBusy, setBranchBusy] = useState(false);
  // 3.4.15: quality report panel.
  const [qualityOpen, setQualityOpen] = useState(false);
  const [qualityReport, setQualityReport] = useState<QualityReportDto | null>(null);
  const [qualityBusy, setQualityBusy] = useState(false);
  // 3.4.10: evidence sidebar (citation resolutions).
  const [citations, setCitations] = useState<CitationResolutionDto[]>([]);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [, bumpTick] = useReducer((x: number) => x + 1, 0);

  const revisionRef = useRef(1);
  const savedTitleRef = useRef("");
  const savedContentRef = useRef("");
  const titleRef = useRef("");
  const savingRef = useRef(false);
  const conflictRef = useRef(false);
  const applyingRemoteRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveCount = ide.saveRequests[tabId] ?? 0;
  const lastHandledSave = useRef(0);
  // Chip clicks (3.4.9/3.4.11) fire from editorProps handlers created once
  // by useEditor; route them through a ref so they always see fresh ide.
  const ideRef = useRef(ide);
  ideRef.current = ide;
  const projectIdRef = useRef("");

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Table,
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: "Start writing — or type / for blocks" }),
      Image,
      BlockIdExtension,
      SearchExtension,
      SlashMenu,
      AiBlockTintExtension,
      ReferenceNode,
      EmbeddedArtifactNode,
    ],
    editable: false,
    editorProps: {
      attributes: { class: "tiptap document-body", spellcheck: "true" },
      // 3.4.18 smart paste: URL onto a selection becomes a link;
      // multi-line plain text (no HTML flavor) becomes paragraphs.
      handlePaste: (view, event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return false;
        const text = clipboard.getData("text/plain") ?? "";
        const { state } = view;
        const { from, to } = state.selection;
        const trimmed = text.trim();
        if (from !== to && /^https?:\/\/\S+$/.test(trimmed)) {
          const linkMark = state.schema.marks.link?.create({ href: trimmed });
          if (linkMark) {
            view.dispatch(state.tr.addMark(from, to, linkMark));
            return true;
          }
        }
        if (text.includes("\n") && !clipboard.types.includes("text/html")) {
          const parts = text
            .replace(/\r\n?/g, "\n")
            .split(/\n{2,}/)
            .map((chunk) => chunk.trim())
            .filter(Boolean);
          if (parts.length > 1) {
            const nodes = parts.map((part) =>
              state.schema.nodes.paragraph.create(
                null,
                state.schema.text(part.replace(/\n/g, " ")),
              ),
            );
            const tr = state.tr.replaceSelectionWith(nodes[0]!);
            let pos = tr.selection.from + nodes[0]!.nodeSize;
            for (const node of nodes.slice(1)) {
              tr.insert(pos, node);
              pos += node.nodeSize;
            }
            view.dispatch(tr);
            return true;
          }
        }
        return false;
      },
      handleDOMEvents: {
        click: (_view, event) => {
          const target = event.target as HTMLElement | null;
          const refChip = target?.closest?.("[data-reference-chip]");
          if (refChip) {
            const entityId = refChip.getAttribute("data-entity-id") ?? "";
            if (entityId) {
              ideRef.current.openTab({
                kind: "entity",
                id: `entity:${entityId}`,
                title: refChip.textContent?.trim() || "Entity",
                projectId: projectIdRef.current,
              });
              return true;
            }
          }
          const embedChip = target?.closest?.("[data-embed-chip]");
          if (embedChip) {
            const embedArtifactId = embedChip.getAttribute("data-artifact-id") ?? "";
            if (embedArtifactId) {
              ideRef.current.openTab({
                kind: "artifact",
                id: `artifact:${embedArtifactId}`,
                title: (embedChip.textContent?.trim() || "Artifact").split(" · ")[0] || "Artifact",
                projectId: projectIdRef.current,
              });
              return true;
            }
          }
          return false;
        },
      },
    },
    onTransaction: () => bumpTick(),
    onUpdate: ({ editor: ed }) => {
      if (applyingRemoteRef.current) return;
      setOutline(outlineFromDoc(ed));
      const dirty = computeDirty(ed);
      ide.setTabDirty(tabId, dirty);
      setSaveStatus((prev) => (prev === "saving" ? prev : dirty ? "dirty" : "saved"));
      if (dirty) scheduleSave();
    },
    // onUpdate closes over refs only; safe across renders.
  });
  const editorRef = useRef(editor);
  editorRef.current = editor;

  const computeDirty = (ed: NonNullable<typeof editor>): boolean =>
    titleRef.current !== savedTitleRef.current ||
    JSON.stringify(ed.getJSON()) !== savedContentRef.current;

  const scheduleSave = (): void => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => void saveNow(), 1500);
  };

  /**
   * 3.4.9–3.4.11: fetch server resolutions and paint chip states. Reads
   * saved content server-side, so freshly inserted (unsaved) chips pick
   * up styles after the next autosave/load.
   */
  const refreshResolutions = async (): Promise<void> => {
    const [refs, cits, embeds] = await Promise.all([
      getReferenceResolutions(artifactId).catch(() => null),
      getCitationResolutions(artifactId).catch(() => null),
      getEmbedResolutions(artifactId).catch(() => null),
    ]);
    if (cits) setCitations(cits);
    if (refs || cits || embeds) {
      // Retry: chip DOM may mount after the fetch resolves on fast hosts.
      for (const delay of [100, 500, 1200]) {
        setTimeout(() => patchResolutionStyles(refs ?? [], cits ?? [], embeds ?? []), delay);
      }
    }
  };

  // 3.4.20 audit fix: inserting a chip while a previous chip is still
  // node-selected would replace it (PM insertContent replaces the
  // selection). Collapse an atom node-selection to a caret right after
  // the node so consecutive inserts compose instead of destroying the
  // earlier chip (found via the CRM scenario: link → cite replaced
  // the requirement chip).
  const caretAfterAtomSelection = (ed: Editor): void => {
    const { selection } = ed.state;
    if (selection instanceof NodeSelection) {
      ed.chain().focus().setTextSelection(selection.to).run();
    }
  };

  // 3.4.9: link a Product Brain entity (prompt picker; rich picker is
  // 3.4.18 polish). Inserts a `reference` chip block at the cursor.
  const insertReferenceNode = async (): Promise<void> => {
    const ed = editorRef.current;
    const projectId = saved?.projectId;
    if (!ed || !projectId) return;
    const query = window.prompt("Search Product Brain entities by title:");
    if (!query) return;
    const rows = await apiFetch<ProductEntityDto[]>(
      `/projects/${projectId}/entities?includeArchived=true`,
    ).catch(() => [] as ProductEntityDto[]);
    const matches = (rows ?? [])
      .filter((e) => e.title.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 8);
    if (matches.length === 0) {
      setNotice("No entities match that search.");
      return;
    }
    const pick = window.prompt(
      matches.map((e, i) => `${i + 1}. ${e.title} (${e.type})`).join("\n") +
        "\n\nEnter the number to link:",
    );
    const entity = matches[Number(pick) - 1];
    if (!entity) return;
    caretAfterAtomSelection(ed);
    ed.chain()
      .focus()
      .insertContent({
        type: "reference",
        attrs: { entityId: entity.id, entityType: entity.type, label: entity.title },
      })
      .run();
  };

  // 3.4.10: insert a citation from a knowledge search hit (excerpt +
  // source version + location ride along as node attrs).
  const insertCitationNode = async (): Promise<void> => {
    const ed = editorRef.current;
    const projectId = saved?.projectId;
    if (!ed || !projectId) return;
    const query = window.prompt("Search the knowledge base for a citation:");
    if (!query) return;
    const result = await apiFetch<SearchResultDto>(`/projects/${projectId}/search`, {
      method: "POST",
      body: JSON.stringify({ query, mode: "keyword", limit: 5 }),
    }).catch(() => null);
    const hits = (result?.hits ?? []).filter((h) => h.sourceId);
    if (hits.length === 0) {
      setNotice("No knowledge hits with a citable source.");
      return;
    }
    const pick = window.prompt(
      hits.map((h, i) => `${i + 1}. ${h.sourceTitle} — ${h.text.slice(0, 60)}…`).join("\n") +
        "\n\nEnter the number to cite:",
    );
    const hit = hits[Number(pick) - 1];
    if (!hit?.sourceId) return;
    caretAfterAtomSelection(ed);
    ed.chain()
      .focus()
      .insertContent({
        type: "reference",
        attrs: {
          entityId: hit.sourceId,
          label: hit.sourceTitle,
          sourceVersion: hit.sourceVersion,
          sourceLocation: `${hit.sourceKind}:${hit.sourceId}`,
          excerpt: hit.text.slice(0, 280),
        },
      })
      .run();
    void refreshResolutions();
  };

  // 3.4.11: embed a project artifact (live by default, or pinned).
  const insertEmbedNode = async (): Promise<void> => {
    const ed = editorRef.current;
    const projectId = saved?.projectId;
    if (!ed || !projectId) return;
    const query = window.prompt("Search project artifacts by title to embed:");
    if (!query) return;
    const rows = await apiFetch<ArtifactDto[]>(`/projects/${projectId}/artifacts`).catch(
      () => [] as ArtifactDto[],
    );
    const matches = (rows ?? [])
      .filter((a) => a.title.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 8);
    if (matches.length === 0) {
      setNotice("No artifacts match that search.");
      return;
    }
    const pick = window.prompt(
      matches.map((a, i) => `${i + 1}. ${a.title} (${a.type}, v${a.currentVersion})`).join("\n") +
        "\n\nEnter the number to embed:",
    );
    const artifact = matches[Number(pick) - 1];
    if (!artifact) return;
    const pinAnswer = window.prompt("Pin to a version number, or leave blank to embed live:");
    const pinNumber = pinAnswer?.trim() ? Number(pinAnswer) : null;
    const pinnedVersion =
      pinNumber !== null && Number.isInteger(pinNumber) && pinNumber >= 1 ? pinNumber : null;
    caretAfterAtomSelection(ed);
    ed.chain()
      .focus()
      .insertContent({
        type: "embeddedArtifact",
        attrs: { artifactId: artifact.id, pinnedVersion, label: artifact.title },
      })
      .run();
    void refreshResolutions();
  };

  // 3.6.18: insert a live/pinned canvas embed (rendered by CanvasEmbedRenderer).
  const insertCanvasEmbedNode = (
    embedArtifactId: string,
    pinnedVersion: number | null,
    label: string,
  ): void => {
    const ed = editorRef.current;
    if (!ed) return;
    caretAfterAtomSelection(ed);
    ed.chain()
      .focus()
      .insertContent({
        type: "embeddedArtifact",
        attrs: { artifactId: embedArtifactId, pinnedVersion, label },
      })
      .run();
    void refreshResolutions();
  };

  const getEditorDom = useCallback(() => editorRef.current?.view?.dom ?? null, []);

  const applyRemote = (dto: DocumentDto, silentSaveIfIdsAdded: boolean): void => {
    const ed = editorRef.current;
    projectIdRef.current = dto.projectId;
    revisionRef.current = dto.currentRevision;
    savedTitleRef.current = dto.title;
    titleRef.current = dto.title;
    setSaved(dto);
    setTitle(dto.title);
    setConflict(false);
    conflictRef.current = false;
    setSaveError("");
    if (ed) {
      applyingRemoteRef.current = true;
      let parsed: unknown = undefined;
      try {
        parsed = JSON.parse(dto.content);
      } catch {
        parsed = undefined;
      }
      ed.commands.setContent(parsed ?? "", { emitUpdate: false });
      ed.setEditable(dto.status !== "ARCHIVED");
      ensureBlockIds(ed);
      applyingRemoteRef.current = false;
      savedContentRef.current = JSON.stringify(ed.getJSON());
      setOutline(outlineFromDoc(ed));
      ide.setTabDirty(tabId, false);
      setSaveStatus("saved");
      if (silentSaveIfIdsAdded && savedContentRef.current !== dto.content) {
        // Persist server-assigned block ids once so stored content matches.
        scheduleSave();
        setSaveStatus("dirty");
        ide.setTabDirty(tabId, true);
      }
      void refreshResolutions();
    }
  };

  const load = (): void => {
    setLoading(true);
    setLoadError("");
    getDocument(artifactId)
      .then((dto) => applyRemote(dto, true))
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : "Could not load this document");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artifactId]);

  // Title edits participate in dirty tracking + autosave.
  useEffect(() => {
    titleRef.current = title;
    if (!saved) return;
    const dirty =
      title !== savedTitleRef.current ||
      (editorRef.current
        ? JSON.stringify(editorRef.current.getJSON()) !== savedContentRef.current
        : false);
    ide.setTabDirty(tabId, dirty);
    if (dirty) {
      setSaveStatus((prev) => (prev === "saving" ? prev : "dirty"));
      scheduleSave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  const saveNow = async (): Promise<void> => {
    const ed = editorRef.current;
    if (!ed || savingRef.current || !saved) return;
    if (saved.status === "ARCHIVED") {
      ide.clearSaveAndClose(tabId);
      return;
    }
    savingRef.current = true;
    setSaveStatus("saving");
    setSaveError("");
    try {
      ensureBlockIds(ed);
      const content = JSON.stringify(ed.getJSON());
      const titleChanged = titleRef.current !== savedTitleRef.current;
      // 3.4.19 reliability: bounded retry on transient failures only —
      // up to 2 extra attempts with backoff; a 409 conflict is never
      // retried (it surfaces the conflict banner instead).
      let dto: Awaited<ReturnType<typeof updateDocument>> | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          dto = await updateDocument(artifactId, {
            title: titleChanged ? titleRef.current : undefined,
            content,
            expectedVersion: revisionRef.current,
          });
          break;
        } catch (err) {
          lastError = err;
          if (err instanceof ApiError && err.status === 409) throw err;
          if (attempt < 2) {
            await new Promise((resolve) =>
              setTimeout(resolve, 500 * (attempt + 1) * (attempt + 1)),
            );
          }
        }
      }
      if (!dto) throw lastError ?? new Error("Save failed");
      // 3.4.4: a title save must refresh explorer/tab-adjacent lists.
      if (titleChanged) ide.bumpDataVersion();
      revisionRef.current = dto.currentRevision;
      savedTitleRef.current = dto.title;
      savedContentRef.current = content;
      setSaved(dto);
      void refreshResolutions();
      setConflict(false);
      conflictRef.current = false;
      const dirtyNow =
        titleRef.current !== savedTitleRef.current || JSON.stringify(ed.getJSON()) !== content;
      ide.setTabDirty(tabId, dirtyNow);
      setSaveStatus(dirtyNow ? "dirty" : "saved");
      if (ide.saveAndCloseTabIds.includes(tabId)) {
        ide.clearSaveAndClose(tabId);
        ide.closeTabNow(tabId);
      }
      if (dirtyNow) scheduleSave();
    } catch (err) {
      ide.clearSaveAndClose(tabId);
      if (err instanceof ApiError && err.status === 409) {
        setConflict(true);
        conflictRef.current = true;
        setSaveStatus("conflict");
      } else {
        setSaveStatus("error");
        setSaveError(err instanceof Error ? err.message : "Save failed");
      }
    } finally {
      savingRef.current = false;
    }
  };
  const saveNowRef = useRef(saveNow);
  saveNowRef.current = saveNow;

  // 3.4.17: export current document (binary download) / import a file
  // as a new document in this project.
  const onExportDocument = async (): Promise<void> => {
    setTransferBusy(true);
    setTransferError("");
    try {
      const { blob, filename } = await exportDocument(artifactId, exportFormat);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename ?? `document.${exportFormat}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setTransferBusy(false);
    }
  };

  const onImportFile = async (file: File): Promise<void> => {
    const projectId = saved?.projectId;
    if (!projectId) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const formatByExt: Record<string, ImportDocumentRequestInput["format"]> = {
      md: "markdown",
      markdown: "markdown",
      txt: "text",
      text: "text",
      html: "html",
      htm: "html",
      docx: "docx",
      pdf: "pdf",
    };
    const format = formatByExt[ext];
    if (!format) {
      setTransferError(`Unsupported import format ".${ext}". Use md, txt, html, docx, or pdf.`);
      return;
    }
    setTransferBusy(true);
    setTransferError("");
    try {
      const title = file.name.replace(/\.[^.]+$/, "");
      let input: ImportDocumentRequestInput;
      if (format === "docx" || format === "pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        input = { format, title, fileBase64: btoa(binary) };
      } else {
        input = { format, title, content: await file.text() };
      }
      const result = await importDocument(projectId, input);
      // Refresh IDE lists first so the new tab resolves to the rich-text
      // document editor instead of the generic artifact editor.
      ide.bumpDataVersion();
      ide.openTab({
        kind: "artifact",
        id: `artifact:${result.artifactId}`,
        title: result.title,
        projectId,
      });
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setTransferBusy(false);
    }
  };

  // 3.4.18: find & replace handlers (plugin holds matches/current).
  const refreshFindStats = (): void => {
    const ed = editorRef.current;
    if (!ed) return;
    const found = getDocumentSearchState(ed);
    setFindStats(
      found
        ? { count: found.matches.length, current: found.matches.length ? found.current : 0 }
        : { count: 0, current: 0 },
    );
  };

  const onFindQueryChange = (value: string): void => {
    setFindQuery(value);
    editorRef.current?.commands.setSearchQuery(value);
    refreshFindStats();
  };

  const replaceCurrentMatch = (): void => {
    const ed = editorRef.current;
    if (!ed) return;
    const found = getDocumentSearchState(ed);
    const match = found?.matches[found.current];
    if (!match) return;
    ed.chain()
      .focus()
      .setTextSelection({ from: match.from, to: match.to })
      .insertContent(replaceText)
      .run();
    refreshFindStats();
  };

  const replaceAllMatches = (): void => {
    const ed = editorRef.current;
    if (!ed) return;
    const found = getDocumentSearchState(ed);
    if (!found || found.matches.length === 0) return;
    const { state, dispatch } = ed.view;
    const tr = state.tr;
    for (const match of [...found.matches].reverse()) {
      tr.replaceWith(match.from, match.to, state.schema.text(replaceText));
    }
    dispatch(tr);
    refreshFindStats();
  };

  // Ctrl+H toggles find & replace (browser history shortcut overridden locally).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "h") {
        event.preventDefault();
        setFindOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ctrl+S / Save-and-close go through IdeContext saveRequests (same as
  // the generic editor).
  useEffect(() => {
    if (saveCount > lastHandledSave.current) {
      lastHandledSave.current = saveCount;
      void saveNowRef.current();
    }
  }, [saveCount]);

  // Warn before unload with unsaved text.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!ide.dirtyTabIds.includes(tabId)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [ide.dirtyTabIds, tabId]);

  useEffect(
    () => () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    },
    [],
  );

  const openHistory = (): void => {
    setHistoryOpen(true);
    setCompareDiffs(null);
    setHistoryError("");
    setVersions(null);
    apiFetch<ArtifactRevisionDto[]>(`/artifacts/${artifactId}/versions`)
      .then((rows) => setVersions(rows ?? []))
      .catch((err: unknown) =>
        setHistoryError(err instanceof Error ? err.message : "Could not load history"),
      );
  };

  // 3.4.12: name/note a version, then refresh the timeline.
  const nameVersion = async (version: number): Promise<void> => {
    const label = window.prompt("Name for this version (blank clears):");
    if (label === null) return;
    const noteAnswer = window.prompt("Version note (optional):");
    try {
      await labelDocumentVersion(artifactId, version, {
        label: label.trim() ? label.trim() : null,
        ...(noteAnswer?.trim() ? { note: noteAnswer.trim() } : {}),
      });
      openHistory();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Could not name this version");
    }
  };

  // 3.4.12: block-level compare of a past version against current saved
  // content (client-side diff over already-fetched revision payloads).
  const compareWithCurrent = (revision: ArtifactRevisionDto): void => {
    if (!saved) return;
    const parse = (raw: string): ProseMirrorNodeLike => {
      try {
        return JSON.parse(raw) as ProseMirrorNodeLike;
      } catch {
        return { type: "doc", content: [] };
      }
    };
    setCompareDiffs(diffProseMirrorBlocks(parse(revision.content), parse(saved.content)));
    setCompareTitle(`Version ${revision.version} → current`);
  };

  const restoreVersion = async (version: number): Promise<void> => {
    try {
      await apiFetch(`/artifacts/${artifactId}/restore`, {
        method: "POST",
        body: JSON.stringify({ version, expectedVersion: saved?.currentRevision ?? 1 }),
      });
      setHistoryOpen(false);
      load();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Restore failed");
    }
  };

  // 3.4.4: command palette commands targeting this document arrive as
  // window events (history opens the dialog; export is honestly stubbed).
  useEffect(() => {
    const onHistory = (event: Event) => {
      const detail = (event as CustomEvent<{ artifactId?: string }>).detail;
      if (detail?.artifactId === artifactId) openHistory();
    };
    const onExport = (event: Event) => {
      const detail = (event as CustomEvent<{ artifactId?: string }>).detail;
      if (detail?.artifactId === artifactId) {
        setNotice("Export arrives in subphase 3.4.17. Nothing was exported.");
      }
    };
    window.addEventListener("framelyt:document-history", onHistory);
    window.addEventListener("framelyt:document-export", onExport);
    return () => {
      window.removeEventListener("framelyt:document-history", onHistory);
      window.removeEventListener("framelyt:document-export", onExport);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artifactId]);

  // 3.4.6: generate one section's paragraphs with AI and append them;
  // normal autosave persists (block ids are ensured on save).
  const generateSectionIntoDoc = async (): Promise<void> => {
    const ed = editorRef.current;
    if (!ed || !saved || saved.status === "ARCHIVED") return;
    const heading = window.prompt("New section heading", outline[0]?.text ?? "New section")?.trim();
    if (!heading) return;
    const instruction = window.prompt("What should this section contain?", "")?.trim() ?? "";
    try {
      const result = await generateSection(artifactId, {
        heading,
        instruction: instruction || undefined,
      });
      const nodes = [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: result.heading }] },
        ...result.paragraphs.map((paragraph) => ({
          type: "paragraph",
          content: [{ type: "text", text: paragraph }],
        })),
      ];
      ed.commands.insertContentAt(ed.state.doc.content.size, nodes);
      ed.commands.focus("end");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Section generation failed");
    }
  };

  // 3.4.7: inline AI editing handlers. Suggestions stage server-side;
  // Accept approves the staged change (approver rules apply), Reject
  // withdraws it (requester cancel), Regenerate supersedes it.
  const requestSuggestion = async (): Promise<void> => {
    const ed = editorRef.current;
    if (!ed || !saved || saved.status === "ARCHIVED") return;
    const blockIds = selectedBlockIds(ed);
    if (blockIds.length === 0) {
      setAiError("Select some text first, then ask AI.");
      return;
    }
    setAiBusy(true);
    setAiError("");
    try {
      const result = await suggestEdit(artifactId, {
        blockIds,
        baseRevision: revisionRef.current,
        action: aiAction,
        instruction: aiInstruction.trim() || undefined,
      });
      setSuggestion(result);
      setEditedTexts({});
      setAcceptedOps(result.ops.map((_, i) => i));
      setAiCompareOpen(false);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI suggestion failed");
    } finally {
      setAiBusy(false);
    }
  };

  const acceptSuggestion = async (): Promise<void> => {
    const ed = editorRef.current;
    if (!ed || !suggestion) return;
    if (computeDirty(ed)) {
      setAiError("Save or discard your local changes before accepting this suggestion.");
      return;
    }
    setAiBusy(true);
    setAiError("");
    try {
      await apiFetch(`/staged-changes/${suggestion.stagedChangeId}/approve`, {
        method: "POST",
        body: JSON.stringify({ expectedBaseVersion: suggestion.baseRevision }),
      });
      setSuggestion(null);
      setAiPanelOpen(false);
      load();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not apply the suggestion");
    } finally {
      setAiBusy(false);
    }
  };

  // 3.4.13: apply only the checked changes (approver-gated server-side).
  const acceptSelectedSuggestion = async (): Promise<void> => {
    const ed = editorRef.current;
    if (!ed || !suggestion) return;
    if (computeDirty(ed)) {
      setAiError("Save or discard your local changes before accepting this suggestion.");
      return;
    }
    if (acceptedOps.length === 0) {
      setAiError("Check at least one change to accept.");
      return;
    }
    setAiBusy(true);
    setAiError("");
    try {
      await applyPartialSuggestion(artifactId, {
        stagedChangeId: suggestion.stagedChangeId,
        opIndexes: acceptedOps,
        expectedBaseVersion: suggestion.baseRevision,
      });
      setSuggestion(null);
      setAiPanelOpen(false);
      load();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not apply the selected changes");
    } finally {
      setAiBusy(false);
    }
  };

  // 3.4.14: deterministic impact scan + AI-drafted corrections for stale
  // blocks (staged through the normal suggest-edit review pipeline).
  const loadImpact = async (): Promise<void> => {
    try {
      setImpactRows(await getDocumentImpact(artifactId));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not scan for updates");
    }
  };

  const draftCorrections = async (): Promise<void> => {
    const stale = (impactRows ?? []).filter(
      (row) => row.state === "stale" && row.kind !== "embed" && row.blockId,
    );
    if (stale.length === 0) return;
    setAiBusy(true);
    setAiError("");
    try {
      const names = stale
        .map(
          (row) => `${row.title ?? row.refId} (v${row.baselineVersion} → v${row.currentVersion})`,
        )
        .join("; ");
      const result = await suggestEdit(artifactId, {
        blockIds: stale.map((row) => row.blockId),
        baseRevision: revisionRef.current,
        action: "REWRITE",
        instruction: `Update these sections to reflect changed product information: ${names}. Keep all other sections unchanged.`,
      });
      setSuggestion(result);
      setEditedTexts({});
      setAcceptedOps(result.ops.map((_, i) => i));
      setAiCompareOpen(false);
      setAiPanelOpen(true);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not draft corrections");
    } finally {
      setAiBusy(false);
    }
  };

  // 3.4.15: quality checks (deterministic; AI critique on request).
  const loadQuality = async (includeAi: boolean | null): Promise<void> => {
    setQualityBusy(true);
    try {
      if (includeAi === null) {
        try {
          setQualityReport(await getLatestQualityReport(artifactId));
        } catch {
          setQualityReport(null);
        }
      } else {
        setQualityReport(await runQualityReport(artifactId, { includeAi }));
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Quality check failed");
    } finally {
      setQualityBusy(false);
    }
  };

  const toggleFindingResolved = async (findingId: string, resolved: boolean): Promise<void> => {
    if (!qualityReport) return;
    try {
      setQualityReport(
        await resolveQualityFinding(artifactId, qualityReport.id, { findingId, resolved }),
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not update the finding");
    }
  };

  // 3.4.16: comments (threads anchored to blocks; resolve/reopen).
  const loadComments = async (): Promise<void> => {
    try {
      setComments(await listDocumentComments(artifactId));
    } catch {
      setComments([]);
    }
  };

  useEffect(() => {
    void loadComments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artifactId]);

  // 3.4.18: branches (create/list/compare). Compare is read-only; applying
  // branch changes back goes through the suggest-edit pipeline.
  const loadBranches = async (): Promise<void> => {
    try {
      setBranchList(await listDocumentBranches(artifactId));
    } catch {
      setBranchList([]);
    }
  };

  const onCreateBranch = async (): Promise<void> => {
    const name = branchName.trim();
    if (!name || branchBusy) return;
    setBranchBusy(true);
    try {
      await createDocumentBranch(artifactId, { name });
      setBranchName("");
      setBranchCompare(null);
      await loadBranches();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not create the branch");
    } finally {
      setBranchBusy(false);
    }
  };

  const onCompareBranch = async (branchArtifactId: string): Promise<void> => {
    try {
      setBranchCompare(await compareDocumentBranch(artifactId, branchArtifactId));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not compare the branch");
    }
  };

  const postComment = async (onSelection: boolean): Promise<void> => {
    const body = commentDraft.trim();
    if (!body) return;
    const ed = editorRef.current;
    const blockId = onSelection && ed ? (selectedBlockIds(ed)[0] ?? null) : null;
    try {
      await createDocumentComment(artifactId, { body, blockId });
      setCommentDraft("");
      await loadComments();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not post the comment");
    }
  };

  const postReply = async (commentId: string): Promise<void> => {
    const body = (replyDrafts[commentId] ?? "").trim();
    if (!body) return;
    try {
      await replyDocumentComment(artifactId, commentId, { body });
      setReplyDrafts((prev) => ({ ...prev, [commentId]: "" }));
      await loadComments();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not post the reply");
    }
  };

  const toggleCommentResolved = async (commentId: string, resolved: boolean): Promise<void> => {
    try {
      await setDocumentCommentResolved(artifactId, commentId, { resolved });
      await loadComments();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not update the comment");
    }
  };

  const loadReviewHistory = async (): Promise<void> => {
    try {
      setReviewHistoryRows(await getReviewHistory(artifactId));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not load review history");
    }
  };

  // 3.4.13: inline tint for blocks the pending suggestion would
  // change, via PM decorations (see AiBlockTintExtension). Re-applied
  // whenever the suggestion or the editor instance changes.
  useEffect(() => {
    if (!editor) return;
    editor.commands.setAiBlockTint(suggestion ? aiTintMapFor(suggestion.ops) : {});
  }, [editor, suggestion]);

  const withdrawSuggestion = async (): Promise<void> => {
    if (!suggestion) return;
    setAiBusy(true);
    try {
      await apiFetch(`/staged-changes/${suggestion.stagedChangeId}/cancel`, {
        method: "POST",
        body: JSON.stringify({}),
      });
    } catch {
      // Already decided elsewhere — the panel state is cleared either way.
    }
    setSuggestion(null);
    setAiBusy(false);
  };

  const saveEditedSuggestion = async (): Promise<void> => {
    if (!suggestion) return;
    setAiBusy(true);
    setAiError("");
    try {
      const ops = suggestion.ops.map((op, index) => {
        if (op.type === "delete_block") {
          return { type: "delete_block" as const, blockId: op.blockId };
        }
        const text = editedTexts[index] ?? op.afterText;
        return {
          type: op.type,
          blockId: op.blockId,
          node: {
            type: "paragraph",
            content: [{ type: "text", text }],
          },
        };
      });
      const result = await reviseSuggestion(artifactId, {
        stagedChangeId: suggestion.stagedChangeId,
        ops,
      });
      setSuggestion(result);
      setEditedTexts({});
      setAcceptedOps(result.ops.map((_, i) => i));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not save the edited suggestion");
    } finally {
      setAiBusy(false);
    }
  };

  const discardLocal = (): void => {
    if (!saved) return;
    applyRemote(saved, false);
  };

  if (loading) {
    return (
      <div className="p-6" aria-label="Loading document">
        <div className="h-6 w-56 animate-pulse rounded" />
        <div className="mt-2 h-4 w-72 animate-pulse rounded" />
        <div className="mt-4 h-64 animate-pulse rounded border" />
      </div>
    );
  }

  if (!saved || loadError) {
    return (
      <div className="p-6">
        <p role="alert" className="text-sm text-red-600">
          {loadError || "This document could not be loaded."}
        </p>
        <button
          type="button"
          onClick={() => load()}
          className="mt-3 rounded border px-3 py-1 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          Reload
        </button>
      </div>
    );
  }

  const archived = saved.status === "ARCHIVED";

  return (
    <div className="flex min-h-0 flex-1 flex-col p-6">
      <label className="sr-only" htmlFor={`document-title-${artifactId}`}>
        Document title
      </label>
      <input
        id={`document-title-${artifactId}`}
        value={title}
        disabled={archived}
        onChange={(event) => setTitle(event.target.value)}
        className="w-full rounded border px-3 py-2 text-xl font-semibold disabled:opacity-60"
        style={{ borderColor: "var(--border)" }}
      />
      <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
        {saved.documentType} · {saved.status} · Version {saved.currentRevision}
      </p>

      {archived ? (
        <p role="alert" className="mt-3 rounded border p-3 text-sm text-red-600">
          This document is archived. Restore it from the explorer before editing.
        </p>
      ) : null}

      {conflict ? (
        <div
          role="alert"
          className="mt-3 rounded border p-3 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          <p className="font-medium">This document changed since you loaded it.</p>
          <p className="mt-1">
            Your unsaved text is still here. Refresh loads the newest saved version and discards
            your unsaved text. There is no merge yet.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="rounded border px-3 py-1 text-sm"
              style={{ borderColor: "var(--border)" }}
              onClick={() => load()}
            >
              Refresh to saved version
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1 text-sm"
              style={{ borderColor: "var(--border)" }}
              onClick={() => {
                setConflict(false);
                conflictRef.current = false;
                setSaveStatus("dirty");
                scheduleSave();
              }}
            >
              Keep editing
            </button>
          </div>
        </div>
      ) : null}

      {saveError ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {saveError}
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="mt-2 rounded border p-3 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          {notice}
        </p>
      ) : null}

      {!focusMode ? (
        <div className="mt-3">
          <EditorToolbar editor={editor} />
          <ConvertToDiagramButton
            artifactId={artifactId}
            getProjectId={() => projectIdRef.current}
          />
          <InsertCanvasEmbedButton
            getProjectId={() => projectIdRef.current}
            onInsert={insertCanvasEmbedNode}
          />
        </div>
      ) : null}

      <div className="mt-2 flex min-h-0 flex-1 gap-2">
        <div
          role="document"
          aria-label="Document editor"
          className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded border p-4"
          style={{ borderColor: "var(--border)" }}
        >
          <EditorContent editor={editor} />
          <CanvasEmbedRenderer projectId={saved?.projectId ?? ""} getEditorDom={getEditorDom} />
        </div>
        {!focusMode ? (
          <div className="hidden lg:block">
            <DocumentOutline editor={editor} entries={outline} />
          </div>
        ) : null}
      </div>

      <SelectionToolbar
        editor={editor}
        onAskAi={() => {
          setAiPanelOpen(true);
          void requestSuggestion();
        }}
      />

      {aiPanelOpen ? (
        <section
          aria-label="AI edit suggestion"
          className="mt-3 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`ai-action-${artifactId}`}>
              AI action
            </label>
            <select
              id={`ai-action-${artifactId}`}
              aria-label="AI action"
              value={aiAction}
              onChange={(event) => setAiAction(event.target.value as DocumentEditAction)}
              className="rounded border px-2 py-1 text-sm"
            >
              {documentEditActionSchema.options.map((option) => (
                <option key={option} value={option}>
                  {option.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            <input
              aria-label="AI instruction"
              value={aiInstruction}
              onChange={(event) => setAiInstruction(event.target.value)}
              placeholder="Optional instruction"
              className="min-w-40 flex-1 rounded border px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={aiBusy || archived}
              onClick={() => void requestSuggestion()}
              className="rounded border px-3 py-1 text-sm disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              {aiBusy ? "Working…" : "Suggest edit"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAiPanelOpen(false);
                setSuggestion(null);
                setAiError("");
              }}
              className="rounded border px-3 py-1 text-sm"
              style={{ borderColor: "var(--border)" }}
            >
              Close
            </button>
          </div>

          {aiError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {aiError}
            </p>
          ) : null}

          {suggestion ? (
            <div className="mt-2">
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                AI proposes {suggestion.ops.length} change
                {suggestion.ops.length === 1 ? "" : "s"} — nothing is applied until you accept.
              </p>
              <ul className="mt-2 space-y-2">
                {suggestion.ops.map((op, index) => (
                  <li key={`${op.blockId}-${index}`} className="rounded border p-2">
                    <p className="flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        aria-label={`Accept change ${index + 1}`}
                        checked={acceptedOps.includes(index)}
                        onChange={(event) =>
                          setAcceptedOps((prev) =>
                            event.target.checked
                              ? [...prev, index].sort((a, b) => a - b)
                              : prev.filter((i) => i !== index),
                          )
                        }
                      />
                      <span>
                        {op.type === "delete_block"
                          ? "Delete block"
                          : op.type === "insert_after"
                            ? "Insert after block"
                            : "Replace block"}
                      </span>
                    </p>
                    <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
                      Before: {op.beforeText || "(empty)"}
                    </p>
                    {op.type === "delete_block" ? (
                      <p className="mt-1 text-sm">After: (removed)</p>
                    ) : (
                      <>
                        <label className="sr-only" htmlFor={`ai-edit-${artifactId}-${index}`}>
                          Edited suggestion text {index + 1}
                        </label>
                        <textarea
                          id={`ai-edit-${artifactId}-${index}`}
                          aria-label={`Edited suggestion text ${index + 1}`}
                          value={editedTexts[index] ?? op.afterText}
                          onChange={(event) =>
                            setEditedTexts((prev) => ({ ...prev, [index]: event.target.value }))
                          }
                          rows={2}
                          className="mt-1 w-full rounded border px-2 py-1 text-sm"
                        />
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void acceptSuggestion()}
                  className="rounded bg-neutral-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900"
                >
                  Accept suggestion
                </button>
                <button
                  type="button"
                  disabled={aiBusy || acceptedOps.length === 0}
                  onClick={() => void acceptSelectedSuggestion()}
                  className="rounded border px-3 py-1 text-sm disabled:opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  Accept selected ({acceptedOps.length})
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => setAiCompareOpen((prev) => !prev)}
                  className="rounded border px-3 py-1 text-sm disabled:opacity-40"
                  style={{ borderColor: "var(--border)" }}
                  aria-expanded={aiCompareOpen}
                >
                  Compare side by side
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void withdrawSuggestion()}
                  className="rounded border px-3 py-1 text-sm disabled:opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  Reject suggestion
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void saveEditedSuggestion()}
                  className="rounded border px-3 py-1 text-sm disabled:opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  Save edited suggestion
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => {
                    void (async () => {
                      await withdrawSuggestion();
                      setAiPanelOpen(true);
                      await requestSuggestion();
                    })();
                  }}
                  className="rounded border px-3 py-1 text-sm disabled:opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  Regenerate
                </button>
              </div>
              {aiCompareOpen && saved
                ? (() => {
                    let base: ProseMirrorNodeLike = { type: "doc", content: [] };
                    try {
                      base = JSON.parse(saved.content) as ProseMirrorNodeLike;
                    } catch {
                      base = { type: "doc", content: [] };
                    }
                    const beforeTexts = (base.content ?? []).map((n) => proseMirrorNodeText(n));
                    const afterTexts = proposedBlockTexts(base, suggestion.ops, editedTexts);
                    return (
                      <div className="mt-3" aria-label="Side by side comparison">
                        <p className="text-xs font-medium">Side by side</p>
                        <div className="mt-1 grid grid-cols-2 gap-2 text-sm">
                          <div className="rounded border p-2">
                            <p className="text-xs font-medium">Current</p>
                            {beforeTexts.map((t, i) => (
                              <p key={i} className="mt-1">
                                {t}
                              </p>
                            ))}
                          </div>
                          <div className="rounded border p-2">
                            <p className="text-xs font-medium">Proposed</p>
                            {afterTexts.map((t, i) => (
                              <p key={i} className="mt-1">
                                {t}
                              </p>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                : null}
            </div>
          ) : (
            <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
              Select text in the document, choose an action, then Suggest edit.
            </p>
          )}
          <div className="mt-3">
            <button
              type="button"
              onClick={() => {
                if (reviewHistoryRows) setReviewHistoryRows(null);
                else void loadReviewHistory();
              }}
              className="rounded border px-3 py-1 text-sm"
              style={{ borderColor: "var(--border)" }}
              aria-expanded={reviewHistoryRows !== null}
            >
              Review history
            </button>
            {reviewHistoryRows ? (
              reviewHistoryRows.length === 0 ? (
                <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
                  No past AI suggestions for this document.
                </p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {reviewHistoryRows.map((row) => (
                    <li key={row.id} className="rounded border px-2 py-1">
                      <span className="font-medium">{row.state}</span> · base v{row.baseVersion} ·{" "}
                      {new Date(row.createdAt).toLocaleString()}
                      {row.preview ? (
                        <span style={{ color: "var(--muted)" }}> — {row.preview}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={archived || saveStatus === "saving"}
          onClick={() => void saveNow()}
          className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900"
        >
          {saveStatus === "saving" ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={discardLocal}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
        >
          Discard changes
        </button>
        <button
          type="button"
          onClick={() => openHistory()}
          className="rounded border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          History
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => void generateSectionIntoDoc()}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
        >
          Generate section
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => setAiPanelOpen((prev) => !prev)}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
          aria-expanded={aiPanelOpen}
        >
          Ask AI
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => void insertReferenceNode()}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
        >
          Link entity
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => void insertCitationNode()}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
        >
          Insert citation
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => void insertEmbedNode()}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
        >
          Insert embed
        </button>
        <button
          type="button"
          onClick={() => {
            setEvidenceOpen((prev) => !prev);
            void refreshResolutions();
          }}
          className="rounded border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
          aria-expanded={evidenceOpen}
        >
          Evidence
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={() => {
            if (impactRows) setImpactRows(null);
            else void loadImpact();
          }}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--border)" }}
          aria-expanded={impactRows !== null}
        >
          Check for updates
        </button>
        <button
          type="button"
          onClick={() => {
            const next = !qualityOpen;
            setQualityOpen(next);
            if (next && !qualityReport) void loadQuality(null);
          }}
          className="rounded border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
          aria-expanded={qualityOpen}
        >
          Quality
        </button>
        <button
          type="button"
          onClick={() => setCommentsOpen((prev) => !prev)}
          className="rounded border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
          aria-expanded={commentsOpen}
        >
          Comments{comments.length > 0 ? ` (${comments.length})` : ""}
        </button>
        <select
          aria-label="Export format"
          value={exportFormat}
          onChange={(e) => setExportFormat(e.target.value as DocumentExportFormat)}
          className="rounded border px-2 py-2 text-sm"
        >
          <option value="markdown">Markdown</option>
          <option value="html">HTML</option>
          <option value="text">Plain text</option>
          <option value="docx">DOCX</option>
          <option value="pdf">PDF</option>
        </select>
        <button
          type="button"
          disabled={transferBusy || archived}
          onClick={() => void onExportDocument()}
          className="rounded border px-3 py-2 text-sm disabled:opacity-40"
        >
          Export
        </button>
        <label className="rounded border px-3 py-2 text-sm">
          Import
          <input
            type="file"
            aria-label="Import file"
            accept=".md,.markdown,.txt,.text,.html,.htm,.docx,.pdf"
            className="hidden"
            disabled={transferBusy || archived}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onImportFile(file);
            }}
          />
        </label>
        {transferError ? (
          <span role="alert" className="text-xs text-red-600">
            {transferError}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => setFindOpen((open) => !open)}
          aria-expanded={findOpen}
          className="rounded border px-3 py-2 text-sm"
        >
          Find &amp; replace
        </button>
        <button
          type="button"
          onClick={() => setFocusMode((on) => !on)}
          aria-pressed={focusMode}
          className="rounded border px-3 py-2 text-sm"
        >
          Focus mode
        </button>
        <button
          type="button"
          onClick={() => setShortcutsOpen((open) => !open)}
          aria-expanded={shortcutsOpen}
          className="rounded border px-3 py-2 text-sm"
        >
          Shortcuts
        </button>
        <button
          type="button"
          onClick={() => {
            setBranchesOpen((open) => !open);
            void loadBranches();
          }}
          aria-expanded={branchesOpen}
          className="rounded border px-3 py-2 text-sm"
        >
          Branches{branchList.length > 0 ? ` (${branchList.length})` : ""}
        </button>
        <SaveStatus status={saveStatus} />
        <span className="text-xs" style={{ color: "var(--muted)" }}>
          Autosaves as you type. Ctrl+S saves now. Type / for blocks.
        </span>
      </div>

      {findOpen ? (
        <div
          role="region"
          aria-label="Find and replace"
          className="mt-2 flex flex-wrap items-center gap-2 rounded border px-3 py-2"
          style={{ borderColor: "var(--border)" }}
        >
          <input
            aria-label="Find text"
            value={findQuery}
            autoFocus
            onChange={(e) => onFindQueryChange(e.target.value)}
            placeholder="Find"
            className="min-w-40 rounded border px-2 py-1 text-sm"
          />
          <input
            aria-label="Replace with"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with"
            className="min-w-40 rounded border px-2 py-1 text-sm"
          />
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            {findStats.count > 0 ? `${findStats.current + 1} of ${findStats.count}` : "No matches"}
          </span>
          <button
            type="button"
            className="rounded border px-2 py-1 text-sm"
            onClick={() => {
              editorRef.current?.commands.findPrevious();
              refreshFindStats();
            }}
          >
            Previous match
          </button>
          <button
            type="button"
            className="rounded border px-2 py-1 text-sm"
            onClick={() => {
              editorRef.current?.commands.findNext();
              refreshFindStats();
            }}
          >
            Next match
          </button>
          <button
            type="button"
            className="rounded border px-2 py-1 text-sm"
            onClick={replaceCurrentMatch}
          >
            Replace
          </button>
          <button
            type="button"
            className="rounded border px-2 py-1 text-sm"
            onClick={replaceAllMatches}
          >
            Replace all
          </button>
          <button
            type="button"
            className="rounded border px-2 py-1 text-sm"
            onClick={() => {
              setFindOpen(false);
              editorRef.current?.commands.setSearchQuery("");
              setFindQuery("");
              setFindStats({ count: 0, current: 0 });
            }}
          >
            Close find
          </button>
        </div>
      ) : null}

      {shortcutsOpen ? (
        <div
          role="dialog"
          aria-label="Keyboard shortcuts"
          className="mt-2 rounded border px-3 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          <p className="font-medium">Keyboard shortcuts</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>Ctrl/Cmd+S — save now</li>
            <li>Ctrl+H — find &amp; replace</li>
            <li>/ — block menu</li>
            <li>Ctrl/Cmd+B, I, U — bold, italic, underline</li>
            <li>Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z — undo / redo</li>
            <li>Ctrl/Cmd+A — select all</li>
          </ul>
        </div>
      ) : null}

      {evidenceOpen ? (
        <section
          aria-label="Evidence"
          className="mt-2 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-sm font-semibold">Evidence ({citations.length})</h3>
          {citations.length === 0 ? (
            <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
              No citations yet — use Insert citation to attach evidence.
            </p>
          ) : (
            <ul className="mt-1 space-y-1">
              {citations.map((c) => (
                <li key={c.blockId} className="text-sm">
                  <button
                    type="button"
                    onClick={() => scrollToBlock(c.blockId)}
                    className="font-medium underline"
                  >
                    {c.sourceTitle ?? c.label} — {c.status}
                  </button>
                  {c.excerpt ? <span style={{ color: "var(--muted)" }}> “{c.excerpt}”</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {impactRows ? (
        <section
          aria-label="Document updates"
          className="mt-2 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-sm font-semibold">
            Document updates ({impactRows.filter((r) => r.state === "stale").length} stale)
          </h3>
          {impactRows.length === 0 ? (
            <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
              No references, citations, or embeds to check.
            </p>
          ) : (
            <>
              <ul className="mt-1 space-y-1">
                {impactRows.map((row) => (
                  <li key={`${row.kind}-${row.blockId}`} className="text-sm">
                    <button
                      type="button"
                      onClick={() => scrollToBlock(row.blockId)}
                      className="font-medium underline"
                    >
                      {row.title ?? row.refId} — {row.state}
                    </button>
                    <span style={{ color: "var(--muted)" }}>
                      {" "}
                      ({row.kind}
                      {row.baselineVersion !== null ? ` v${row.baselineVersion}` : ""}
                      {row.currentVersion !== null ? ` → v${row.currentVersion}` : ""})
                    </span>
                    {row.kind === "reference" ? (
                      <OpenInGraphButton
                        entityId={row.refId}
                        from="Documents"
                        label="Show referenced product entities"
                        testId="document-open-in-graph"
                        ide={ide}
                        className="ml-1 rounded border px-1.5 py-0.5 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              {impactRows.some((r) => r.state === "stale") ? (
                <button
                  type="button"
                  disabled={archived || aiBusy}
                  onClick={() => void draftCorrections()}
                  className="mt-2 rounded border px-3 py-1 text-sm disabled:opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  Draft corrections
                </button>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      {qualityOpen ? (
        <section
          aria-label="Document quality"
          className="mt-2 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">Document quality</h3>
            <button
              type="button"
              disabled={qualityBusy || archived}
              onClick={() => void loadQuality(false)}
              className="rounded border px-2 py-1 text-xs disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              Run quality check
            </button>
            <button
              type="button"
              disabled={qualityBusy || archived}
              onClick={() => void loadQuality(true)}
              className="rounded border px-2 py-1 text-xs disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              AI critique
            </button>
          </div>
          {!qualityReport ? (
            <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
              No quality report yet — run a check.
            </p>
          ) : qualityReport.findings.length === 0 ? (
            <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
              No findings — the deterministic checks passed.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                {qualityReport.findings.filter((f) => f.severity === "error").length} errors ·{" "}
                {qualityReport.findings.filter((f) => f.severity === "warning").length} warnings ·{" "}
                {qualityReport.findings.filter((f) => f.severity === "info").length} info — findings
                with evidence, not a score · {new Date(qualityReport.createdAt).toLocaleString()}
              </p>
              <ul className="mt-2 space-y-1">
                {qualityReport.findings.map((finding) => {
                  const resolved = qualityReport.resolvedFindingIds.includes(finding.id);
                  return (
                    <li key={finding.id} className="rounded border px-2 py-1 text-sm">
                      <span className="font-medium">
                        {finding.dimension} · {finding.severity} · {finding.source}
                      </span>
                      <span className={resolved ? "line-through opacity-60" : undefined}>
                        {" "}
                        — {finding.message}
                      </span>
                      {finding.evidence ? (
                        <span className="block text-xs" style={{ color: "var(--muted)" }}>
                          Evidence: “{finding.evidence}”
                        </span>
                      ) : null}
                      {finding.suggestion ? (
                        <span className="block text-xs">Suggestion: {finding.suggestion}</span>
                      ) : null}
                      <span className="mt-1 flex items-center gap-2">
                        <label className="flex items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            aria-label={`Resolve finding ${finding.id}`}
                            checked={resolved}
                            disabled={archived}
                            onChange={(event) =>
                              void toggleFindingResolved(finding.id, event.target.checked)
                            }
                          />
                          Resolved
                        </label>
                        {finding.blockId ? (
                          <button
                            type="button"
                            onClick={() => scrollToBlock(finding.blockId as string)}
                            className="text-xs underline"
                          >
                            Go to block
                          </button>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ) : null}

      {commentsOpen ? (
        <section
          aria-label="Document comments"
          className="mt-2 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-sm font-semibold">Comments ({comments.length})</h3>
          <div className="mt-2 flex gap-2">
            <label className="sr-only" htmlFor={`comment-draft-${artifactId}`}>
              New comment
            </label>
            <input
              id={`comment-draft-${artifactId}`}
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value)}
              placeholder="Write a comment…"
              className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={archived || !commentDraft.trim()}
              onClick={() => void postComment(false)}
              className="rounded border px-3 py-1 text-sm disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              Add comment
            </button>
            <button
              type="button"
              disabled={archived || !commentDraft.trim()}
              onClick={() => void postComment(true)}
              className="rounded border px-3 py-1 text-sm disabled:opacity-40"
              style={{ borderColor: "var(--border)" }}
            >
              Comment on selection
            </button>
          </div>
          {comments.length === 0 ? (
            <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
              No comments yet.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {comments
                .filter((c) => c.parentId === null)
                .map((thread) => (
                  <li key={thread.id} className="rounded border p-2 text-sm">
                    <p className={thread.resolved ? "line-through opacity-60" : undefined}>
                      <span className="font-medium">{thread.body}</span>
                      <span style={{ color: "var(--muted)" }}>
                        {" "}
                        · by {thread.authorId.slice(0, 8)} ·{" "}
                        {new Date(thread.createdAt).toLocaleString()}
                        {thread.resolved ? " · resolved" : ""}
                      </span>
                    </p>
                    <span className="mt-1 flex gap-2">
                      {thread.blockId ? (
                        <button
                          type="button"
                          onClick={() => scrollToBlock(thread.blockId as string)}
                          className="text-xs underline"
                        >
                          Go to block
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={archived}
                        onClick={() => void toggleCommentResolved(thread.id, !thread.resolved)}
                        className="text-xs underline disabled:opacity-40"
                      >
                        {thread.resolved ? "Reopen" : "Resolve"}
                      </button>
                    </span>
                    <ul className="mt-1 space-y-1 pl-4">
                      {comments
                        .filter((c) => c.parentId === thread.id)
                        .map((reply) => (
                          <li key={reply.id}>
                            <span className="font-medium">{reply.body}</span>
                            <span style={{ color: "var(--muted)" }}>
                              {" "}
                              · by {reply.authorId.slice(0, 8)} ·{" "}
                              {new Date(reply.createdAt).toLocaleString()}
                            </span>
                          </li>
                        ))}
                    </ul>
                    <span className="mt-1 flex gap-2">
                      <label className="sr-only" htmlFor={`reply-draft-${artifactId}-${thread.id}`}>
                        Reply to comment
                      </label>
                      <input
                        id={`reply-draft-${artifactId}-${thread.id}`}
                        value={replyDrafts[thread.id] ?? ""}
                        onChange={(event) =>
                          setReplyDrafts((prev) => ({ ...prev, [thread.id]: event.target.value }))
                        }
                        placeholder="Reply…"
                        className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
                      />
                      <button
                        type="button"
                        disabled={archived || !(replyDrafts[thread.id] ?? "").trim()}
                        onClick={() => void postReply(thread.id)}
                        className="rounded border px-2 py-1 text-sm disabled:opacity-40"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Reply
                      </button>
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      ) : null}

      {branchesOpen ? (
        <section
          aria-label="Document branches"
          className="mt-2 rounded border p-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h3 className="text-sm font-semibold">Branches</h3>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            A branch is a copy of this document. Compare is read-only — apply changes back through
            AI suggest-edit; there is no automatic merge.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              aria-label="Branch name"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="Branch name"
              className="min-w-40 rounded border px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={branchBusy || archived || !branchName.trim()}
              onClick={() => void onCreateBranch()}
              className="rounded border px-2 py-1 text-sm disabled:opacity-40"
            >
              New branch
            </button>
          </div>
          {branchList.length === 0 ? (
            <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
              No branches yet.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {branchList.map((branch) => (
                <li key={branch.documentId} className="flex items-center gap-2 text-sm">
                  <span>{branch.branchName ?? branch.title}</span>
                  <button
                    type="button"
                    onClick={() => void onCompareBranch(branch.artifactId)}
                    className="rounded border px-2 py-1 text-sm"
                  >
                    Compare {branch.branchName ?? "branch"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {branchCompare ? (
            <div className="mt-3" role="region" aria-label="Branch compare">
              <p className="text-xs font-semibold">
                Compare: {branchCompare.branch.branchName ?? branchCompare.branch.title} vs this
                document
              </p>
              {branchCompare.diffs.length === 0 ? (
                <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
                  No differences — branch and document heads match.
                </p>
              ) : (
                <ul className="mt-1 space-y-1 text-sm">
                  {branchCompare.diffs.map((diff, index) => (
                    <li key={`${diff.blockId}-${index}`}>
                      <span className="font-medium">{diff.kind}</span>
                      {diff.beforeText ? <span> — before: {diff.beforeText}</span> : null}
                      {diff.afterText ? <span>; after: {diff.afterText}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {historyOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setHistoryOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Document history"
            className="w-[32rem] max-w-[92vw] rounded border bg-[var(--background)] shadow-xl"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-base font-semibold">Document history</h2>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded border px-2 py-1 text-sm"
                style={{ borderColor: "var(--border)" }}
              >
                Close
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {historyError ? (
                <p role="alert" className="px-2 py-1 text-sm text-red-600">
                  {historyError}
                </p>
              ) : versions === null ? (
                <p className="px-2 py-1 text-sm" style={{ color: "var(--muted)" }}>
                  Loading history…
                </p>
              ) : versions.length === 0 ? (
                <p className="px-2 py-1 text-sm" style={{ color: "var(--muted)" }}>
                  No saved versions yet.
                </p>
              ) : (
                <ul className="space-y-1">
                  {[...versions].reverse().map((revision) => {
                    const isCurrent = revision.version === saved.currentRevision;
                    return (
                      <li
                        key={revision.id}
                        className="flex items-center justify-between rounded px-2 py-1 text-sm"
                      >
                        <span>
                          Version {revision.version}
                          {isCurrent ? " (current)" : ""} ·{" "}
                          {new Date(revision.createdAt).toLocaleString()} · by{" "}
                          {revision.createdBy.slice(0, 8)}
                          {revision.label ? (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900 dark:text-amber-100">
                              {revision.label}
                            </span>
                          ) : null}
                          {revision.note ? (
                            <span className="ml-2 text-xs" style={{ color: "var(--muted)" }}>
                              {revision.note}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex gap-1">
                          <button
                            type="button"
                            disabled={isCurrent}
                            onClick={() => compareWithCurrent(revision)}
                            className="rounded border px-2 py-1 text-xs disabled:opacity-40"
                            style={{ borderColor: "var(--border)" }}
                          >
                            Compare
                          </button>
                          <button
                            type="button"
                            disabled={archived}
                            onClick={() => void nameVersion(revision.version)}
                            className="rounded border px-2 py-1 text-xs disabled:opacity-40"
                            style={{ borderColor: "var(--border)" }}
                          >
                            Name…
                          </button>
                          <button
                            type="button"
                            disabled={isCurrent || archived}
                            onClick={() => void restoreVersion(revision.version)}
                            className="rounded border px-2 py-1 text-xs disabled:opacity-40"
                            style={{ borderColor: "var(--border)" }}
                          >
                            Restore
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {compareDiffs ? (
              <div
                className="max-h-64 overflow-y-auto border-t px-4 py-2"
                style={{ borderColor: "var(--border)" }}
              >
                <h3 className="text-sm font-semibold">{compareTitle}</h3>
                {compareDiffs.length === 0 ? (
                  <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
                    No block differences.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1 text-sm">
                    {compareDiffs.map((d, i) => (
                      <li
                        key={`${d.blockId}-${i}`}
                        className={
                          d.kind === "added"
                            ? "rounded bg-emerald-50 px-2 py-1 dark:bg-emerald-950"
                            : d.kind === "removed"
                              ? "rounded bg-red-50 px-2 py-1 dark:bg-red-950"
                              : "rounded bg-amber-50 px-2 py-1 dark:bg-amber-950"
                        }
                      >
                        <span className="font-medium capitalize">{d.kind}</span>
                        {d.kind === "modified" ? (
                          <span>
                            {" "}
                            “{d.beforeText}” → “{d.afterText}”
                          </span>
                        ) : d.kind === "added" ? (
                          <span> “{d.afterText}”</span>
                        ) : (
                          <span> “{d.beforeText}”</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
