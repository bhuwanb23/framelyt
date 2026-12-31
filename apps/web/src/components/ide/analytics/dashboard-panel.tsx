"use client";

import { useCallback, useEffect, useState, type JSX } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  DASHBOARD_TEMPLATES,
  instantiateDashboardTemplate,
  type DashboardDto,
  type DashboardWidget,
  type DashboardWidgetKind,
  type MetricDto,
  type MetricQueryResult,
} from "@onesource/shared";
import {
  createDashboard,
  listDashboards,
  listMetrics,
  queryMetric,
  updateDashboard,
} from "@/lib/api/analytics";

/**
 * Stage 3.14.10: dashboards — saved widget collections rendered
 * from typed query results (Recharts line/bar charts, KPI cards,
 * tables). Widgets communicate their data period and metric
 * definition so numbers are never shown context-free. The
 * builder adds widgets and saves (create or version-checked
 * update); templates instantiate by metric key.
 */

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";
const SERIES_COLORS = ["#2563eb", "#16a34a", "#ea580c", "#9333ea", "#0891b2", "#db2777"];
const WIDGET_KINDS: DashboardWidgetKind[] = ["KPI_CARD", "LINE_CHART", "BAR_CHART", "TABLE"];

interface Props {
  projectId: string;
}

function chartRows(result: MetricQueryResult): Array<Record<string, string | number | null>> {
  const periods = [
    ...new Set(result.segments.flatMap((s) => s.points.map((p) => p.periodStart.slice(0, 10)))),
  ].sort();
  return periods.map((period) => {
    const row: Record<string, string | number | null> = { period };
    for (const seg of result.segments) {
      const label = seg.segment ?? "Total";
      const point = seg.points.find((p) => p.periodStart.slice(0, 10) === period);
      row[label] = point?.value ?? null;
    }
    return row;
  });
}

function latestValue(result: MetricQueryResult): { value: number | null; period: string | null } {
  const first = result.segments[0];
  if (!first) return { value: null, period: null };
  const point = [...first.points].reverse().find((p) => p.value !== null);
  return { value: point?.value ?? null, period: point?.periodStart.slice(0, 10) ?? null };
}

export function DashboardPanel({ projectId }: Props): JSX.Element {
  const [dashboards, setDashboards] = useState<DashboardDto[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [metrics, setMetrics] = useState<MetricDto[]>([]);
  const [results, setResults] = useState<Record<string, MetricQueryResult>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [widgetMetricId, setWidgetMetricId] = useState("");
  const [widgetKind, setWidgetKind] = useState<string>("KPI_CARD");
  const [widgetTitle, setWidgetTitle] = useState("");
  const [widgetSegmentBy, setWidgetSegmentBy] = useState("");
  const [pendingWidgets, setPendingWidgets] = useState<DashboardWidget[]>([]);

  const selected = dashboards.find((d) => d.id === selectedId) ?? null;
  const metricById = new Map(metrics.map((m) => [m.id, m]));

  const refreshDashboards = useCallback(async () => {
    const rows = await listDashboards(projectId);
    setDashboards(rows);
    setSelectedId((current) =>
      current && rows.some((r) => r.id === current) ? current : (rows[0]?.id ?? ""),
    );
    return rows;
  }, [projectId]);

  useEffect(() => {
    void (async () => {
      try {
        await refreshDashboards();
        const rows = await listMetrics(projectId);
        setMetrics(rows);
        setWidgetMetricId((current) => current || (rows[0]?.id ?? ""));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load dashboards.");
      }
    })();
  }, [projectId, refreshDashboards]);

  useEffect(() => {
    setTitle(selected?.title ?? "");
    setPendingWidgets([]);
  }, [selected]);

  useEffect(() => {
    if (!selected) {
      setResults({});
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const entries = await Promise.all(
          selected.widgets.map(async (widget) => {
            const result = await queryMetric(projectId, {
              metricId: widget.metricId,
              ...(widget.segmentBy ? { segmentBy: widget.segmentBy } : {}),
            });
            return [widget.id, result] as const;
          }),
        );
        if (!cancelled) setResults(Object.fromEntries(entries));
      } catch {
        if (!cancelled) setResults({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, selected]);

  function handleAddWidget(): void {
    if (!widgetMetricId) return;
    setPendingWidgets((current) => [
      ...current,
      {
        id: `w${current.length + 1}-${Date.now().toString(36)}`,
        kind: widgetKind as DashboardWidgetKind,
        metricId: widgetMetricId,
        ...(widgetTitle.trim() ? { title: widgetTitle.trim() } : {}),
        ...(widgetSegmentBy.trim() ? { segmentBy: widgetSegmentBy.trim() } : {}),
      },
    ]);
    setWidgetTitle("");
  }

  async function handleSave(): Promise<void> {
    setBusy(true);
    setError("");
    try {
      let saved: DashboardDto;
      if (selected) {
        saved = await updateDashboard(projectId, selected.id, {
          expectedVersion: selected.version,
          title: title.trim() || selected.title,
          widgets: [...selected.widgets, ...pendingWidgets],
        });
      } else {
        saved = await createDashboard(projectId, {
          title: title.trim(),
          widgets: pendingWidgets,
        });
      }
      setPendingWidgets([]);
      await refreshDashboards();
      setSelectedId(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save dashboard.");
    } finally {
      setBusy(false);
    }
  }

  function handleTemplate(templateId: string): void {
    const byKey: Record<string, string> = {};
    for (const metric of metrics) {
      if (metric.key) byKey[metric.key] = metric.id;
    }
    const instantiated = instantiateDashboardTemplate(templateId, byKey);
    if (!instantiated) {
      setError("Template needs metrics that do not exist yet (match by metric key).");
      return;
    }
    setError("");
    setTitle(instantiated.title);
    setPendingWidgets(instantiated.widgets);
  }

  return (
    <section aria-label="Dashboards" className="flex flex-col gap-3 border-t pt-3">
      <h3 className="text-sm font-semibold">Dashboards</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-end gap-2">
        <label className={labelClass}>
          Dashboard
          <select
            aria-label="Dashboard"
            className={inputClass}
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
          >
            {dashboards.length === 0 ? <option value="">No dashboards yet</option> : null}
            {dashboards.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs font-medium">Templates:</span>
          {DASHBOARD_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => handleTemplate(template.id)}
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
            >
              {template.name}
            </button>
          ))}
        </div>
      </div>

      {selected ? (
        <div className="grid gap-3 md:grid-cols-2">
          {selected.widgets.map((widget) => {
            const metric = metricById.get(widget.metricId);
            const result = results[widget.id];
            const widgetLabel = widget.title ?? metric?.name ?? "Widget";
            const latest = result ? latestValue(result) : null;
            return (
              <article
                key={widget.id}
                aria-label={`Widget ${widgetLabel}`}
                className="flex min-w-0 flex-col gap-2 rounded-lg border border-outline-variant p-3"
              >
                <h4 className="text-sm font-semibold">{widgetLabel}</h4>
                {widget.kind === "KPI_CARD" ? (
                  <div>
                    <p className="text-2xl font-semibold">
                      {latest && latest.value !== null ? latest.value : "—"}
                      {metric?.unit ? <span className="text-sm"> {metric.unit}</span> : null}
                    </p>
                    <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                      {latest?.period ? `Latest period ${latest.period}` : "No data yet"}
                    </p>
                  </div>
                ) : widget.kind === "TABLE" ? (
                  result ? (
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr>
                          <th className="py-1 pr-2">Period</th>
                          <th className="py-1 pr-2">Segment</th>
                          <th className="py-1">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.segments.flatMap((seg) =>
                          seg.points.slice(-10).map((point) => (
                            <tr key={`${seg.segment ?? "total"}-${point.periodStart}`}>
                              <td className="py-1 pr-2">{point.periodStart.slice(0, 10)}</td>
                              <td className="py-1 pr-2">{seg.segment ?? "Total"}</td>
                              <td className="py-1">{point.value === null ? "—" : point.value}</td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                      Loading…
                    </p>
                  )
                ) : result ? (
                  <div style={{ width: "100%", height: 240 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      {widget.kind === "LINE_CHART" ? (
                        <LineChart data={chartRows(result)}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="period" />
                          <YAxis width="auto" />
                          <Tooltip />
                          <Legend />
                          {result.segments.map((seg, i) => (
                            <Line
                              key={seg.segment ?? "Total"}
                              type="monotone"
                              dataKey={seg.segment ?? "Total"}
                              stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                              connectNulls
                            />
                          ))}
                        </LineChart>
                      ) : (
                        <BarChart data={chartRows(result)}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="period" />
                          <YAxis width="auto" />
                          <Tooltip />
                          <Legend />
                          {result.segments.map((seg, i) => (
                            <Bar
                              key={seg.segment ?? "Total"}
                              dataKey={seg.segment ?? "Total"}
                              fill={SERIES_COLORS[i % SERIES_COLORS.length]}
                            />
                          ))}
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                    Loading…
                  </p>
                )}
                {metric ? (
                  <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
                    {metric.definition}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
          No dashboard selected. Build one below.
        </p>
      )}

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Dashboard builder</h4>
        <div className="grid gap-2 sm:grid-cols-4">
          <label className={labelClass}>
            Dashboard title
            <input
              aria-label="Dashboard title"
              className={inputClass}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className={labelClass}>
            Widget metric
            <select
              aria-label="Widget metric"
              className={inputClass}
              value={widgetMetricId}
              onChange={(e) => setWidgetMetricId(e.target.value)}
            >
              {metrics.length === 0 ? <option value="">No metrics</option> : null}
              {metrics.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Widget kind
            <select
              aria-label="Widget kind"
              className={inputClass}
              value={widgetKind}
              onChange={(e) => setWidgetKind(e.target.value)}
            >
              {WIDGET_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Widget title
            <input
              aria-label="Widget title"
              className={inputClass}
              value={widgetTitle}
              onChange={(e) => setWidgetTitle(e.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className={labelClass}>
            Widget segment by
            <input
              aria-label="Widget segment by"
              className={inputClass}
              value={widgetSegmentBy}
              onChange={(e) => setWidgetSegmentBy(e.target.value)}
              placeholder="plan (optional)"
            />
          </label>
          <button
            type="button"
            disabled={!widgetMetricId}
            onClick={handleAddWidget}
            className="rounded-lg border border-outline-variant px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Add widget
          </button>
          <button
            type="button"
            disabled={busy || !title.trim() || pendingWidgets.length === 0}
            onClick={() => void handleSave()}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
          >
            Save dashboard
          </button>
        </div>
        {pendingWidgets.length > 0 ? (
          <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            Pending widgets:{" "}
            {pendingWidgets
              .map((w) => `${w.kind} (${metricById.get(w.metricId)?.name ?? "?"})`)
              .join(", ")}
          </p>
        ) : null}
      </div>
    </section>
  );
}
