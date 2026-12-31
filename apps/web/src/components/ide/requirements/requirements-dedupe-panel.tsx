"use client";

import { useEffect, useState } from "react";
import type { DedupeResolution, DedupeScan } from "@onesource/shared";
import { getLatestDedupe, resolveDedupePair, runDedupeScan } from "@/lib/api/requirements";

const RESOLUTIONS: Array<Exclude<DedupeResolution, "PENDING">> = [
  "MERGED",
  "KEEP_SEPARATE",
  "INTENTIONAL",
  "CONFLICT_RESOLVED",
  "DISMISSED",
];

interface Props {
  projectId: string;
  refreshKey: string;
}

/**
 * Stage 3.8.10 duplicate & conflict scan: pairs are candidates; the human
 * picks the resolution. MERGED copies criteria into the earlier requirement
 * and archives the later one (server-side, copy-forward).
 */
export function RequirementsDedupePanel({ projectId, refreshKey }: Props) {
  const [scan, setScan] = useState<DedupeScan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    getLatestDedupe(projectId)
      .then((latest) => {
        if (!cancelled) setScan(latest);
      })
      .catch(() => {
        if (!cancelled) setScan(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, refreshKey]);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setScan(await runDedupeScan(projectId));
    } catch {
      setError("Scan failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function applyResolution(pairId: string) {
    const resolution = (choices[pairId] || "KEEP_SEPARATE") as Exclude<DedupeResolution, "PENDING">;
    setError(null);
    try {
      setScan(await resolveDedupePair(projectId, pairId, { resolution }));
    } catch {
      setError("Could not apply the resolution. The pair may have changed — rescan.");
    }
  }

  return (
    <div aria-label="Duplicate and conflict scan" className="flex flex-col gap-2 border-t pt-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Duplicates &amp; conflicts</h3>
        <button
          type="button"
          className="rounded border px-2.5 py-1 text-xs"
          disabled={busy}
          onClick={() => void run()}
        >
          {busy ? "Scanning…" : "Scan for duplicates and conflicts"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      ) : null}
      {!scan ? (
        <p className="text-xs text-on-surface-variant">
          No scan yet. Run one to check consistency.
        </p>
      ) : scan.pairs.length === 0 ? (
        <p className="text-xs text-on-surface-variant">
          No candidate pairs found in the latest scan.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {scan.pairs.map((pair) => (
            <li key={pair.id} className="rounded border px-2.5 py-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {pair.aKey} vs {pair.bKey}
                </span>
                <span className="rounded-lg bg-secondary-container px-1.5 py-0.5 text-xs font-medium text-on-secondary-container">
                  {pair.kind}
                </span>
                <span className="text-xs text-on-surface-variant">
                  similarity {Math.round(pair.similarity * 100)}%
                </span>
                <span className="text-xs">{pair.resolution}</span>
              </div>
              <p className="text-xs text-on-surface-variant">
                {pair.aTitle} ↔ {pair.bTitle}
              </p>
              <p className="text-xs text-on-surface-variant">{pair.explanation}</p>
              {pair.resolution === "PENDING" ? (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label
                    className="text-xs text-on-surface-variant"
                    htmlFor={`pair-res-${pair.id}`}
                  >
                    Resolution for {pair.aKey} vs {pair.bKey}
                  </label>
                  <select
                    id={`pair-res-${pair.id}`}
                    className="rounded border px-2 py-1 text-sm"
                    value={choices[pair.id] ?? "KEEP_SEPARATE"}
                    onChange={(e) => setChoices((prev) => ({ ...prev, [pair.id]: e.target.value }))}
                  >
                    {RESOLUTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="rounded border px-2.5 py-1 text-xs"
                    aria-label={`Apply resolution for ${pair.aKey} vs ${pair.bKey}`}
                    onClick={() => void applyResolution(pair.id)}
                  >
                    Apply resolution
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
