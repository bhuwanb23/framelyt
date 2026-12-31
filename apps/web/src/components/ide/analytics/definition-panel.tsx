"use client";

import { useEffect, useState, type JSX } from "react";
import {
  METRIC_TEMPLATES,
  instantiateMetricTemplate,
  type CreateMetricInput,
  type MetricDefinitionReport,
  type MetricDto,
  type MetricVersionDto,
} from "@onesource/shared";
import { getMetricDefinitionReport, listMetricVersions, updateMetric } from "@/lib/api/analytics";

/**
 * Stage 3.14.4: metric definition engine panel — builder for the
 * definition-bearing fields (meaning, calculation, population,
 * source semantics, grain, aggregation, timezone, missing-data
 * behavior), completeness/dependency report, definition version
 * comparison, and category templates that seed the create form.
 * Saves go through the version-checked PATCH; definition-bearing
 * changes append a new definition version server-side.
 */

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
const TIME_GRAINS = ["HOUR", "DAY", "WEEK", "MONTH", "QUARTER"] as const;
const MISSING_BEHAVIORS = ["EXCLUDE", "ZERO", "CARRY_FORWARD", "NULL"] as const;

const inputClass = "w-full rounded-lg border border-outline-variant px-2 py-1 text-sm";
const labelClass = "block text-xs font-medium";

interface Props {
  projectId: string;
  metric: MetricDto | null;
  onSaved: () => void;
  onApplyTemplate?: (input: CreateMetricInput) => void;
}

export function DefinitionPanel({
  projectId,
  metric,
  onSaved,
  onApplyTemplate,
}: Props): JSX.Element {
  const [definition, setDefinition] = useState("");
  const [numerator, setNumerator] = useState("");
  const [denominator, setDenominator] = useState("");
  const [population, setPopulation] = useState("");
  const [timezone, setTimezone] = useState("");
  const [aggregation, setAggregation] = useState<string>("");
  const [grain, setGrain] = useState<string>("DAY");
  const [missingData, setMissingData] = useState<string>("EXCLUDE");
  const [unit, setUnit] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<MetricDefinitionReport | null>(null);

  const [versions, setVersions] = useState<MetricVersionDto[]>([]);
  const [compareA, setCompareA] = useState<string>("");
  const [compareB, setCompareB] = useState<string>("");

  useEffect(() => {
    if (!metric) return;
    setDefinition(metric.definition);
    setNumerator(metric.numeratorDefinition ?? "");
    setDenominator(metric.denominatorDefinition ?? "");
    setPopulation(metric.populationDefinition ?? "");
    setTimezone(metric.timezone ?? "");
    setAggregation(metric.aggregation ?? "");
    setGrain(metric.timeGrain);
    setMissingData(metric.missingDataBehavior);
    setUnit(metric.unit ?? "");
    setReport(null);
    setError("");
  }, [metric]);

  useEffect(() => {
    if (!metric) {
      setVersions([]);
      return;
    }
    void listMetricVersions(projectId, metric.id)
      .then((rows) => {
        setVersions(rows);
        setCompareA(String(rows[0]?.version ?? ""));
        setCompareB(String(rows[rows.length - 1]?.version ?? ""));
      })
      .catch(() => setVersions([]));
  }, [projectId, metric]);

  async function handleSave(): Promise<void> {
    if (!metric) return;
    setSaving(true);
    setError("");
    try {
      await updateMetric(projectId, metric.id, {
        expectedVersion: metric.version,
        definition: definition.trim() || metric.definition,
        numeratorDefinition: numerator.trim() || null,
        denominatorDefinition: denominator.trim() || null,
        populationDefinition: population.trim() || null,
        timezone: timezone.trim() || null,
        aggregation: aggregation ? (aggregation as never) : null,
        timeGrain: grain as never,
        missingDataBehavior: missingData as never,
        unit: unit.trim() || null,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save definition.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLoadReport(): Promise<void> {
    if (!metric) return;
    setError("");
    try {
      setReport(await getMetricDefinitionReport(projectId, metric.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load definition report.");
    }
  }

  const versionA = versions.find((v) => String(v.version) === compareA);
  const versionB = versions.find((v) => String(v.version) === compareB);
  const diffRows =
    versionA && versionB
      ? (Object.keys(versionA.definition) as Array<keyof MetricVersionDto["definition"]>).filter(
          (key) =>
            String(versionA.definition[key] ?? "") !== String(versionB.definition[key] ?? ""),
        )
      : [];

  return (
    <section aria-label="Metric definition builder" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">Metric templates</h3>
        <div className="flex flex-wrap gap-1">
          {METRIC_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => {
                const input = instantiateMetricTemplate(template.id);
                if (input && onApplyTemplate) onApplyTemplate(input);
              }}
              className="rounded-lg border border-outline-variant px-2 py-1 text-xs hover:bg-surface-container"
            >
              {template.name}
            </button>
          ))}
        </div>
        <p className="text-xs" style={{ color: "var(--on-surface-variant)" }}>
          Applying a template fills the create-metric form; review the definition before saving.
        </p>
      </div>

      <h3 className="text-sm font-semibold">Definition builder</h3>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : null}
      <label className={labelClass}>
        Definition text
        <textarea
          aria-label="Definition text"
          className={inputClass}
          value={definition}
          onChange={(e) => setDefinition(e.target.value)}
          rows={2}
          disabled={!metric}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={labelClass}>
          Numerator definition
          <textarea
            aria-label="Numerator definition"
            className={inputClass}
            value={numerator}
            onChange={(e) => setNumerator(e.target.value)}
            rows={2}
            disabled={!metric}
          />
        </label>
        <label className={labelClass}>
          Denominator definition
          <textarea
            aria-label="Denominator definition"
            className={inputClass}
            value={denominator}
            onChange={(e) => setDenominator(e.target.value)}
            rows={2}
            disabled={!metric}
          />
        </label>
      </div>
      <label className={labelClass}>
        Population definition
        <textarea
          aria-label="Population definition"
          className={inputClass}
          value={population}
          onChange={(e) => setPopulation(e.target.value)}
          rows={2}
          disabled={!metric}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className={labelClass}>
          Aggregation method
          <select
            aria-label="Aggregation method"
            className={inputClass}
            value={aggregation}
            onChange={(e) => setAggregation(e.target.value)}
            disabled={!metric}
          >
            {AGGREGATIONS.map((a) => (
              <option key={a || "none"} value={a}>
                {a || "None"}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Definition time grain
          <select
            aria-label="Definition time grain"
            className={inputClass}
            value={grain}
            onChange={(e) => setGrain(e.target.value)}
            disabled={!metric}
          >
            {TIME_GRAINS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Missing data behavior
          <select
            aria-label="Missing data behavior"
            className={inputClass}
            value={missingData}
            onChange={(e) => setMissingData(e.target.value)}
            disabled={!metric}
          >
            {MISSING_BEHAVIORS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Definition unit
          <input
            aria-label="Definition unit"
            className={inputClass}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            disabled={!metric}
          />
        </label>
      </div>
      <label className={labelClass}>
        Timezone
        <input
          aria-label="Definition timezone"
          className={inputClass}
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          placeholder="UTC"
          disabled={!metric}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!metric || saving}
          onClick={() => void handleSave()}
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-on-primary hover:bg-primary/90 disabled:opacity-50"
        >
          Save definition
        </button>
        <button
          type="button"
          disabled={!metric}
          onClick={() => void handleLoadReport()}
          className="rounded-lg border border-outline-variant px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Load definition report
        </button>
      </div>

      {report ? (
        <div aria-label="Definition report" className="flex flex-col gap-1 text-sm">
          <p>
            Completeness: {report.score}%{report.complete ? " (complete)" : ""}
          </p>
          {report.missing.length > 0 ? <p>Missing: {report.missing.join(", ")}</p> : null}
          {report.warnings.map((warning) => (
            <p key={warning} style={{ color: "var(--on-surface-variant)" }}>
              {warning}
            </p>
          ))}
          {report.unknownDependencyIds.length > 0 ? (
            <p>Unknown dependencies: {report.unknownDependencyIds.join(", ")}</p>
          ) : null}
          {report.dependencyCycle ? (
            <p>Cycle detected: {report.dependencyCycle.join(" → ")}</p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Definition versions</h3>
        {versions.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
            No versions recorded yet.
          </p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={labelClass}>
                Compare version A
                <select
                  aria-label="Compare version A"
                  className={inputClass}
                  value={compareA}
                  onChange={(e) => setCompareA(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.version}>{`v${v.version}`}</option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Compare version B
                <select
                  aria-label="Compare version B"
                  className={inputClass}
                  value={compareB}
                  onChange={(e) => setCompareB(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.version}>{`v${v.version}`}</option>
                  ))}
                </select>
              </label>
            </div>
            {versionA && versionB ? (
              diffRows.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--on-surface-variant)" }}>
                  No differences between selected versions.
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th className="py-1 pr-2">Field</th>
                      <th className="py-1 pr-2">Version A</th>
                      <th className="py-1">Version B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diffRows.map((key) => (
                      <tr key={key}>
                        <td className="py-1 pr-2">{key}</td>
                        <td className="py-1 pr-2">{String(versionA.definition[key] ?? "—")}</td>
                        <td className="py-1">{String(versionB.definition[key] ?? "—")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
