"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import {
  elementLabel,
  isEmptyDiff,
  type AdoptElementsPreviewDto,
  type CanvasBranchSummary,
  type CanvasDocument,
  type CanvasDocumentDiffDto,
  type CanvasRevisionSummary,
} from "@onesource/shared";
import {
  adoptElementsPreview,
  aiEditApply,
  compareCanvasRevisions,
  createCanvasBranch,
  getCanvas,
  listCanvasBranches,
  listCanvasRevisions,
  listCanvases,
  restoreCanvasRevision,
  setCanvasRevisionLabel,
} from "@/lib/api/canvas";

/**
 * 3.6.15 history panel: revision list with named snapshots, restore
 * (copy-forward), revision compare, branches, and adopt-merge from
 * another canvas (preview here, applied through the AI-edit apply
 * path — one safety model).
 */

function DiffList({ diff }: { diff: CanvasDocumentDiffDto }): JSX.Element {
  if (isEmptyDiff(diff)) return <p className="text-xs">No differences.</p>;
  const lines: string[] = [];
  for (const el of diff.addedElements) lines.push(`Added element: ${el.label}`);
  for (const el of diff.removedElements) lines.push(`Removed element: ${el.label}`);
  for (const el of diff.changedElements)
    lines.push(`Changed ${el.label} (${el.fields.join(", ")})`);
  for (const c of diff.addedConnections) lines.push(`Added connection: ${c.label}`);
  for (const c of diff.removedConnections) lines.push(`Removed connection: ${c.label}`);
  for (const c of diff.changedConnections)
    lines.push(`Changed connection ${c.label} (${c.fields.join(", ")})`);
  return (
    <ul className="list-inside list-disc text-xs">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

export function CanvasHistoryPanel({
  canvasId,
  projectId,
  currentRevision,
  onApplied,
  onOpenCanvas,
  onClose,
}: {
  canvasId: string;
  projectId: string;
  currentRevision: number;
  onApplied: (dto: { document: CanvasDocument; currentRevision: number }) => void;
  onOpenCanvas: (artifactId: string, title: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [revisions, setRevisions] = useState<CanvasRevisionSummary[]>([]);
  const [branches, setBranches] = useState<CanvasBranchSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [compareLeft, setCompareLeft] = useState<number | null>(null);
  const [compareRight, setCompareRight] = useState<number | null>(null);
  const [diff, setDiff] = useState<CanvasDocumentDiffDto | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [sources, setSources] = useState<{ id: string; title: string }[]>([]);
  const [sourceElements, setSourceElements] = useState<{ id: string; label: string }[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [adoptPreview, setAdoptPreview] = useState<AdoptElementsPreviewDto | null>(null);

  const load = useCallback(async () => {
    try {
      const [revList, branchList, canvases] = await Promise.all([
        listCanvasRevisions(canvasId),
        listCanvasBranches(canvasId),
        listCanvases(projectId),
      ]);
      setRevisions(revList);
      setBranches(branchList);
      setSources(
        canvases.filter((c) => c.id !== canvasId).map((c) => ({ id: c.id, title: c.title })),
      );
      setError(null);
    } catch {
      setError("Could not load history.");
    }
  }, [canvasId, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!sourceId) {
      setSourceElements([]);
      return;
    }
    let cancelled = false;
    void getCanvas(sourceId)
      .then((dto) => {
        if (cancelled) return;
        setSourceElements(
          dto.document.elements.map((el) => ({ id: el.id, label: elementLabel(el) })),
        );
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the source canvas.");
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId]);

  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const onRestore = (version: number) =>
    run(async () => {
      const dto = await restoreCanvasRevision(canvasId, version, {
        version,
        expectedRevision: currentRevision,
      });
      onApplied(dto);
      onClose();
    }, "Restore failed.");

  const onLabel = (version: number) => {
    const label = window.prompt(`Name revision ${version} (named snapshot):`);
    if (!label?.trim()) return;
    void run(async () => {
      await setCanvasRevisionLabel(canvasId, version, { label: label.trim() });
      await load();
    }, "Could not label the revision.");
  };

  const onCompare = () =>
    void run(async () => {
      if (compareLeft === null || compareRight === null) return;
      setDiff(await compareCanvasRevisions(canvasId, compareLeft, compareRight));
    }, "Compare failed.");

  const onCreateBranch = () =>
    void run(async () => {
      const name = branchName.trim();
      if (!name) return;
      await createCanvasBranch(canvasId, { name });
      setBranchName("");
      await load();
    }, "Could not create the branch.");

  const onAdoptPreview = () =>
    void run(async () => {
      const preview = await adoptElementsPreview(canvasId, {
        sourceCanvasId: sourceId,
        elementIds: picked,
        connectionIds: [],
      });
      setAdoptPreview(preview);
    }, "Adopt preview failed.");

  const onAdoptApply = () =>
    void run(async () => {
      if (!adoptPreview) return;
      const dto = await aiEditApply(canvasId, {
        baseRevision: adoptPreview.baseRevision,
        operations: adoptPreview.batch.operations,
      });
      onApplied(dto);
      onClose();
    }, "Adopt apply failed. Reload and try again.");

  return (
    <aside
      aria-label="Canvas history"
      className="absolute right-2 top-2 z-20 max-h-[85%] w-96 overflow-y-auto rounded border bg-background p-3 shadow-lg"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">History &amp; branches</h2>
        <button
          type="button"
          aria-label="Close history panel"
          className="rounded border px-2 py-0.5 text-xs"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-error">
          {error}
        </p>
      ) : null}

      <h3 className="mt-3 text-xs font-semibold">Revisions</h3>
      <ul className="mt-1 space-y-1">
        {[...revisions].reverse().map((rev) => (
          <li key={rev.version} className="flex items-center gap-2 text-xs">
            <span className="font-medium">v{rev.version}</span>
            <span className="flex-1 truncate">{rev.label ?? "—"}</span>
            <button
              type="button"
              className="rounded border px-1.5 py-0.5"
              disabled={busy || rev.version === currentRevision}
              onClick={() => onRestore(rev.version)}
            >
              Restore
            </button>
            <button
              type="button"
              className="rounded border px-1.5 py-0.5"
              disabled={busy}
              onClick={() => onLabel(rev.version)}
            >
              Name
            </button>
          </li>
        ))}
      </ul>

      <h3 className="mt-3 text-xs font-semibold">Compare revisions</h3>
      <div className="mt-1 flex items-center gap-2 text-xs">
        <label>
          From{" "}
          <select
            aria-label="Compare from version"
            value={compareLeft ?? ""}
            onChange={(e) => setCompareLeft(Number(e.target.value))}
          >
            <option value="">—</option>
            {revisions.map((r) => (
              <option key={r.version} value={r.version}>
                v{r.version}
              </option>
            ))}
          </select>
        </label>
        <label>
          To{" "}
          <select
            aria-label="Compare to version"
            value={compareRight ?? ""}
            onChange={(e) => setCompareRight(Number(e.target.value))}
          >
            <option value="">—</option>
            {revisions.map((r) => (
              <option key={r.version} value={r.version}>
                v{r.version}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="rounded border px-2 py-0.5"
          disabled={busy || compareLeft === null || compareRight === null}
          onClick={onCompare}
        >
          Compare
        </button>
      </div>
      {diff ? (
        <div className="mt-2 rounded border p-2">
          <DiffList diff={diff} />
        </div>
      ) : null}

      <h3 className="mt-3 text-xs font-semibold">Branches</h3>
      <div className="mt-1 flex gap-2">
        <input
          aria-label="Branch name"
          className="min-w-0 flex-1 rounded border bg-transparent px-2 py-1 text-xs"
          value={branchName}
          placeholder="Branch name"
          onChange={(e) => setBranchName(e.target.value)}
        />
        <button
          type="button"
          className="rounded border px-2 py-1 text-xs"
          disabled={busy || !branchName.trim()}
          onClick={onCreateBranch}
        >
          Create branch
        </button>
      </div>
      <ul className="mt-1 space-y-1">
        {branches.map((branch) => (
          <li key={branch.id} className="flex items-center gap-2 text-xs">
            <span className="flex-1 truncate">{branch.branchName ?? branch.title}</span>
            <button
              type="button"
              className="rounded border px-1.5 py-0.5"
              onClick={() => onOpenCanvas(branch.artifactId, branch.title)}
            >
              Open
            </button>
          </li>
        ))}
      </ul>

      <h3 className="mt-3 text-xs font-semibold">Adopt from another canvas</h3>
      <label className="mt-1 block text-xs">
        Source{" "}
        <select
          aria-label="Adopt source canvas"
          className="w-full rounded border bg-transparent px-1 py-1"
          value={sourceId}
          onChange={(e) => {
            setSourceId(e.target.value);
            setPicked([]);
            setAdoptPreview(null);
          }}
        >
          <option value="">— choose a canvas —</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>
      {sourceElements.length > 0 ? (
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
          {sourceElements.map((el) => (
            <li key={el.id} className="text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={picked.includes(el.id)}
                  onChange={(e) =>
                    setPicked((prev) =>
                      e.target.checked ? [...prev, el.id] : prev.filter((id) => id !== el.id),
                    )
                  }
                />
                <span className="truncate">{el.label}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        className="mt-2 rounded border px-2 py-1 text-xs"
        disabled={busy || !sourceId}
        onClick={onAdoptPreview}
      >
        Preview adopt
      </button>
      {adoptPreview ? (
        <div className="mt-2 rounded border p-2 text-xs">
          <p>{adoptPreview.summary}</p>
          <button
            type="button"
            className="mt-2 rounded border bg-primary px-2 py-1 font-medium text-on-primary"
            disabled={busy}
            onClick={onAdoptApply}
          >
            Apply adopt
          </button>
        </div>
      ) : null}
    </aside>
  );
}
