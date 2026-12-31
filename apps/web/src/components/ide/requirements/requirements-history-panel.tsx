"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  RequirementActivityEntry,
  RequirementDto,
  RequirementRevisionDetail,
  RequirementRevisionDiff,
  RequirementRevisionSummary,
} from "@onesource/shared";
import {
  diffRevisions,
  getRequirementActivity,
  getRevision,
  listRevisions,
  restoreRevision,
} from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-on-surface-variant";

interface Props {
  requirement: RequirementDto | null;
  onChanged: (dto: RequirementDto) => void;
}

function short(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

/**
 * Stage 3.8.16 version history: immutable revisions with actor + reason,
 * snapshot viewing, field-level diff, and copy-forward restore (restore
 * creates a new version — history is never rewritten).
 */
export function RequirementsHistoryPanel({ requirement, onChanged }: Props) {
  const [revisions, setRevisions] = useState<RequirementRevisionSummary[]>([]);
  const [detail, setDetail] = useState<RequirementRevisionDetail | null>(null);
  const [fromV, setFromV] = useState("");
  const [toV, setToV] = useState("");
  const [diff, setDiff] = useState<RequirementRevisionDiff | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activity, setActivity] = useState<RequirementActivityEntry[]>([]);

  const reqId = requirement?.id;
  const version = requirement?.version;
  const load = useCallback(async () => {
    if (!reqId) return;
    try {
      setRevisions(await listRevisions(reqId));
    } catch {
      setRevisions([]);
    }
    try {
      setActivity(await getRequirementActivity(reqId));
    } catch {
      setActivity([]);
    }
  }, [reqId]);

  useEffect(() => {
    void load();
    setDetail(null);
    setDiff(null);
  }, [load, version]);

  if (!requirement) {
    return (
      <p className="text-sm text-on-surface-variant">Select a requirement to see its history.</p>
    );
  }
  const req = requirement;

  async function view(v: number) {
    setError(null);
    try {
      setDetail(await getRevision(req.id, v));
    } catch {
      setError("Could not load that revision. Try again.");
    }
  }

  async function restore(v: number) {
    setBusy(true);
    setError(null);
    try {
      onChanged(await restoreRevision(req.id, v));
    } catch {
      setError("Could not restore that version. Reload and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function runDiff() {
    const from = Number(fromV);
    if (!Number.isInteger(from) || from < 1) {
      setError("Pick a 'from' version first.");
      return;
    }
    setError(null);
    try {
      setDiff(await diffRevisions(req.id, from, toV ? Number(toV) : undefined));
    } catch {
      setError("Could not compute the diff. Try again.");
    }
  }

  const versionOptions = (
    value: string,
    set: (v: string) => void,
    id: string,
    label: string,
    allowCurrent: boolean,
  ) => (
    <>
      <label className={labelCls} htmlFor={id}>
        {label}
      </label>
      <select id={id} className={inputCls} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{allowCurrent ? "(current)" : "(pick)"}</option>
        {revisions.map((r) => (
          <option key={r.id} value={r.version}>
            v{r.version}
          </option>
        ))}
      </select>
    </>
  );

  return (
    <div aria-label="Requirement history" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Version history</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      {revisions.length === 0 ? (
        <p className="text-xs text-on-surface-variant">No revisions recorded yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {revisions.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <button
                type="button"
                className="rounded border px-2 py-0.5 text-xs font-medium"
                aria-label={`View version ${r.version}`}
                onClick={() => void view(r.version)}
              >
                v{r.version}
              </button>
              <span className="flex-1 text-xs text-on-surface-variant">
                {r.changeReason ?? "(no reason)"} · {new Date(r.createdAt).toLocaleDateString()}
              </span>
              <button
                type="button"
                className="rounded border px-2 py-0.5 text-xs"
                aria-label={`Restore version ${r.version}`}
                disabled={busy}
                onClick={() => void restore(r.version)}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      {detail ? (
        <div aria-label="Revision snapshot" className="flex flex-col gap-1 rounded border p-2">
          <p className="text-sm font-medium">
            v{detail.version} — {detail.snapshot.title}
          </p>
          <p className="text-xs text-on-surface-variant">
            {detail.snapshot.lifecycle} · {detail.changeReason ?? "(no reason)"}
          </p>
          <p className="text-sm">
            {typeof detail.snapshot.payload.statement === "string"
              ? detail.snapshot.payload.statement
              : "(no description in snapshot)"}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        {versionOptions(fromV, setFromV, "req-diff-from", "Diff from version", false)}
        {versionOptions(toV, setToV, "req-diff-to", "Diff to version", true)}
        <button
          type="button"
          className="rounded border px-2.5 py-1 text-xs"
          onClick={() => void runDiff()}
        >
          Show diff
        </button>
      </div>
      {diff ? (
        <div aria-label="Revision diff" className="flex flex-col gap-1">
          <p className="text-xs text-on-surface-variant">
            v{diff.fromVersion} → v{diff.toVersion}: {diff.changes.length} changed field(s)
          </p>
          {diff.changes.map((c) => (
            <p key={c.field} className="text-xs">
              <span className="font-medium">{c.field}:</span> {short(c.before)} → {short(c.after)}
            </p>
          ))}
        </div>
      ) : null}
      <div aria-label="Activity timeline" className="flex flex-col gap-1 border-t pt-2">
        <h4 className="text-sm font-medium">Activity</h4>
        {activity.length === 0 ? (
          <p className="text-xs text-on-surface-variant">No activity recorded yet.</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {activity.map((a, i) => (
              <li key={`${a.refId ?? "x"}-${i}`} className="text-xs">
                <span className="font-medium">{a.kind}</span>{" "}
                <span className="text-on-surface-variant">
                  {new Date(a.at).toLocaleString()}
                  {a.actorId ? ` · ${a.actorId.slice(0, 8)}…` : ""}
                </span>{" "}
                {a.summary}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
