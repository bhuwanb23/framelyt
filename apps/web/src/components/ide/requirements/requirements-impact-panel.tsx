"use client";

import { useState } from "react";
import type { ImpactAnalysis, RequirementDto, RequirementScope } from "@onesource/shared";
import { previewImpact } from "@/lib/api/requirements";

const inputCls = "rounded border px-2 py-1 text-sm";
const labelCls = "text-xs text-on-surface-variant";
const SCOPES = ["", "IN_SCOPE", "OUT_OF_SCOPE", "CANDIDATE", "DEFERRED", "UNDER_REVIEW"] as const;

interface Props {
  requirement: RequirementDto | null;
}

/**
 * Stage 3.8.17 Living Requirements: preview the downstream impact of a
 * proposed change (field diff + linked artifacts classified by category).
 * Preview-only — applying reviewed updates is an explicit, separate act;
 * nothing here rewrites documents, diagrams, or tasks.
 */
export function RequirementsImpactPanel({ requirement }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState("");
  const [result, setResult] = useState<ImpactAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!requirement) {
    return (
      <p className="text-sm text-on-surface-variant">Select a requirement to preview impact.</p>
    );
  }
  const req = requirement;

  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(
        await previewImpact(req.id, {
          patch: {
            ...(title.trim() ? { title: title.trim() } : {}),
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(scope ? { scope: scope as RequirementScope } : {}),
          },
        }),
      );
    } catch {
      setError("Could not preview impact. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div aria-label="Impact analysis" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Impact analysis</h3>
      <p className="text-xs text-on-surface-variant">
        Describe a proposed change to {req.key} to see what it touches. Preview only — nothing is
        written.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <label className={labelCls} htmlFor="req-impact-title">
        Proposed title
      </label>
      <input
        id="req-impact-title"
        className={inputCls}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-impact-desc">
        Proposed description
      </label>
      <textarea
        id="req-impact-desc"
        className={inputCls}
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <label className={labelCls} htmlFor="req-impact-scope">
        Proposed scope
      </label>
      <select
        id="req-impact-scope"
        className={inputCls}
        value={scope}
        onChange={(e) => setScope(e.target.value)}
      >
        {SCOPES.map((s) => (
          <option key={s || "keep"} value={s}>
            {s || "(keep current)"}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="self-start rounded bg-primary px-3 py-1.5 text-sm font-medium text-on-primary"
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? "Analyzing…" : "Preview impact"}
      </button>
      {result ? (
        <div aria-label="Impact preview result" className="flex flex-col gap-2">
          <p className="text-sm">{result.summary}</p>
          {result.changes.length > 0 ? (
            <ul className="flex flex-col gap-0.5">
              {result.changes.map((c) => (
                <li key={c.field} className="text-xs">
                  <span className="font-medium">{c.field}:</span>{" "}
                  {typeof c.before === "string" ? c.before : JSON.stringify(c.before)} →{" "}
                  {typeof c.after === "string" ? c.after : JSON.stringify(c.after)}
                </li>
              ))}
            </ul>
          ) : null}
          {result.affected.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {result.affected.map((a, i) => (
                <li key={`${a.entityId ?? a.title}-${i}`} className="text-sm">
                  <span className="mr-1 rounded-lg bg-secondary-container px-1.5 py-0.5 text-xs font-medium text-on-secondary-container text-accent-foreground">
                    {a.category}
                  </span>
                  <span className="font-medium">{a.key ?? a.entityType}</span> {a.title}{" "}
                  <span className="text-xs text-on-surface-variant">({a.relation})</span>
                  <span className="block text-xs">{a.suggestion}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-on-surface-variant">No linked artifacts found.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
