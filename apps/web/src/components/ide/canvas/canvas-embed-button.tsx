"use client";

import { useEffect, useState, type JSX } from "react";
import type { CanvasRevisionSummary, CanvasSummaryDto } from "@onesource/shared";
import { listCanvasRevisions, listCanvases } from "@/lib/api/canvas";

/**
 * 3.6.18: "Insert canvas embed" entry in the Document Studio toolbar
 * row. Self-contained (button + picker dialog) so the legacy
 * document-editor only gains a one-line render plus the insert
 * callback. Embeds reuse the embeddedArtifact node (live or pinned);
 * rendering lives in CanvasEmbedRenderer.
 */

export function InsertCanvasEmbedButton({
  getProjectId,
  onInsert,
}: {
  getProjectId: () => string;
  onInsert: (artifactId: string, pinnedVersion: number | null, label: string) => void;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const [canvases, setCanvases] = useState<CanvasSummaryDto[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [pinned, setPinned] = useState(false);
  const [revisions, setRevisions] = useState<CanvasRevisionSummary[]>([]);
  const [revision, setRevision] = useState("");
  const [error, setError] = useState<string | null>(null);
  const projectId = getProjectId();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void listCanvases(projectId)
      .then((list) => {
        if (!cancelled) setCanvases(list);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load project canvases.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, projectId]);

  useEffect(() => {
    if (!open || !selectedId || !pinned) return;
    let cancelled = false;
    void listCanvasRevisions(selectedId)
      .then((list) => {
        if (!cancelled) setRevisions(list);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load revisions for that canvas.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedId, pinned]);

  if (!projectId) return null;
  const selected = canvases.find((c) => c.id === selectedId) ?? null;

  return (
    <>
      <button
        type="button"
        aria-label="Insert canvas embed"
        onClick={() => setOpen(true)}
        className="rounded border px-2 py-1 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
        style={{ borderColor: "var(--border)" }}
      >
        Insert canvas embed
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.35)" }}
          role="dialog"
          aria-label="Insert canvas embed"
        >
          <div className="w-80 rounded border bg-background p-4 shadow-xl">
            <h2 className="text-sm font-semibold">Embed a canvas</h2>
            {error ? (
              <p role="alert" className="mt-2 text-xs text-red-600">
                {error}
              </p>
            ) : null}
            <label className="mt-3 block text-xs">
              Canvas{" "}
              <select
                aria-label="Canvas to embed"
                className="w-full rounded border bg-transparent px-1 py-1"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                <option value="">— choose a canvas —</option>
                {canvases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} (v{c.currentRevision})
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="mt-3">
              <legend className="text-xs font-semibold">Version</legend>
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="embed-mode"
                  checked={!pinned}
                  onChange={() => setPinned(false)}
                />
                Live (always latest)
              </label>
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input
                  type="radio"
                  name="embed-mode"
                  checked={pinned}
                  onChange={() => setPinned(true)}
                />
                Pinned to a revision
              </label>
            </fieldset>
            {pinned ? (
              <label className="mt-2 block text-xs">
                Revision{" "}
                <select
                  aria-label="Pinned revision"
                  className="w-full rounded border bg-transparent px-1 py-1"
                  value={revision}
                  onChange={(e) => setRevision(e.target.value)}
                >
                  <option value="">— choose —</option>
                  {revisions.map((rev) => (
                    <option key={rev.version} value={rev.version}>
                      v{rev.version}
                      {rev.label ? ` — ${rev.label}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="rounded border px-2 py-1 text-xs"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded border bg-blue-600 px-2 py-1 text-xs text-white"
                disabled={!selected || (pinned && !revision)}
                onClick={() => {
                  if (!selected) return;
                  onInsert(selected.artifactId, pinned ? Number(revision) : null, selected.title);
                  setOpen(false);
                }}
              >
                Insert embed
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
