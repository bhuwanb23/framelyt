"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { AnalysisDto, MetricDto, MetricQueryResult, MetricQuerySpec } from "@onesource/shared";
import { createAnalysis, listAnalyses, queryMetric, runAnalysis } from "@/lib/api/analytics";

/**
 * Stage 3.14.9: query panel — ad-hoc typed metric queries
 * (window, segmentation, dimension filters via segment picker,
 * previous-period comparison) and saved QUERY analyses that can
 * be re-run. Execution is server-side over the typed allowlist;
 * there is no free-form SQL surface.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function QueryPanel({ projectId, metric }: Props): JSX.Element {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [segmentBy, setSegmentBy] = useState("");
  const [compare, setCompare] = useState(false);
  const [title, setTitle] = useState("");
  const [result, setResult] = useState<MetricQueryResult | null>(null);
  const [analyses, setAnalyses] = useState<AnalysisDto[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refreshAnalyses = useCallback(async () => {
    try {
      setAnalyses(await listAnalyses(projectId));
    } catch {
      setAnalyses([]);
    }
  }, [projectId]);

  useEffect(() => {
    void refreshAnalyses();
  }, [refreshAnalyses]);

  function buildSpec(): MetricQuerySpec | null {
    if (!metric) return null;
    return {
      metricId: metric.id,
      ...(from ? { from: new Date(from).toISOString() } : {}),
      ...(to ? { to: new Date(to).toISOString() } : {}),
      ...(segmentBy.trim() ? { segmentBy: segmentBy.trim() } : {}),
      ...(compare ? { compareWithPreviousPeriod: true } : {}),
    };
  }

  async function handleRunQuery(): Promise<void> {
    const spec = buildSpec();
    if (!spec) return;
    setBusy(true);
    setError("");
    try {
      setResult(await queryMetric(projectId, spec));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAnalysis(): Promise<void> {
    const spec = buildSpec();
    if (!spec || !title.trim()) return;
    setBusy(true);
    setError("");
    try {
      await createAnalysis(projectId, { title: title.trim(), kind: "QUERY", spec });
      setTitle("");
      await refreshAnalyses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save analysis.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRunSaved(analysisId: string): Promise<void> {
    setBusy(true);
    setError("");
    try {
      const outcome = await runAnalysis(projectId, analysisId);
      if ("segments" in outcome) {
        setResult(outcome);
      } else {
        setError("Saved funnel/retention results render in their dedicated panels below.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Run failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Query engine" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Query</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={labelClass}>
          Query from
          <input
            aria-label="Query from"
            type="datetime-local"
            className={inputClass}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Query to
          <input
            aria-label="Query to"
            type="datetime-local"
            className={inputClass}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Segment by
          <input
            aria-label="Segment by"
            className={inputClass}
            value={segmentBy}
            onChange={(e) => setSegmentBy(e.target.value)}
            placeholder="plan"
          />
        </label>
      </div>
      <label className="flex items-center gap-1 text-sm">
        <input
          aria-label="Compare with previous period"
          type="checkbox"
          checked={compare}
          onChange={(e) => setCompare(e.target.checked)}
        />
        Compare with previous period
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="button"
          disabled={!metric || busy}
          onClick={() => void handleRunQuery()}
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
        >
          Run query
        </button>
        <label className={labelClass}>
          Analysis title
          <input
            aria-label="Analysis title"
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!metric || busy || !title.trim()}
          onClick={() => void handleSaveAnalysis()}
          className="rounded-lg border border-outline-variant px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Save analysis
        </button>
      </div>

      {result ? (
        <div aria-label="Query result" className="flex flex-col gap-1 text-sm">
          <p>Segments: {result.segments.map((s) => s.segment ?? "(total)").join(", ") || "none"}</p>
          {result.segments.map((segment) => {
            const latest =
              [...segment.points].reverse().find((p) => p.value !== null)?.value ?? null;
            return (
              <p key={segment.segment ?? "(total)"}>
                {segment.segment ?? "Total"}: {latest === null ? "—" : latest}
              </p>
            );
          })}
        </div>
      ) : null}

      <h4 className="text-sm font-semibold">Saved analyses</h4>
      {analyses.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No saved analyses yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {analyses.map((analysis) => (
            <li key={analysis.id} className="flex items-center gap-2">
              <span>
                {analysis.title} ({analysis.kind})
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunSaved(analysis.id)}
                className="rounded-lg border border-outline-variant px-2 py-0.5 text-xs disabled:opacity-50"
              >
                Run: {analysis.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
