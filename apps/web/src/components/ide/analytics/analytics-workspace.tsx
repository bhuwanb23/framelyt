"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import type {
  CreateMetricInput,
  DataSourceDto,
  MeasurementDto,
  MetricAggregation,
  MetricCategory,
  MetricDto,
  MetricTimeGrain,
} from "@onesource/shared";
import { useIde } from "@/features/ide/state/ide-context";
import { DefinitionPanel } from "./definition-panel";
import { ImportPanel } from "./import-panel";
import { ConnectorPanel } from "./connector-panel";
import { QualityPanel } from "./quality-panel";
import { CalcPanel } from "./calc-panel";
import { QueryPanel } from "./query-panel";
import { DashboardPanel } from "./dashboard-panel";
import { FunnelPanel } from "./funnel-panel";
import { RetentionPanel } from "./retention-panel";
import { AdoptionPanel } from "./adoption-panel";
import { SegmentationPanel } from "./segmentation-panel";
import { ExperimentsPanel } from "./experiments-panel";
import { AgentPanel } from "./agent-panel";
import { OutcomesPanel } from "./outcomes-panel";
import { LearningsPanel } from "./learnings-panel";
import { AlertsPanel } from "./alerts-panel";
import { ReportsPanel } from "./reports-panel";
import { CollabPanel } from "./collab-panel";
import { InspectorPanel } from "./inspector-panel";
import { TimelinePanel } from "./timeline-panel";
import {
  createDataSource,
  createMetric,
  listDataSources,
  listMeasurements,
  listMetrics,
  recordMeasurement,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.3: Analytics Studio shell (blueprint §7 layout).
 * Left explorer (Dashboards/Metrics/Funnels/Cohorts/Experiments/
 * Outcome reviews/Saved analyses/Data connections), center
 * workbench (metric definitions + measurements), right AI
 * assistant region (agent lands in 3.14.17), bottom data
 * activity (data sources). Metric explorer + manual
 * measurement entry are live this wave; other regions fill in
 * Waves 3.14.4–3.14.12.
 */

const EXPLORER_SECTIONS = [
  "Dashboards",
  "Metrics",
  "Funnels",
  "Cohorts",
  "Experiments",
  "Outcome reviews",
  "Saved analyses",
  "Data connections",
] as const;

const CATEGORIES = [
  "",
  "ACQUISITION",
  "ACTIVATION",
  "ENGAGEMENT",
  "RETENTION",
  "CONVERSION",
  "REVENUE",
  "CHURN",
  "FEATURE_ADOPTION",
  "SATISFACTION",
  "OPERATIONAL",
] as const;

const AGGREGATIONS = [
  "",
  "SUM",
  "AVERAGE",
  "MIN",
  "MAX",
  "COUNT",
  "RATIO",
  "LAST",
  "PCT_CHANGE",
] as const;
const DATA_SOURCE_KINDS = [
  "MANUAL",
  "CSV_IMPORT",
  "POSTHOG",
  "MIXPANEL",
  "AMPLITUDE",
  "GA4",
  "CLARITY",
] as const;
const TIME_GRAINS = ["HOUR", "DAY", "WEEK", "MONTH", "QUARTER"] as const;

const inputClass =
  "w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/40";
const labelClass = "block text-xs font-medium text-on-surface-variant";

export function AnalyticsWorkspace(): JSX.Element {
  const ide = useIde();
  const projectId = ide.projectId;

  const [metrics, setMetrics] = useState<MetricDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [measurements, setMeasurements] = useState<MeasurementDto[]>([]);
  const [dataSources, setDataSources] = useState<DataSourceDto[]>([]);
  const [error, setError] = useState<string>("");

  // Create-metric form
  const [mKey, setMKey] = useState("");
  const [mName, setMName] = useState("");
  const [mDefinition, setMDefinition] = useState("");
  const [mCategory, setMCategory] = useState<string>("");
  const [mAggregation, setMAggregation] = useState<string>("");
  const [mGrain, setMGrain] = useState<string>("DAY");
  const [mUnit, setMUnit] = useState("");
  const [creating, setCreating] = useState(false);

  // Record-measurement form
  const [periodStart, setPeriodStart] = useState("");
  const [value, setValue] = useState("");
  const [dimensionsText, setDimensionsText] = useState("");
  const [recording, setRecording] = useState(false);

  // Data-source form
  const [dsKind, setDsKind] = useState<string>("MANUAL");
  const [dsName, setDsName] = useState("");

  const selected = metrics.find((m) => m.id === selectedId) ?? null;

  const refreshMetrics = useCallback(async () => {
    const rows = await listMetrics(projectId);
    setMetrics(rows);
    setSelectedId((current) =>
      current && rows.some((r) => r.id === current) ? current : (rows[0]?.id ?? ""),
    );
    return rows;
  }, [projectId]);

  const refreshMeasurements = useCallback(
    async (metricId: string) => {
      if (!metricId) {
        setMeasurements([]);
        return;
      }
      setMeasurements(await listMeasurements(projectId, metricId));
    },
    [projectId],
  );

  const refreshSources = useCallback(async () => {
    setDataSources(await listDataSources(projectId));
  }, [projectId]);

  useEffect(() => {
    void (async () => {
      try {
        await refreshMetrics();
        await refreshSources();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load analytics data.");
      }
    })();
  }, [refreshMetrics, refreshSources]);

  useEffect(() => {
    void refreshMeasurements(selectedId).catch(() => undefined);
  }, [selectedId, refreshMeasurements]);

  async function handleCreateMetric(): Promise<void> {
    setCreating(true);
    setError("");
    try {
      const created = await createMetric(projectId, {
        key: mKey.trim(),
        name: mName.trim(),
        definition: mDefinition.trim(),
        ...(mCategory ? { category: mCategory as MetricCategory } : {}),
        ...(mAggregation ? { aggregation: mAggregation as MetricAggregation } : {}),
        timeGrain: mGrain as MetricTimeGrain,
        missingDataBehavior: "EXCLUDE",
        sourceKind: "MANUAL",
        ...(mUnit.trim() ? { unit: mUnit.trim() } : {}),
      });
      setMKey("");
      setMName("");
      setMDefinition("");
      setMUnit("");
      await refreshMetrics();
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create metric.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRecordMeasurement(): Promise<void> {
    if (!selected) return;
    setRecording(true);
    setError("");
    try {
      const dimensions: Record<string, string> = {};
      for (const part of dimensionsText
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)) {
        const eq = part.indexOf("=");
        if (eq > 0) dimensions[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
      }
      await recordMeasurement(projectId, selected.id, {
        periodStart: new Date(periodStart).toISOString(),
        value: Number(value),
        dimensions,
      });
      setValue("");
      await refreshMeasurements(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record measurement.");
    } finally {
      setRecording(false);
    }
  }

  async function handleCreateDataSource(): Promise<void> {
    setError("");
    try {
      await createDataSource(projectId, {
        kind: dsKind as never,
        name: dsName.trim(),
      });
      setDsName("");
      await refreshSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create data source.");
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto p-4">
      <div>
        <h2 className="text-xl font-semibold">Product Analytics</h2>
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          Metrics, measurements, and data connections for this project.
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}

      <div className="grid min-w-0 gap-3 lg:grid-cols-[220px_minmax(0,1fr)_260px]">
        <aside
          aria-label="Analytics explorer"
          className="flex min-w-0 flex-col gap-3 self-start rounded-xl border border-outline-variant bg-surface-container-lowest p-3 shadow-sm"
        >
          <nav aria-label="Analytics sections" className="flex flex-col gap-1">
            {EXPLORER_SECTIONS.map((section) => (
              <span
                key={section}
                className={
                  section === "Metrics"
                    ? "rounded-lg bg-secondary-container px-2 py-1 text-sm font-medium text-on-secondary-container"
                    : "rounded-lg px-2 py-1 text-sm"
                }
                style={section === "Metrics" ? undefined : { color: "var(--on-surface-variant)" }}
              >
                {section}
              </span>
            ))}
          </nav>
          <div>
            <h3 className="text-sm font-semibold">Metrics</h3>
            {metrics.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                No metrics yet. Create the first one in the workbench.
              </p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {metrics.map((metric) => (
                  <li key={metric.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(metric.id)}
                      aria-current={metric.id === selectedId ? "true" : undefined}
                      className={
                        metric.id === selectedId
                          ? "w-full rounded-lg bg-secondary-container px-2 py-1 text-left text-sm font-medium text-on-secondary-container"
                          : "w-full rounded-lg px-2 py-1 text-left text-sm text-on-surface hover:bg-surface-container"
                      }
                    >
                      {metric.name}
                      {metric.key ? (
                        <span style={{ color: "var(--on-surface-variant)" }}> ({metric.key})</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <main aria-label="Analytics workbench" className="flex min-w-0 flex-col gap-4">
          {selected ? (
            <section
              aria-label="Selected metric"
              className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm"
            >
              <h3 className="font-semibold">{selected.name}</h3>
              <p className="text-sm">{selected.definition}</p>
              <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                {[
                  selected.key,
                  selected.category,
                  selected.aggregation,
                  selected.timeGrain,
                  selected.unit,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {` · definition v${selected.definitionVersion}`}
              </p>
            </section>
          ) : null}

          <section aria-label="Create metric" className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Create metric</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={labelClass}>
                Metric key
                <input
                  aria-label="Metric key"
                  className={inputClass}
                  value={mKey}
                  onChange={(e) => setMKey(e.target.value)}
                  placeholder="activation_rate"
                />
              </label>
              <label className={labelClass}>
                Metric name
                <input
                  aria-label="Metric name"
                  className={inputClass}
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  placeholder="Activation rate"
                />
              </label>
            </div>
            <label className={labelClass}>
              Metric definition
              <textarea
                aria-label="Metric definition"
                className={inputClass}
                value={mDefinition}
                onChange={(e) => setMDefinition(e.target.value)}
                rows={2}
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-4">
              <label className={labelClass}>
                Category
                <select
                  aria-label="Metric category"
                  className={inputClass}
                  value={mCategory}
                  onChange={(e) => setMCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c || "none"} value={c}>
                      {c || "None"}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Aggregation
                <select
                  aria-label="Metric aggregation"
                  className={inputClass}
                  value={mAggregation}
                  onChange={(e) => setMAggregation(e.target.value)}
                >
                  {AGGREGATIONS.map((a) => (
                    <option key={a || "none"} value={a}>
                      {a || "None"}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Time grain
                <select
                  aria-label="Metric time grain"
                  className={inputClass}
                  value={mGrain}
                  onChange={(e) => setMGrain(e.target.value)}
                >
                  {TIME_GRAINS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Unit
                <input
                  aria-label="Metric unit"
                  className={inputClass}
                  value={mUnit}
                  onChange={(e) => setMUnit(e.target.value)}
                />
              </label>
            </div>
            <button
              type="button"
              disabled={creating || !mKey.trim() || !mName.trim() || !mDefinition.trim()}
              onClick={() => void handleCreateMetric()}
              className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
            >
              Create metric
            </button>
          </section>

          <DefinitionPanel
            projectId={projectId}
            metric={selected}
            onSaved={() => void refreshMetrics()}
            onApplyTemplate={(input: CreateMetricInput) => {
              setMKey(input.key);
              setMName(input.name);
              setMDefinition(input.definition);
              setMCategory(input.category ?? "");
              setMAggregation(input.aggregation ?? "");
              setMGrain(input.timeGrain ?? "DAY");
              setMUnit(input.unit ?? "");
            }}
          />

          <section aria-label="Measurements" className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Measurements</h3>
            {selected ? (
              <>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className={labelClass}>
                    Period start
                    <input
                      aria-label="Period start"
                      type="datetime-local"
                      className={inputClass}
                      value={periodStart}
                      onChange={(e) => setPeriodStart(e.target.value)}
                    />
                  </label>
                  <label className={labelClass}>
                    Measurement value
                    <input
                      aria-label="Measurement value"
                      type="number"
                      step="any"
                      className={inputClass}
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    />
                  </label>
                  <label className={labelClass}>
                    Dimensions (k=v, k=v)
                    <input
                      aria-label="Measurement dimensions"
                      className={inputClass}
                      value={dimensionsText}
                      onChange={(e) => setDimensionsText(e.target.value)}
                      placeholder="plan=pro, region=eu"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={recording || !periodStart || value.trim() === ""}
                  onClick={() => void handleRecordMeasurement()}
                  className="self-start rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
                >
                  Record measurement
                </button>
                {measurements.length === 0 ? (
                  <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                    No measurements recorded yet for this metric.
                  </p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th className="py-1 pr-2">Period start</th>
                        <th className="py-1 pr-2">Value</th>
                        <th className="py-1 pr-2">Source</th>
                        <th className="py-1">Dimensions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {measurements.map((m) => (
                        <tr key={m.id}>
                          <td className="py-1 pr-2">{m.periodStart.slice(0, 10)}</td>
                          <td className="py-1 pr-2">{m.value}</td>
                          <td className="py-1 pr-2">{m.source}</td>
                          <td className="py-1">
                            {Object.entries(m.dimensions)
                              .map(([k, v]) => `${k}=${v}`)
                              .join(", ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            ) : (
              <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                Select or create a metric to record measurements.
              </p>
            )}
          </section>

          <ImportPanel
            projectId={projectId}
            metric={selected}
            onImported={() => {
              if (selected) void refreshMeasurements(selected.id);
            }}
          />

          <QualityPanel projectId={projectId} metric={selected} />

          <CalcPanel projectId={projectId} metric={selected} />
        </main>

        <aside
          aria-label="AI analytics assistant"
          className="flex min-w-0 flex-col gap-2 self-start rounded-xl border border-outline-variant bg-surface-container-lowest p-3 shadow-sm"
        >
          <h3 className="text-sm font-semibold">AI analytics assistant</h3>
          <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Ask questions, explain metrics, and investigate anomalies here. The analytics agent
            arrives in subphase 3.14.17.
          </p>
        </aside>
      </div>

      <QueryPanel projectId={projectId} metric={selected} />

      <DashboardPanel projectId={projectId} />

      <FunnelPanel projectId={projectId} metric={selected} />

      <RetentionPanel projectId={projectId} metric={selected} />

      <AdoptionPanel projectId={projectId} metric={selected} />

      <SegmentationPanel projectId={projectId} metric={selected} />

      <ExperimentsPanel projectId={projectId} metric={selected} />

      <AgentPanel projectId={projectId} metric={selected} />

      <OutcomesPanel projectId={projectId} metric={selected} />

      <LearningsPanel projectId={projectId} metric={selected} />
      <AlertsPanel projectId={projectId} metric={selected} />
      <ReportsPanel projectId={projectId} metric={selected} />
      <CollabPanel projectId={projectId} metric={selected} />
      <InspectorPanel projectId={projectId} metric={selected} />
      <TimelinePanel projectId={projectId} />

      <section aria-label="Data activity" className="flex flex-col gap-2 border-t pt-3">
        <h3 className="text-sm font-semibold">Data connections</h3>
        {dataSources.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            No data sources yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {dataSources.map((ds) => (
              <li key={ds.id}>
                {ds.name} · {ds.kind} · {ds.status}
                {ds.lastSyncAt ? ` · last sync ${ds.lastSyncAt.slice(0, 10)}` : ""}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <label className={labelClass}>
            Data source kind
            <select
              aria-label="Data source kind"
              className={inputClass}
              value={dsKind}
              onChange={(e) => setDsKind(e.target.value)}
            >
              {DATA_SOURCE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Data source name
            <input
              aria-label="Data source name"
              className={inputClass}
              value={dsName}
              onChange={(e) => setDsName(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={!dsName.trim()}
            onClick={() => void handleCreateDataSource()}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
          >
            Add data source
          </button>
        </div>
        <ConnectorPanel
          projectId={projectId}
          metric={selected}
          onSynced={() => {
            if (selected) void refreshMeasurements(selected.id);
            void refreshSources();
          }}
        />
      </section>
    </div>
  );
}
