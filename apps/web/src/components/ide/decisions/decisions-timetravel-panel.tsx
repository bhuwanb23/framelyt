"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  DecisionReconstruction,
  DecisionTimelineEntry,
  TimeTravelDiff,
} from "@onesource/shared";
import {
  getDecisionReconstruction,
  getDecisionTimeTravelDiff,
  getTimeTravelTimeline,
  restoreDecisionVersion,
} from "../../../lib/api/decisions";

export function DecisionsTimeTravelPanel({ projectId }: { projectId: string }) {
  const [timeline, setTimeline] = useState<DecisionTimelineEntry[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [version, setVersion] = useState("");
  const [reconstruction, setReconstruction] = useState<DecisionReconstruction | null>(null);
  const [diff, setDiff] = useState<TimeTravelDiff | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadTimeline = useCallback(async () => {
    try {
      setTimeline(await getTimeTravelTimeline(projectId));
    } catch {
      setTimeline([]);
    }
  }, [projectId]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  async function reconstruct() {
    await run(async () => {
      const v = version.trim() ? Number.parseInt(version, 10) : undefined;
      const r = await getDecisionReconstruction(selectedId, v);
      setReconstruction(r);
      setDiff(null);
      setMessage(
        r.exact
          ? `Exact recorded v${r.resolvedVersion}`
          : `Nearest recorded v${r.resolvedVersion} — see gaps`,
      );
    });
  }

  async function loadDiff() {
    await run(async () => {
      const d = await getDecisionTimeTravelDiff(selectedId);
      setDiff(d);
      setMessage(`Latest change materiality: ${d.materiality}`);
    });
  }

  async function restore() {
    await run(async () => {
      const v = reconstruction?.resolvedVersion ?? Number.parseInt(version, 10);
      const cr = await restoreDecisionVersion(projectId, { decisionId: selectedId, version: v });
      setMessage(`Restore proposal drafted: ${cr.changeKey ?? cr.id} (${cr.status})`);
    });
  }

  const snapTitle =
    reconstruction && typeof reconstruction.snapshot.title === "string"
      ? (reconstruction.snapshot.title as string)
      : "";

  return (
    <section aria-label="Decision time travel" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Decision time travel</h3>
        <p className="text-xs text-muted-foreground">
          Reconstruct decisions from recorded revisions only. Unrecorded versions are listed as gaps
          — nothing is invented. Restore drafts a change proposal; it never rewrites history.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          Decision
          <select
            aria-label="Time-travel decision"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="min-w-56 rounded-md border px-2 py-1.5 text-sm"
          >
            <option value="">Select a decision…</option>
            {timeline.map((t) => (
              <option key={t.decisionId} value={t.decisionId}>
                {t.decisionKey ?? t.decisionId.slice(0, 8)} — {t.title} (v{t.currentVersion},{" "}
                {t.revisionCount} recorded)
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Version
          <input
            aria-label="Requested version"
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder="latest"
            inputMode="numeric"
            className="w-24 rounded-md border px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={busy || !selectedId}
          onClick={() => void reconstruct()}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
        >
          Reconstruct
        </button>
        <button
          type="button"
          disabled={busy || !selectedId}
          onClick={() => void loadDiff()}
          className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Diff latest
        </button>
        <button
          type="button"
          disabled={busy || !selectedId || !reconstruction}
          onClick={() => void restore()}
          className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Restore as draft proposal
        </button>
      </div>
      {message ? <p className="text-sm">{message}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {reconstruction ? (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p>
            <strong>Resolved v{reconstruction.resolvedVersion}</strong>
            {reconstruction.exact ? " (exact record)" : " (nearest earlier record)"}
            {snapTitle ? ` — “${snapTitle}”` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Recorded versions: {reconstruction.availableVersions.join(", ") || "none"}
          </p>
          {reconstruction.gaps.length > 0 ? (
            <ul className="list-disc pl-5 text-destructive">
              {reconstruction.gaps.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No gaps.</p>
          )}
        </div>
      ) : null}
      {diff ? (
        <div className="space-y-1 rounded-md border p-3 text-sm">
          <p>
            Materiality: <strong>{diff.materiality}</strong>
            {diff.category ? ` · ${diff.category}` : ""}
          </p>
          {diff.fieldChanges.length === 0 ? (
            <p className="text-xs text-muted-foreground">No field changes between records.</p>
          ) : (
            <ul className="list-disc pl-5">
              {diff.fieldChanges.map((f) => (
                <li key={f.field}>
                  {f.field}: {String(f.before ?? "∅")} → {String(f.after ?? "∅")}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
