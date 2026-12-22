"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  BaselineCompare,
  RequirementBaselineDto,
  RequirementBaselineSummary,
} from "@onesource/shared";
import {
  compareBaseline,
  createBaseline,
  getBaseline,
  listBaselines,
} from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";

interface Props {
  projectId: string;
  refreshKey: string;
}

/**
 * Stage 3.8.15 baselines: immutable snapshots of the APPROVED set.
 * Create freezes key+version+payload per requirement; compare shows drift
 * (added/removed/changed) without ever mutating the baseline.
 */
export function RequirementsBaselinePanel({ projectId, refreshKey }: Props) {
  const [name, setName] = useState("");
  const [versionLabel, setVersionLabel] = useState("");
  const [baselines, setBaselines] = useState<RequirementBaselineSummary[]>([]);
  const [selected, setSelected] = useState<RequirementBaselineDto | null>(null);
  const [compare, setCompare] = useState<BaselineCompare | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBaselines(await listBaselines(projectId));
    } catch {
      setError("Could not load baselines. Try again.");
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function create() {
    if (!name.trim() || !versionLabel.trim()) {
      setError("Baseline name and version label are required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createBaseline(projectId, {
        name: name.trim(),
        versionLabel: versionLabel.trim(),
      });
      setSelected(created);
      setCompare(null);
      setName("");
      setVersionLabel("");
      await load();
    } catch {
      setError("Could not create the baseline — approve at least one requirement first.");
    } finally {
      setBusy(false);
    }
  }

  async function open(baselineId: string) {
    setError(null);
    setCompare(null);
    try {
      setSelected(await getBaseline(baselineId));
    } catch {
      setError("Could not load the baseline. Try again.");
    }
  }

  async function runCompare() {
    if (!selected) return;
    setError(null);
    try {
      setCompare(await compareBaseline(selected.id));
    } catch {
      setError("Could not compare the baseline. Try again.");
    }
  }

  return (
    <div aria-label="Requirement baselines" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Baselines</h3>
      <p className="text-xs text-muted-foreground">
        Immutable snapshots of the APPROVED set. Later edits never mutate a baseline — compare shows
        the drift.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-baseline-name">
        Baseline name
      </label>
      <input
        id="req-baseline-name"
        className={inputCls}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="MVP Requirements Baseline"
      />
      <label className={labelCls} htmlFor="req-baseline-label">
        Version label
      </label>
      <input
        id="req-baseline-label"
        className={inputCls}
        value={versionLabel}
        onChange={(e) => setVersionLabel(e.target.value)}
        placeholder="v1.0"
      />
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        disabled={busy}
        onClick={() => void create()}
      >
        {busy ? "Creating…" : "Create baseline"}
      </button>
      {baselines.length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label="Baseline list">
          {baselines.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className="rounded border px-2 py-1 text-left text-sm"
                aria-label={`Baseline ${b.name} ${b.versionLabel}`}
                onClick={() => void open(b.id)}
              >
                {b.name} ({b.versionLabel}) · {b.itemCount} items · {b.status}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No baselines yet.</p>
      )}
      {selected ? (
        <div aria-label="Baseline detail" className="flex flex-col gap-2">
          <p className="text-sm font-medium">
            {selected.name} ({selected.versionLabel}) — {selected.items.length} frozen requirements
          </p>
          <ul className="flex flex-col gap-0.5 text-sm">
            {selected.items.map((i) => (
              <li key={i.id}>
                <span className="font-medium">{i.reqKey}</span> {i.title}{" "}
                <span className="text-xs text-muted-foreground">
                  v{i.entityVersion} · {i.lifecycle} · {i.scope}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="self-start rounded border px-2.5 py-1 text-xs"
            aria-label={`Compare baseline ${selected.name}`}
            onClick={() => void runCompare()}
          >
            Compare with current
          </button>
          {compare ? (
            <div aria-label="Baseline comparison" className="flex flex-col gap-1 text-sm">
              <p>
                Added: {compare.added.length} · Removed: {compare.removed.length} · Changed:{" "}
                {compare.changed.length} · Unchanged: {compare.unchangedCount}
              </p>
              {compare.added.map((a) => (
                <p key={a.key} className="text-xs">
                  + {a.key} {a.title}
                </p>
              ))}
              {compare.removed.map((r) => (
                <p key={r.key} className="text-xs">
                  − {r.key} {r.title} (was v{r.baselineVersion})
                </p>
              ))}
              {compare.changed.map((c) => (
                <p key={c.key} className="text-xs">
                  ~ {c.key} {c.title} (baseline v{c.baselineVersion} → current v{c.currentVersion})
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
