"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import type { ArtifactDto } from "@onesource/shared";
import { ApiError } from "@/lib/api-client";
import { getArtifact, updateArtifactContent } from "@/lib/api/artifacts";
import { useIde } from "@/features/ide/state/ide-context";
import { FUTURE_EDITOR_LABELS } from "./registry";

/**
 * 3.1.4: generic artifact editor.
 * Loads the artifact, edits title and content in plain text, and saves with
 * the loaded version. A stale save (409) shows a conflict notice. Refresh
 * discards unsaved text and loads the current saved version. No merge.
 * Dirty state is reported to IdeContext so the tab bar can mark the tab.
 * Save-and-close tabs close only after a successful save. A failed save
 * keeps the tab open and clears the pending close.
 */
export function GenericArtifactEditor({ artifactId }: { artifactId: string }): JSX.Element {
  const ide = useIde();
  const tabId = `artifact:${artifactId}`;
  const [saved, setSaved] = useState<ArtifactDto | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [saveError, setSaveError] = useState("");
  const saveCount = ide.saveRequests[tabId] ?? 0;
  const lastHandled = useRef(0);

  // Load. Refresh (reloadKey) goes through the dataVersion bump path: when
  // the caller refreshes after a conflict it calls refresh() below instead.
  const load = (withToast?: string) => {
    setLoading(true);
    setLoadError("");
    getArtifact(artifactId)
      .then((dto) => {
        setSaved(dto);
        setTitle(dto.title);
        setContent(dto.content);
        setConflict(false);
        setSaveError("");
        ide.setTabDirty(tabId, false);
        if (withToast) setSaveError(withToast);
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : "Could not load this artifact");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artifactId]);

  // Dirty = current text differs from the saved snapshot.
  useEffect(() => {
    if (!saved) return;
    ide.setTabDirty(tabId, title !== saved.title || content !== saved.content);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, content, saved]);

  // Ctrl+S and the Save button both go through requestSave in context.
  useEffect(() => {
    if (saveCount > lastHandled.current) {
      lastHandled.current = saveCount;
      void doSave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ide.dirtyTabIds]);

  const doSave = async (): Promise<void> => {
    if (!saved || saving) return;
    if (saved.status === "ARCHIVED") {
      ide.clearSaveAndClose(tabId);
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const dto = await updateArtifactContent(artifactId, title, content, saved.currentVersion);
      setSaved(dto);
      setTitle(dto.title);
      setContent(dto.content);
      setConflict(false);
      ide.setTabDirty(tabId, false);
      ide.bumpDataVersion();
      if (ide.saveAndCloseTabIds.includes(tabId)) {
        ide.clearSaveAndClose(tabId);
        ide.closeTabNow(tabId);
      }
    } catch (err) {
      ide.clearSaveAndClose(tabId);
      if (err instanceof ApiError && err.status === 409) {
        setConflict(true);
      } else {
        setSaveError(err instanceof Error ? err.message : "Save failed");
      }
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    if (!saved) return;
    setTitle(saved.title);
    setContent(saved.content);
    setConflict(false);
    setSaveError("");
    ide.setTabDirty(tabId, false);
  };

  if (loading) {
    return (
      <div className="p-6" aria-label="Loading artifact">
        <div className="h-6 w-56 animate-pulse rounded" />
        <div className="mt-2 h-4 w-72 animate-pulse rounded" />
        <div className="mt-4 h-64 animate-pulse rounded-lg border border-outline-variant" />
      </div>
    );
  }

  if (!saved || loadError) {
    return (
      <div className="p-6">
        <p role="alert" className="text-sm text-error">
          {loadError || "This artifact could not be loaded."}
        </p>
        <button
          type="button"
          onClick={() => load()}
          className="mt-3 rounded-lg border border-outline-variant px-3 py-1 text-sm"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          Reload
        </button>
      </div>
    );
  }

  const archived = saved.status === "ARCHIVED";
  const futureLabel = FUTURE_EDITOR_LABELS[saved.type];

  return (
    <div className="flex min-h-0 flex-1 flex-col p-6">
      <label className="sr-only" htmlFor={`editor-title-${artifactId}`}>
        Artifact title
      </label>
      <input
        id={`editor-title-${artifactId}`}
        value={title}
        disabled={archived}
        onChange={(event) => setTitle(event.target.value)}
        className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-xl font-semibold disabled:opacity-60"
        style={{ borderColor: "var(--outline-variant)" }}
      />
      <p className="mt-1 text-sm" style={{ color: "var(--on-surface-variant)" }}>
        {saved.type} · Version {saved.currentVersion} · {saved.status} · {saved.contentFormat}
      </p>
      {futureLabel ? (
        <p className="mt-1 text-xs" style={{ color: "var(--on-surface-variant)" }}>
          {futureLabel} Plain text editing works now.
        </p>
      ) : null}
      {saved.type === "ROADMAP" ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => ide.openSection("section:Roadmaps")}
            className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-label-sm text-on-surface shadow-sm hover:bg-surface-container"
          >
            Open in Roadmaps studio
          </button>
        </div>
      ) : null}

      {archived ? (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-outline-variant p-3 text-sm text-error"
        >
          This artifact is archived. Restore it from the explorer before editing.
        </p>
      ) : null}

      {conflict ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-outline-variant p-3 text-sm"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          <p className="font-medium">This artifact changed since you loaded it.</p>
          <p className="mt-1">
            Your unsaved text is still here. Refresh loads the newest saved version and discards
            your unsaved text. There is no merge yet.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => load()}
              className="rounded-lg border border-outline-variant px-3 py-1 text-sm"
              style={{ borderColor: "var(--outline-variant)" }}
            >
              Refresh to saved version
            </button>
            <button
              type="button"
              onClick={() => setConflict(false)}
              className="rounded-lg border border-outline-variant px-3 py-1 text-sm"
              style={{ borderColor: "var(--outline-variant)" }}
            >
              Keep editing
            </button>
          </div>
        </div>
      ) : null}

      {saveError ? (
        <p role="alert" className="mt-2 text-sm text-error">
          {saveError}
        </p>
      ) : null}

      <label className="sr-only" htmlFor={`editor-content-${artifactId}`}>
        Artifact content
      </label>
      <textarea
        id={`editor-content-${artifactId}`}
        value={content}
        disabled={archived}
        onChange={(event) => setContent(event.target.value)}
        placeholder="Content"
        className="mt-4 min-h-0 flex-1 resize-none rounded-lg border border-outline-variant bg-surface-container-lowest p-3 font-mono text-sm disabled:opacity-60"
        style={{ borderColor: "var(--outline-variant)" }}
      />

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={archived || saving}
          onClick={() => void doSave()}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary shadow-sm disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={archived}
          onClick={discard}
          className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-40"
          style={{ borderColor: "var(--outline-variant)" }}
        >
          Discard changes
        </button>
        <span className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Ctrl+S saves. Unsaved changes show a dot on the tab.
        </span>
      </div>
    </div>
  );
}
