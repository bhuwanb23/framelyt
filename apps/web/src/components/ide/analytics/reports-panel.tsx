"use client";

import { useState, type JSX } from "react";
import type { AnalyticsReportArtifactDto, MetricDto } from "@onesource/shared";
import { createAnalyticsReport } from "@/lib/api/analytics";

/**
 * Stage 3.14.21: cross-studio reports panel — draft a
 * connected artifact (document / presentation / task) from an
 * analytics source by explicit action. Drafts only: nothing
 * is approved, sent, or changed automatically.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const btnClass =
  "rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function ReportsPanel({ projectId, metric }: Props): JSX.Element {
  const [kind, setKind] = useState<string>("INVESTIGATION_TASK");
  const [sourceEntityId, setSourceEntityId] = useState("");
  const [title, setTitle] = useState("");
  const [result, setResult] = useState<AnalyticsReportArtifactDto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleDraft(): Promise<void> {
    if (!sourceEntityId.trim()) return;
    setBusy(true);
    setError("");
    try {
      const artifact = await createAnalyticsReport(projectId, {
        kind: kind as AnalyticsReportArtifactDto["kind"],
        sourceEntityId: sourceEntityId.trim(),
        ...(title.trim() ? { title: title.trim() } : {}),
      });
      setResult(artifact);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Draft report failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Cross-studio reports" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Cross-studio reports</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Draft a connected artifact from an analytics source. Drafts preserve lineage and are never
        auto-approved or sent.
        {metric ? ` Selected metric: ${metric.name}.` : ""}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={labelClass}>
          Report kind
          <select
            aria-label="Report kind"
            className={inputClass}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="OUTCOME_REVIEW">Outcome review (document)</option>
            <option value="EXPERIMENT_REVIEW">Experiment review (document)</option>
            <option value="EXECUTIVE_PRESENTATION">Executive presentation</option>
            <option value="INVESTIGATION_TASK">Investigation task</option>
            <option value="RESEARCH_DRAFT">Research investigation draft</option>
          </select>
        </label>
        <label className={labelClass}>
          Source entity ID
          <input
            aria-label="Report source entity ID"
            className={inputClass}
            value={sourceEntityId}
            onChange={(e) => setSourceEntityId(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Title (optional)
          <input
            aria-label="Report title"
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={!sourceEntityId.trim() || busy}
        onClick={() => void handleDraft()}
        className={`${btnClass} self-start`}
      >
        Draft report
      </button>
      {result ? (
        <p aria-label="Report artifact result" className="text-sm">
          Drafted {result.artifactType.toLowerCase()} “{result.title}” ({result.status}) from{" "}
          {result.sourceKind} {result.sourceEntityId}. Lineage: {result.lineage.join("; ")}.
        </p>
      ) : null}
    </section>
  );
}
