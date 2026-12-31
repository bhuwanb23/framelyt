"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type { DatasetDescriptor, MetricDto } from "@onesource/shared";
import {
  listDataSources,
  listDatasets,
  syncMeasurements,
  validateDataSource,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.6: connector panel — pick a data source, validate
 * its connection (credentials resolve from server env vars by
 * name only), discover datasets, and sync a time window into the
 * selected metric's measurements.
 */

const inputClass = "rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
  onSynced: () => void;
}

export function ConnectorPanel({ projectId, metric, onSynced }: Props): JSX.Element {
  const [sources, setSources] = useState<Array<{ id: string; name: string; kind: string }>>([]);
  const [sourceId, setSourceId] = useState("");
  const [statusText, setStatusText] = useState("");
  const [datasets, setDatasets] = useState<DatasetDescriptor[]>([]);
  const [syncFrom, setSyncFrom] = useState("");
  const [syncTo, setSyncTo] = useState("");
  const [resultText, setResultText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refreshSources = useCallback(async () => {
    try {
      const rows = await listDataSources(projectId);
      setSources(rows);
      setSourceId((current) =>
        current && rows.some((r) => r.id === current) ? current : (rows[0]?.id ?? ""),
      );
    } catch {
      setSources([]);
    }
  }, [projectId]);

  useEffect(() => {
    void refreshSources();
  }, [refreshSources]);

  async function handleValidate(): Promise<void> {
    if (!sourceId) return;
    setBusy(true);
    setError("");
    setResultText("");
    try {
      const validation = await validateDataSource(projectId, sourceId);
      setStatusText(
        validation.message ? `${validation.status} — ${validation.message}` : validation.status,
      );
      if (validation.status === "HEALTHY") {
        setDatasets(await listDatasets(projectId, sourceId));
      } else {
        setDatasets([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Validation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSync(): Promise<void> {
    if (!metric || !sourceId || !syncFrom || !syncTo) return;
    setBusy(true);
    setError("");
    try {
      const result = await syncMeasurements(projectId, metric.id, {
        dataSourceId: sourceId,
        datasetId: "events",
        from: new Date(syncFrom).toISOString(),
        to: new Date(syncTo).toISOString(),
      });
      setResultText(
        `Fetched: ${result.fetchedCount} · Inserted: ${result.insertedCount} · Skipped: ${result.skippedCount}`,
      );
      onSynced();
      await refreshSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div aria-label="Connectors" className="flex flex-col gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">Connectors</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className={labelClass}>
          Connector data source
          <select
            aria-label="Connector data source"
            className={inputClass}
            value={sourceId}
            onChange={(e) => {
              setSourceId(e.target.value);
              setStatusText("");
              setDatasets([]);
              setResultText("");
            }}
          >
            {sources.length === 0 ? <option value="">No data sources</option> : null}
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.kind})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!sourceId || busy}
          onClick={() => void handleValidate()}
          className="rounded-lg border border-outline-variant px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Validate connection
        </button>
      </div>
      {statusText ? <p className="text-sm">{statusText}</p> : null}
      {datasets.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm">
          {datasets.map((d) => (
            <li key={d.id}>
              Dataset: {d.name}
              {d.description ? ` — ${d.description}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className={labelClass}>
          Sync from
          <input
            aria-label="Sync from"
            type="datetime-local"
            className={inputClass}
            value={syncFrom}
            onChange={(e) => setSyncFrom(e.target.value)}
          />
        </label>
        <label className={labelClass}>
          Sync to
          <input
            aria-label="Sync to"
            type="datetime-local"
            className={inputClass}
            value={syncTo}
            onChange={(e) => setSyncTo(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!metric || !sourceId || !syncFrom || !syncTo || busy}
          onClick={() => void handleSync()}
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
        >
          Sync measurements
        </button>
      </div>
      {resultText ? <p className="text-sm">{resultText}</p> : null}
      <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
        Credentials are read from server environment variables named on the data source — secrets
        are never stored in OneSource.
      </p>
    </div>
  );
}
