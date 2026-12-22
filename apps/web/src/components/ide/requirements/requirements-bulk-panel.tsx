"use client";

import { useState } from "react";
import type { RequirementDto, RequirementLifecycle } from "@onesource/shared";
import { bulkTransition } from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-muted-foreground";
const LIFECYCLES: RequirementLifecycle[] = [
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "SUPERSEDED",
  "ARCHIVED",
];

interface Props {
  projectId: string;
  siblings: RequirementDto[];
  onListChanged: () => void;
}

/**
 * Stage 3.8.20 bulk operations: lifecycle transitions for a checked subset,
 * applied through the normal versioned update path (each item its own
 * revision; invalid transitions are skipped with reasons, never forced).
 */
export function RequirementsBulkPanel({ projectId, siblings, onListChanged }: Props) {
  const [lifecycle, setLifecycle] = useState<RequirementLifecycle>("SUBMITTED");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function apply() {
    if (checked.size === 0) {
      setError("Select at least one requirement.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await bulkTransition(projectId, {
        items: [...checked].map((id) => ({ id, lifecycle })),
      });
      const skippedText =
        res.skipped.length > 0
          ? ` Skipped ${res.skipped.length}: ${res.skipped
              .map((s) => {
                const found = siblings.find((r) => r.id === s.id);
                return `${found?.key ?? s.id} (${s.reason})`;
              })
              .join("; ")}`
          : "";
      setMessage(`Moved ${res.updated.length} requirement(s) to ${lifecycle}.${skippedText}`);
      setChecked(new Set());
      onListChanged();
    } catch {
      setError("Bulk transition failed — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div aria-label="Bulk operations" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Bulk operations</h3>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      {siblings.length === 0 ? (
        <p className="text-xs text-muted-foreground">No requirements to bulk-update.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {siblings.slice(0, 50).map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                aria-label={`Bulk select ${r.key}`}
                checked={checked.has(r.id)}
                onChange={() => toggle(r.id)}
              />
              <span>
                <span className="font-medium">{r.key}</span> {r.title}{" "}
                <span className="text-xs text-muted-foreground">{r.lifecycle}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label className={labelCls} htmlFor="req-bulk-lifecycle">
            Move selected to
          </label>
          <select
            id="req-bulk-lifecycle"
            className={inputCls}
            value={lifecycle}
            onChange={(e) => setLifecycle(e.target.value as RequirementLifecycle)}
          >
            {LIFECYCLES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          disabled={busy || checked.size === 0}
          onClick={() => void apply()}
        >
          {busy ? "Applying…" : "Apply bulk transition"}
        </button>
      </div>
    </div>
  );
}
