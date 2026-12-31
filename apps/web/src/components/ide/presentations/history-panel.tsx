"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { PresentationDiff, PresentationDto, PresentationRevisionDto } from "@onesource/shared";
import {
  createPresentationBranch,
  getPresentationDiff,
  getPresentationHistory,
  listPresentationBranches,
  mergePresentationSlides,
  namePresentationRevision,
  restorePresentation,
} from "@/lib/api/presentations";

/**
 * Stage 3.13.18: history panel — named versions, restore, diff,
 * branches, and selective merge over the revision snapshots.
 */

const btnStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 12,
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
};

const inputStyle: React.CSSProperties = {
  border: "1px solid var(--outline-variant)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 12,
  background: "transparent",
  color: "inherit",
};

interface HistoryPanelProps {
  deckId: string;
  deckVersion: number;
  onChanged: () => void;
  onNotice: (message: string) => void;
}

export function HistoryPanel({
  deckId,
  deckVersion,
  onChanged,
  onNotice,
}: HistoryPanelProps): JSX.Element {
  const [history, setHistory] = useState<PresentationRevisionDto[]>([]);
  const [branches, setBranches] = useState<PresentationDto[]>([]);
  const [labelDrafts, setLabelDrafts] = useState<Record<number, string>>({});
  const [fromVersion, setFromVersion] = useState<string>("");
  const [toVersion, setToVersion] = useState<string>("");
  const [diff, setDiff] = useState<PresentationDiff | null>(null);
  const [branchName, setBranchName] = useState("");
  const [mergeFrom, setMergeFrom] = useState<string>("");
  const [mergeSlideIds, setMergeSlideIds] = useState("");
  const [busyLocal, setBusyLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [rows, branchRows] = await Promise.all([
        getPresentationHistory(deckId),
        listPresentationBranches(deckId),
      ]);
      setHistory(rows);
      setBranches(branchRows);
    } catch {
      // Panel may mount before the deck is readable; stay silent.
      setHistory([]);
      setBranches([]);
    }
  }, [deckId]);

  useEffect(() => {
    setDiff(null);
    setFromVersion("");
    setToVersion("");
    setBranchName("");
    void reload();
  }, [reload]);

  const run = async (action: () => Promise<void>, notice: string) => {
    setBusyLocal(true);
    setError(null);
    try {
      await action();
      onNotice(notice);
      onChanged();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const saveLabel = (version: number) =>
    void run(async () => {
      await namePresentationRevision(deckId, version, {
        label: (labelDrafts[version] ?? "").trim() || null,
      });
    }, `Version ${version} renamed.`);

  const restore = (version: number) =>
    void run(async () => {
      await restorePresentation(deckId, { version, expectedVersion: deckVersion });
    }, `Restored version ${version}.`);

  const compare = async () => {
    setBusyLocal(true);
    setError(null);
    try {
      setDiff(
        await getPresentationDiff(deckId, {
          fromVersion: Number(fromVersion),
          toVersion: Number(toVersion),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyLocal(false);
    }
  };

  const createBranch = () =>
    void run(async () => {
      await createPresentationBranch(deckId, { name: branchName.trim() });
      setBranchName("");
    }, "Branch created.");

  const merge = () =>
    void run(async () => {
      await mergePresentationSlides(deckId, {
        fromVersion: Number(mergeFrom),
        expectedVersion: deckVersion,
        slideIds: mergeSlideIds
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
    }, "Slides merged.");

  const versionOptions = (
    <>
      <option value="">Select version</option>
      {history.map((r) => (
        <option key={r.id} value={r.version}>
          v{r.version}
          {r.label ? ` — ${r.label}` : ""}
        </option>
      ))}
    </>
  );

  return (
    <section aria-label="Presentation history" className="flex flex-col gap-2 border-t pt-2">
      <h3
        className="text-xs font-semibold tracking-wide"
        style={{ color: "var(--on-surface-variant)" }}
      >
        VERSIONS &amp; BRANCHES
      </h3>

      {history.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          No recorded versions yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {history.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-1 text-xs">
              <span className="font-medium">v{r.version}</span>
              <span style={{ color: "var(--on-surface-variant)" }}>{r.summary ?? "change"}</span>
              {r.label ? <span className="font-medium">“{r.label}”</span> : null}
              <input
                aria-label={`Label for version ${r.version}`}
                style={inputStyle}
                placeholder="Version label"
                defaultValue={r.label ?? ""}
                onChange={(e) =>
                  setLabelDrafts((prev) => ({ ...prev, [r.version]: e.target.value }))
                }
              />
              <button
                type="button"
                style={btnStyle}
                disabled={busyLocal}
                aria-label={`Name version ${r.version}`}
                onClick={() => saveLabel(r.version)}
              >
                Name
              </button>
              <button
                type="button"
                style={btnStyle}
                disabled={busyLocal || r.version === deckVersion}
                aria-label={`Restore version ${r.version}`}
                onClick={() => restore(r.version)}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-1">
        <select
          aria-label="Diff from version"
          style={inputStyle}
          value={fromVersion}
          onChange={(e) => setFromVersion(e.target.value)}
        >
          {versionOptions}
        </select>
        <select
          aria-label="Diff to version"
          style={inputStyle}
          value={toVersion}
          onChange={(e) => setToVersion(e.target.value)}
        >
          {versionOptions}
        </select>
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal || !fromVersion || !toVersion}
          onClick={() => void compare()}
        >
          Compare versions
        </button>
      </div>

      {diff ? (
        <div className="text-xs">
          {diff.incomplete ? (
            <p style={{ color: "#b45309" }}>
              One side is a legacy deck-only snapshot; slide-level changes are unavailable.
            </p>
          ) : null}
          {diff.deckChanges.map((change) => (
            <p key={change.field}>
              <span className="font-medium">{change.field}:</span> {change.from ?? "(none)"} →{" "}
              {change.to ?? "(none)"}
            </p>
          ))}
          {diff.addedSlideIds.length > 0 ? <p>Slides added: {diff.addedSlideIds.length}</p> : null}
          {diff.removedSlideIds.length > 0 ? (
            <p>Slides removed: {diff.removedSlideIds.length}</p>
          ) : null}
          {diff.changedSlides.map((s) => (
            <p key={s.slideId}>
              Slide {s.slideId}: {s.changedElementIds.length} element(s) changed
              {s.addedElementIds.length > 0 ? `, ${s.addedElementIds.length} added` : ""}
              {s.removedElementIds.length > 0 ? `, ${s.removedElementIds.length} removed` : ""}
            </p>
          ))}
          {diff.deckChanges.length === 0 &&
          diff.addedSlideIds.length === 0 &&
          diff.removedSlideIds.length === 0 &&
          diff.changedSlides.length === 0 ? (
            <p style={{ color: "var(--on-surface-variant)" }}>
              No differences between these versions.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        <input
          aria-label="New branch name"
          style={inputStyle}
          placeholder="Branch name"
          value={branchName}
          onChange={(e) => setBranchName(e.target.value)}
        />
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal || !branchName.trim()}
          onClick={createBranch}
        >
          Create branch
        </button>
      </div>
      {branches.length > 1 ? (
        <ul className="text-xs">
          {branches.map((b) => (
            <li key={b.id}>
              {b.branchName ?? b.title}
              {b.branchOfId ? " (branch)" : " (main)"}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        <select
          aria-label="Merge from version"
          style={inputStyle}
          value={mergeFrom}
          onChange={(e) => setMergeFrom(e.target.value)}
        >
          {versionOptions}
        </select>
        <input
          aria-label="Slide ids to merge"
          style={inputStyle}
          placeholder="Comma-separated slide ids"
          value={mergeSlideIds}
          onChange={(e) => setMergeSlideIds(e.target.value)}
        />
        <button
          type="button"
          style={btnStyle}
          disabled={busyLocal || !mergeFrom || !mergeSlideIds.trim()}
          onClick={merge}
        >
          Merge slides
        </button>
      </div>

      {error ? (
        <p className="text-xs" role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
