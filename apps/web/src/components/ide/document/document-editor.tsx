"use client";

import { useEffect, useReducer, useRef, useState, type JSX } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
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
import type { DocumentDto } from "@onesource/shared";
import { ApiError } from "@/lib/api-client";
import { getDocument, updateDocument } from "@/lib/api/documents";
import { useIde } from "@/features/ide/state/ide-context";
import { BlockIdExtension, SlashMenu, ensureBlockIds } from "./tiptap-extensions";
import { EditorToolbar } from "./editor-toolbar";
import { SelectionToolbar } from "./selection-toolbar";
import { DocumentOutline, outlineFromDoc, type OutlineEntry } from "./document-outline";
import { SaveStatus, type SaveStatusKind } from "./save-status";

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
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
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
      SlashMenu,
    ],
    editable: false,
    editorProps: { attributes: { class: "tiptap document-body", spellcheck: "true" } },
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

  const applyRemote = (dto: DocumentDto, silentSaveIfIdsAdded: boolean): void => {
    const ed = editorRef.current;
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
      const dto = await updateDocument(artifactId, {
        title: titleRef.current !== savedTitleRef.current ? titleRef.current : undefined,
        content,
        expectedVersion: revisionRef.current,
      });
      revisionRef.current = dto.currentRevision;
      savedTitleRef.current = dto.title;
      savedContentRef.current = content;
      setSaved(dto);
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

      <div className="mt-3">
        <EditorToolbar editor={editor} />
      </div>

      <div className="mt-2 flex min-h-0 flex-1 gap-2">
        <div
          role="document"
          aria-label="Document editor"
          className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded border p-4"
          style={{ borderColor: "var(--border)" }}
        >
          <EditorContent editor={editor} />
        </div>
        <div className="hidden lg:block">
          <DocumentOutline editor={editor} entries={outline} />
        </div>
      </div>

      <SelectionToolbar editor={editor} />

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
        <SaveStatus status={saveStatus} />
        <span className="text-xs" style={{ color: "var(--muted)" }}>
          Autosaves as you type. Ctrl+S saves now. Type / for blocks.
        </span>
      </div>
    </div>
  );
}
