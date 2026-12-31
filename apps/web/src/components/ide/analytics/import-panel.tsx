"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { DataImportDto, MeasurementImportResult, MetricDto } from "@onesource/shared";
import { importMeasurements, listImports } from "@/lib/api/analytics";

/**
 * Stage 3.14.5: data import panel — paste CSV (period_start,
 * value, optional period_end/numerator/denominator/dim_* columns)
 * or JSON rows, validate with an optional dry run, and see the
 * per-row rejection report plus recent import provenance.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
  onImported: () => void;
}

export function ImportPanel({ projectId, metric, onImported }: Props): JSX.Element {
  const [format, setFormat] = useState<string>("CSV");
  const [content, setContent] = useState("");
  const [dryRun, setDryRun] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<MeasurementImportResult | null>(null);
  const [imports, setImports] = useState<DataImportDto[]>([]);

  const refreshImports = useCallback(async () => {
    if (!metric) {
      setImports([]);
      return;
    }
    try {
      setImports(await listImports(projectId, metric.id));
    } catch {
      setImports([]);
    }
  }, [projectId, metric]);

  useEffect(() => {
    void refreshImports();
  }, [refreshImports]);

  async function handleImport(): Promise<void> {
    if (!metric) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await importMeasurements(projectId, metric.id, {
        format: format as "CSV" | "JSON",
        content,
        dryRun,
      });
      setResult(outcome);
      await refreshImports();
      if (!outcome.dryRun) onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Data import" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Import measurements</h3>
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        CSV columns: period_start, value, optional period_end, numerator, denominator,
        dim_&lt;name&gt;. JSON: an array of row objects with the same fields.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className={labelClass}>
          Import format
          <select
            aria-label="Import format"
            className={inputClass}
            value={format}
            onChange={(e) => setFormat(e.target.value)}
          >
            <option value="CSV">CSV</option>
            <option value="JSON">JSON</option>
          </select>
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input
            aria-label="Dry run import"
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
          />
          Dry run
        </label>
      </div>
      <label className={labelClass}>
        Import content
        <textarea
          aria-label="Import content"
          className={inputClass}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={4}
          placeholder={"period_start,value,dim_plan\n2026-01-01T00:00:00.000Z,42,pro"}
        />
      </label>
      <button
        type="button"
        disabled={!metric || busy || !content.trim()}
        onClick={() => void handleImport()}
        className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
      >
        Import measurements
      </button>

      {result ? (
        <div aria-label="Import result" className="flex flex-col gap-1 text-sm">
          <p>
            Accepted: {result.acceptedCount} · Rejected: {result.rejectedCount}
            {result.dryRun ? " (dry run — nothing stored)" : ""}
          </p>
          {result.rejections.map((rejection, i) => (
            <p key={`${rejection.row}-${i}`} style={{ color: "var(--on-surface-variant)" }}>
              Row {rejection.row}: {rejection.reason}
            </p>
          ))}
        </div>
      ) : null}

      <h4 className="text-sm font-semibold">Recent imports</h4>
      {imports.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No imports recorded for this metric yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {imports.map((record) => (
            <li key={record.id}>
              {record.format} · {record.acceptedCount} accepted · {record.rejectedCount} rejected ·{" "}
              {record.createdAt.slice(0, 10)}
              {record.contentHash ? ` · #${record.contentHash.slice(0, 8)}` : ""}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
