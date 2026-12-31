"use client";

import { useEffect, useState, type JSX } from "react";
import type { MetricDto, SegmentComparisonResult, SegmentDto } from "@onesource/shared";
import { compareSegments, createSegment, listSegments } from "@/lib/api/analytics";

/**
 * Stage 3.14.14: segmentation panel — grouped comparison over
 * the selected metric with a server-enforced minimum group
 * size (suppressed groups show no value), saved segment
 * definitions, optional previous-period delta, and warnings
 * (suppression, subject overlap) surfaced verbatim.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
}

export function SegmentationPanel({ projectId, metric }: Props): JSX.Element {
  const [segmentBy, setSegmentBy] = useState("plan");
  const [population, setPopulation] = useState<string>("DIMENSION");
  const [minGroupSize, setMinGroupSize] = useState("2");
  const [comparePrevious, setComparePrevious] = useState(false);
  const [segKey, setSegKey] = useState("");
  const [segName, setSegName] = useState("");
  const [segFiltersText, setSegFiltersText] = useState("plan=free");
  const [savedSegments, setSavedSegments] = useState<SegmentDto[]>([]);
  const [result, setResult] = useState<SegmentComparisonResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refreshSegments(): Promise<void> {
    try {
      setSavedSegments(await listSegments(projectId));
    } catch {
      // Panel remains usable without the saved list.
    }
  }

  useEffect(() => {
    void refreshSegments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  async function handleSaveSegment(): Promise<void> {
    setBusy(true);
    setError("");
    try {
      const filters = segFiltersText
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const [dimension, values] = part.split("=");
          return {
            dimension: (dimension ?? "").trim(),
            values: (values ?? "")
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean),
          };
        })
        .filter((f) => f.dimension && f.values.length > 0);
      await createSegment(projectId, {
        key: segKey.trim(),
        name: segName.trim(),
        definition: { filters },
      });
      await refreshSegments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save segment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRun(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await compareSegments(projectId, metric.id, {
        segmentBy: segmentBy.trim() || undefined,
        population: population as "DIMENSION" | "NEW_VS_RETURNING",
        subjectDimension: "subject",
        minGroupSize: Number(minGroupSize) || 10,
        compareWithPreviousPeriod: comparePrevious,
      });
      setResult(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Segment comparison failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Segmentation" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Segmentation &amp; comparison</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Groups below the minimum subject threshold are suppressed server-side (value withheld).
        Overlap and suppression warnings are listed under the result.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-4">
        <label className={labelClass}>
          Segment by dimension
          <input
            aria-label="Segment by dimension"
            className={inputClass}
            value={segmentBy}
            onChange={(e) => setSegmentBy(e.target.value)}
            placeholder="plan"
          />
        </label>
        <label className={labelClass}>
          Population
          <select
            aria-label="Segment population"
            className={inputClass}
            value={population}
            onChange={(e) => setPopulation(e.target.value)}
          >
            <option value="DIMENSION">By dimension</option>
            <option value="NEW_VS_RETURNING">New vs returning</option>
          </select>
        </label>
        <label className={labelClass}>
          Minimum group size
          <input
            aria-label="Minimum group size"
            type="number"
            min={1}
            className={inputClass}
            value={minGroupSize}
            onChange={(e) => setMinGroupSize(e.target.value)}
          />
        </label>
        <label className={`${labelClass} flex items-center gap-2 pt-4`}>
          <input
            aria-label="Compare with previous period"
            type="checkbox"
            checked={comparePrevious}
            onChange={(e) => setComparePrevious(e.target.checked)}
          />
          Compare with previous period
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className={labelClass}>
          Segment key
          <input
            aria-label="Saved segment key"
            className={inputClass}
            value={segKey}
            onChange={(e) => setSegKey(e.target.value)}
            placeholder="free_plan"
          />
        </label>
        <label className={labelClass}>
          Segment name
          <input
            aria-label="Saved segment name"
            className={inputClass}
            value={segName}
            onChange={(e) => setSegName(e.target.value)}
            placeholder="Free plan"
          />
        </label>
        <label className={labelClass}>
          Filters (dimension=values;…)
          <input
            aria-label="Saved segment filters"
            className={inputClass}
            value={segFiltersText}
            onChange={(e) => setSegFiltersText(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={busy || !segKey.trim() || !segName.trim()}
          onClick={() => void handleSaveSegment()}
          className="self-end rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
        >
          Save segment
        </button>
      </div>
      {savedSegments.length ? (
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Saved segments: {savedSegments.map((s) => s.name).join(", ")}
        </p>
      ) : null}
      <button
        type="button"
        disabled={!metric || busy}
        onClick={() => void handleRun()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Run comparison
      </button>

      {result ? (
        <div aria-label="Segmentation result" className="flex flex-col gap-2">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-2">Segment</th>
                <th className="py-1 pr-2">Subjects</th>
                <th className="py-1 pr-2">Value</th>
                <th className="py-1 pr-2">Previous</th>
                <th className="py-1">Delta %</th>
              </tr>
            </thead>
            <tbody>
              {result.groups.map((g) => (
                <tr key={g.segment}>
                  <td className="py-1 pr-2">{g.segment}</td>
                  <td className="py-1 pr-2">{g.subjectCount}</td>
                  <td className="py-1 pr-2">{g.suppressed ? "suppressed" : g.value}</td>
                  <td className="py-1 pr-2">{g.previousValue ?? "—"}</td>
                  <td className="py-1">{g.deltaPct ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.warnings.map((w) => (
            <p key={w} className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
              {w}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
