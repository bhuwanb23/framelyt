import { describe, expect, it } from "vitest";
import {
  createDataSourceInputSchema,
  createAnalyticsExperimentInputSchema,
  createMetricInputSchema,
  measurementDtoSchema,
  metricDtoSchema,
  recordMeasurementInputSchema,
  updateMetricInputSchema,
  evaluateAlertRule,
} from "./analytics.js";
import { metricPayloadSchema } from "./product-brain.js";

// Stage 3.14.1/3.14.2 contract tests: additive payload extension,
// strict inputs, slug keys, bounded dimensions/variants.

describe("metricPayloadSchema (additive 3.14.2 extension)", () => {
  it("still parses the pre-3.14 payload shape", () => {
    const parsed = metricPayloadSchema.parse({
      metricName: "Weekly active teams",
      definition: "Teams with at least one session in the trailing 7 days.",
      baseline: 42,
      target: 60,
      unit: "teams",
    });
    expect(parsed.metricName).toBe("Weekly active teams");
    expect(parsed.key).toBeUndefined();
  });

  it("parses the extended analytics fields", () => {
    const parsed = metricPayloadSchema.parse({
      metricName: "Activation rate",
      definition: "Share of new workspaces completing onboarding.",
      key: "activation_rate",
      category: "ACTIVATION",
      numeratorDefinition: "Workspaces completing onboarding.",
      denominatorDefinition: "Workspaces created in the period.",
      aggregation: "RATIO",
      timeGrain: "WEEK",
      timezone: "UTC",
      missingDataBehavior: "EXCLUDE",
      sourceKind: "IMPORT",
      dependsOnMetricIds: ["metric-1"],
      definitionVersion: 2,
    });
    expect(parsed.aggregation).toBe("RATIO");
    expect(parsed.definitionVersion).toBe(2);
  });

  it("rejects non-slug keys and unknown fields", () => {
    expect(
      metricPayloadSchema.safeParse({
        metricName: "X",
        definition: "Y",
        key: "ActivationRate",
      }).success,
    ).toBe(false);
    expect(
      metricPayloadSchema.safeParse({
        metricName: "X",
        definition: "Y",
        notAField: 1,
      }).success,
    ).toBe(false);
  });
});

describe("createMetricInputSchema", () => {
  it("applies grain/missing-data/source defaults", () => {
    const parsed = createMetricInputSchema.parse({
      key: "signups",
      name: "Signups",
      definition: "New workspace signups.",
    });
    expect(parsed.timeGrain).toBe("DAY");
    expect(parsed.missingDataBehavior).toBe("EXCLUDE");
    expect(parsed.sourceKind).toBe("MANUAL");
  });

  it("rejects invalid keys and too many dependencies", () => {
    expect(
      createMetricInputSchema.safeParse({ key: "123bad", name: "N", definition: "D" }).success,
    ).toBe(false);
    expect(
      createMetricInputSchema.safeParse({
        key: "ok_key",
        name: "N",
        definition: "D",
        dependsOnMetricIds: Array.from({ length: 21 }, (_, i) => `m${i}`),
      }).success,
    ).toBe(false);
  });
});

describe("updateMetricInputSchema", () => {
  it("requires expectedVersion and allows clearing baseline/target", () => {
    expect(updateMetricInputSchema.safeParse({ definition: "New." }).success).toBe(false);
    const parsed = updateMetricInputSchema.parse({ expectedVersion: 3, baseline: null });
    expect(parsed.baseline).toBeNull();
  });
});

describe("recordMeasurementInputSchema", () => {
  const base = {
    periodStart: "2026-01-01T00:00:00.000Z",
    value: 12.5,
    dimensions: { plan: "pro" },
  };

  it("parses a dimensional measurement", () => {
    expect(recordMeasurementInputSchema.parse(base).value).toBe(12.5);
  });

  it("rejects more than 8 dimensions and non-finite values", () => {
    const nine = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`d${i}`, "v"]));
    expect(recordMeasurementInputSchema.safeParse({ ...base, dimensions: nine }).success).toBe(
      false,
    );
    expect(recordMeasurementInputSchema.safeParse({ ...base, value: "lots" }).success).toBe(false);
  });
});

describe("DTO schemas", () => {
  it("parses a full metric DTO including nulls", () => {
    const dto = metricDtoSchema.parse({
      id: "m1",
      projectId: "p1",
      key: "signups",
      name: "Signups",
      description: null,
      definition: "New signups.",
      category: null,
      numeratorDefinition: null,
      denominatorDefinition: null,
      aggregation: null,
      timeGrain: "DAY",
      timezone: null,
      populationDefinition: null,
      missingDataBehavior: "EXCLUDE",
      sourceKind: "MANUAL",
      unit: null,
      baseline: null,
      target: null,
      dependsOnMetricIds: [],
      ownerId: null,
      definitionVersion: 1,
      version: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(dto.key).toBe("signups");
  });

  it("parses a measurement DTO", () => {
    const dto = measurementDtoSchema.parse({
      id: "meas1",
      metricId: "m1",
      projectId: "p1",
      periodStart: "2026-01-01T00:00:00.000Z",
      periodEnd: "2026-01-02T00:00:00.000Z",
      timeGrain: "DAY",
      value: 3,
      numerator: null,
      denominator: null,
      dimensions: {},
      source: "MANUAL",
      dataSourceId: null,
      createdById: "u1",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    expect(dto.source).toBe("MANUAL");
  });
});

describe("related inputs", () => {
  it("data source input accepts connector config with env ref only", () => {
    const parsed = createDataSourceInputSchema.parse({
      kind: "POSTHOG",
      name: "Product analytics",
      config: { host: "https://app.posthog.com", credentialEnvRef: "POSTHOG_API_KEY" },
    });
    expect(parsed.config?.credentialEnvRef).toBe("POSTHOG_API_KEY");
    expect(
      createDataSourceInputSchema.safeParse({
        kind: "POSTHOG",
        name: "x",
        config: { apiKey: "secret" },
      }).success,
    ).toBe(false);
  });

  it("experiment input requires 2-10 variants", () => {
    const one = {
      key: "onboarding_v2",
      name: "Onboarding v2",
      hypothesis: "Checklist increases activation.",
      variants: [{ key: "control", name: "Control" }],
    };
    expect(createAnalyticsExperimentInputSchema.safeParse(one).success).toBe(false);
    expect(
      createAnalyticsExperimentInputSchema.safeParse({
        ...one,
        variants: [
          { key: "control", name: "Control" },
          { key: "treatment", name: "Treatment" },
        ],
      }).success,
    ).toBe(true);
  });
});

describe("definition engine (3.14.4)", () => {
  it("ships one template per category and instantiates valid inputs", async () => {
    const { METRIC_TEMPLATES, instantiateMetricTemplate } = await import("./analytics.js");
    expect(METRIC_TEMPLATES).toHaveLength(10);
    const categories = new Set(METRIC_TEMPLATES.map((t) => t.category));
    expect(categories.size).toBe(10);
    for (const template of METRIC_TEMPLATES) {
      const input = instantiateMetricTemplate(template.id);
      expect(input, template.id).not.toBeNull();
      expect(input!.category).toBe(template.category);
    }
    expect(instantiateMetricTemplate("does_not_exist")).toBeNull();
  });

  it("completeness scores a full definition 100 and flags RATIO gaps", async () => {
    const { evaluateMetricDefinitionCompleteness } = await import("./analytics.js");
    const full = evaluateMetricDefinitionCompleteness({
      definition: "Activated eligible users divided by eligible users.",
      category: "ACTIVATION",
      numeratorDefinition: "Activated users",
      denominatorDefinition: "Eligible users",
      aggregation: "RATIO",
      timezone: "UTC",
      populationDefinition: "New accounts in the period.",
      unit: "percent",
    });
    expect(full.complete).toBe(true);
    expect(full.score).toBe(100);

    const gappy = evaluateMetricDefinitionCompleteness({
      definition: "Short.",
      category: null,
      numeratorDefinition: "Actives",
      denominatorDefinition: null,
      aggregation: "RATIO",
      timezone: null,
      populationDefinition: null,
      unit: null,
    });
    expect(gappy.complete).toBe(false);
    expect(gappy.missing).toContain("calculation");
    expect(gappy.missing).toContain("timezone");
    expect(gappy.missing).toContain("population");
    expect(gappy.warnings.some((w) => w.includes("denominator"))).toBe(true);
    expect(gappy.score).toBeLessThan(100);
  });

  it("finds dependency cycles and tolerates acyclic graphs", async () => {
    const { findMetricDependencyCycle } = await import("./analytics.js");
    expect(
      findMetricDependencyCycle([
        { id: "a", dependsOnMetricIds: ["b"] },
        { id: "b", dependsOnMetricIds: ["a"] },
      ]),
    ).toEqual(["a", "b", "a"]);
    expect(
      findMetricDependencyCycle([
        { id: "a", dependsOnMetricIds: ["b"] },
        { id: "b", dependsOnMetricIds: [] },
        { id: "c", dependsOnMetricIds: ["missing"] },
      ]),
    ).toBeNull();
    expect(findMetricDependencyCycle([{ id: "a", dependsOnMetricIds: ["a"] }])).toEqual(["a", "a"]);
  });
});

describe("measurement import parsers (3.14.5)", () => {
  it("parses valid CSV rows with dim_ columns and numerics", async () => {
    const { parseMeasurementCsv } = await import("./analytics.js");
    const csv = [
      "period_start,value,period_end,numerator,denominator,dim_plan",
      "2026-01-01T00:00:00.000Z,42,2026-01-02T00:00:00.000Z,21,50,pro",
      "2026-01-08T00:00:00.000Z,43,,, ,free",
    ].join("\n");
    const result = parseMeasurementCsv(csv);
    expect(result.rowCount).toBe(2);
    expect(result.accepted).toHaveLength(2);
    expect(result.accepted[0]!.dimensions).toEqual({ plan: "pro" });
    expect(result.accepted[0]!.numerator).toBe(21);
    expect(result.rejected).toHaveLength(0);
  });

  it("rejects malformed CSV rows with actionable reasons and detects duplicates", async () => {
    const { parseMeasurementCsv } = await import("./analytics.js");
    const csv = [
      "period_start,value",
      "not-a-date,10",
      "2026-01-01T00:00:00.000Z,abc",
      "2026-01-01T00:00:00.000Z,10",
      "2026-01-01T00:00:00.000Z,99",
    ].join("\n");
    const result = parseMeasurementCsv(csv);
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]!.value).toBe(10);
    const reasons = result.rejected.map((r) => r.reason).join(" ");
    expect(reasons).toContain("period_start");
    expect(reasons).toContain("finite number");
    expect(reasons).toContain("Duplicate");
    expect(result.rejected.map((r) => r.row)).toEqual([2, 3, 5]);
  });

  it("rejects CSV without required columns", async () => {
    const { parseMeasurementCsv } = await import("./analytics.js");
    const result = parseMeasurementCsv("timestamp,amount\n2026-01-01T00:00:00.000Z,5");
    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0]!.reason).toContain("period_start");
  });

  it("parses JSON rows (snake_case + camelCase) and rejects non-arrays/bad rows", async () => {
    const { parseMeasurementJson } = await import("./analytics.js");
    const good = parseMeasurementJson(
      JSON.stringify([
        { period_start: "2026-01-01T00:00:00.000Z", value: 7, dimensions: { plan: "pro" } },
        { periodStart: "2026-01-02T00:00:00.000Z", value: "8" },
        { value: 9 },
        "oops",
      ]),
    );
    expect(good.accepted).toHaveLength(2);
    expect(good.accepted[1]!.value).toBe(8);
    expect(good.rejected).toHaveLength(2);

    expect(parseMeasurementJson('{"a":1}').accepted).toHaveLength(0);
    expect(parseMeasurementJson("not json").rejected[0]!.reason).toContain("Invalid JSON");
  });

  it("enforces the 8-dimension bound", async () => {
    const { parseMeasurementJson } = await import("./analytics.js");
    const dims = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`d${i}`, "v"]));
    const result = parseMeasurementJson(
      JSON.stringify([{ periodStart: "2026-01-01T00:00:00.000Z", value: 1, dimensions: dims }]),
    );
    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0]!.reason).toContain("8 dimensions");
  });
});

describe("data quality evaluator (3.14.7)", () => {
  const day = (iso: string) => ({
    periodStart: `${iso}T00:00:00.000Z`,
    periodEnd: `${iso}T00:00:00.000Z`,
    value: 10,
    dimensions: {},
  });

  it("detects gaps, duplicates, and staleness deterministically", async () => {
    const { evaluateMetricDataQuality } = await import("./analytics.js");
    const measurements = [
      { ...day("2026-01-01"), periodEnd: "2026-01-02T00:00:00.000Z" },
      { ...day("2026-01-01"), periodEnd: "2026-01-02T00:00:00.000Z" },
      { ...day("2026-01-03"), periodEnd: "2026-01-04T00:00:00.000Z" },
      { ...day("2026-01-04"), periodEnd: "2026-01-05T00:00:00.000Z" },
    ];
    const report = evaluateMetricDataQuality({
      metricId: "m1",
      timeGrain: "DAY",
      measurements,
      now: "2026-01-20T00:00:00.000Z",
    });
    expect(report.status).toBe("WARNINGS");
    expect(report.expectedPeriods).toBe(4);
    expect(report.presentPeriods).toBe(3);
    expect(report.missingPeriodStarts).toEqual(["2026-01-02T00:00:00.000Z"]);
    expect(report.largestGapPeriods).toBe(1);
    expect(report.duplicateGroups).toBe(1);
    expect(report.duplicateRows).toBe(1);
    expect(report.freshness).toBe("STALE");
    expect(report.agePeriods).toBe(15);
    expect(report.score).toBeLessThan(100);
  });

  it("reports OK for a complete fresh series", async () => {
    const { evaluateMetricDataQuality } = await import("./analytics.js");
    const measurements = ["2026-01-01", "2026-01-02", "2026-01-03"].map((d, i) => ({
      ...day(d),
      periodEnd: `2026-01-0${i + 2}T00:00:00.000Z`,
    }));
    const report = evaluateMetricDataQuality({
      metricId: "m1",
      timeGrain: "DAY",
      measurements,
      now: "2026-01-04T12:00:00.000Z",
    });
    expect(report.status).toBe("OK");
    expect(report.freshness).toBe("FRESH");
    expect(report.score).toBe(100);
    expect(report.missingPeriodStarts).toEqual([]);
  });

  it("reports EMPTY with no measurements and honors an explicit window", async () => {
    const { evaluateMetricDataQuality } = await import("./analytics.js");
    const empty = evaluateMetricDataQuality({
      metricId: "m1",
      timeGrain: "DAY",
      measurements: [],
      now: "2026-01-20T00:00:00.000Z",
    });
    expect(empty.status).toBe("EMPTY");
    expect(empty.score).toBe(0);

    const windowed = evaluateMetricDataQuality({
      metricId: "m1",
      timeGrain: "DAY",
      measurements: [{ ...day("2026-01-02"), periodEnd: "2026-01-03T00:00:00.000Z" }],
      now: "2026-01-03T00:00:00.000Z",
      window: { from: "2026-01-01T00:00:00.000Z", to: "2026-01-04T00:00:00.000Z" },
    });
    expect(windowed.expectedPeriods).toBe(4);
    expect(windowed.presentPeriods).toBe(1);
    expect(windowed.missingPeriodStarts).toHaveLength(3);
  });

  it("period math floors and advances grains correctly", async () => {
    const { periodStartOf, addGrainPeriods, grainPeriodsBetween } = await import("./analytics.js");
    expect(periodStartOf(new Date("2026-01-15T10:30:00.000Z"), "MONTH").toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    expect(periodStartOf(new Date("2026-02-15T00:00:00.000Z"), "QUARTER").toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    // 2026-01-15 is a Thursday; week floor is Monday 2026-01-12.
    expect(periodStartOf(new Date("2026-01-15T00:00:00.000Z"), "WEEK").toISOString()).toBe(
      "2026-01-12T00:00:00.000Z",
    );
    const jan = periodStartOf(new Date("2026-01-01T00:00:00.000Z"), "MONTH");
    expect(addGrainPeriods(jan, "MONTH", 2).toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(
      grainPeriodsBetween(
        jan,
        periodStartOf(new Date("2026-04-01T00:00:00.000Z"), "MONTH"),
        "MONTH",
      ),
    ).toBe(3);
  });
});

describe("calculation engine (3.14.8)", () => {
  const row = (
    periodStart: string,
    value: number,
    extra: Partial<{ numerator: number; denominator: number }> = {},
  ) => ({
    periodStart: `${periodStart}T00:00:00.000Z`,
    periodEnd: `${periodStart}T00:00:00.000Z`,
    value,
    dimensions: {},
    ...extra,
  });

  it("reproduces the blueprint example: 320/1000 = 0.32", async () => {
    const { calculateMetricValue } = await import("./analytics.js");
    const calc = calculateMetricValue({ aggregation: "RATIO", missingDataBehavior: "EXCLUDE" }, [
      row("2026-01-01", 0, { numerator: 320, denominator: 1000 }),
    ]);
    expect(calc.value).toBe(0.32);
    expect(calc.calculationVersion).toBe(1);
  });

  it("computes SUM/COUNT/AVERAGE/MIN/MAX/LAST over a seeded fixture", async () => {
    const { calculateMetricValue } = await import("./analytics.js");
    const rows = [row("2026-01-01", 10), row("2026-01-02", 20), row("2026-01-03", 30)];
    const opts = (aggregation: never) => ({ aggregation, missingDataBehavior: "EXCLUDE" as const });
    expect(calculateMetricValue(opts("SUM" as never), rows).value).toBe(60);
    expect(calculateMetricValue(opts("COUNT" as never), rows).value).toBe(3);
    expect(calculateMetricValue(opts("AVERAGE" as never), rows).value).toBe(20);
    expect(calculateMetricValue(opts("MIN" as never), rows).value).toBe(10);
    expect(calculateMetricValue(opts("MAX" as never), rows).value).toBe(30);
    expect(calculateMetricValue(opts("LAST" as never), rows).value).toBe(30);
  });

  it("handles empty datasets per aggregation policy", async () => {
    const { calculateMetricValue } = await import("./analytics.js");
    const opts = (aggregation: never) => ({ aggregation, missingDataBehavior: "EXCLUDE" as const });
    expect(calculateMetricValue(opts("SUM" as never), []).value).toBe(0);
    expect(calculateMetricValue(opts("COUNT" as never), []).value).toBe(0);
    expect(calculateMetricValue(opts("AVERAGE" as never), []).value).toBeNull();
    expect(calculateMetricValue(opts("MIN" as never), []).value).toBeNull();
    expect(calculateMetricValue(opts("LAST" as never), []).value).toBeNull();
    expect(calculateMetricValue(opts("PCT_CHANGE" as never), []).value).toBeNull();
  });

  it("handles zero denominators and stored-ratio fallback", async () => {
    const { calculateMetricValue } = await import("./analytics.js");
    const zeroDen = calculateMetricValue({ aggregation: "RATIO", missingDataBehavior: "EXCLUDE" }, [
      row("2026-01-01", 0, { numerator: 5, denominator: 0 }),
    ]);
    expect(zeroDen.value).toBeNull();
    expect(zeroDen.zeroDenominator).toBe(true);

    const fallback = calculateMetricValue(
      { aggregation: "RATIO", missingDataBehavior: "EXCLUDE" },
      [row("2026-01-01", 0.2), row("2026-01-02", 0.4)],
    );
    expect(fallback.value).toBe(0.3);
  });

  it("computes PCT_CHANGE between the last two periods and guards prev=0", async () => {
    const { calculateMetricValue } = await import("./analytics.js");
    const opts = { aggregation: "PCT_CHANGE" as const, missingDataBehavior: "EXCLUDE" as const };
    expect(calculateMetricValue(opts, [row("2026-01-01", 100), row("2026-01-02", 150)]).value).toBe(
      0.5,
    );
    const zeroPrev = calculateMetricValue(opts, [row("2026-01-01", 0), row("2026-01-02", 5)]);
    expect(zeroPrev.value).toBeNull();
    expect(zeroPrev.zeroDenominator).toBe(true);
  });

  it("excludes non-finite rows and is order-independent (deterministic)", async () => {
    const { calculateMetricValue } = await import("./analytics.js");
    const rows = [
      row("2026-01-02", 20),
      row("2026-01-01", Number.NaN),
      row("2026-01-03", 30),
      row("2026-01-01", 10),
    ];
    const opts = { aggregation: "SUM" as const, missingDataBehavior: "EXCLUDE" as const };
    const first = calculateMetricValue(opts, rows);
    const second = calculateMetricValue(opts, [...rows].reverse());
    expect(first.value).toBe(60);
    expect(first.excludedCount).toBe(1);
    expect(second).toEqual(first);
  });

  it("series applies ZERO / EXCLUDE / CARRY_FORWARD / NULL gap policies", async () => {
    const { calculateMetricSeries } = await import("./analytics.js");
    const rows = [row("2026-01-01", 10), row("2026-01-03", 30)];
    const base = { aggregation: "SUM" as const, timeGrain: "DAY" as const };
    const zero = calculateMetricSeries({ ...base, missingDataBehavior: "ZERO" }, rows);
    expect(zero.map((p) => p.value)).toEqual([10, 0, 30]);
    const excluded = calculateMetricSeries({ ...base, missingDataBehavior: "EXCLUDE" }, rows);
    expect(excluded.map((p) => p.value)).toEqual([10, 30]);
    const carried = calculateMetricSeries({ ...base, missingDataBehavior: "CARRY_FORWARD" }, rows);
    expect(carried.map((p) => p.value)).toEqual([10, 10, 30]);
    const nulled = calculateMetricSeries({ ...base, missingDataBehavior: "NULL" }, rows);
    expect(nulled.map((p) => p.value)).toEqual([10, null, 30]);
    expect(nulled[1]!.rowCount).toBe(0);
  });

  it("rolling average trails over non-null values", async () => {
    const { calculateMetricSeries, calculateRollingAverage } = await import("./analytics.js");
    const points = calculateMetricSeries(
      { aggregation: "SUM", missingDataBehavior: "EXCLUDE", timeGrain: "DAY" },
      [row("2026-01-01", 10), row("2026-01-02", 20), row("2026-01-03", 30)],
    );
    const rolled = calculateRollingAverage(points, 2);
    expect(rolled.map((p) => p.rollingValue)).toEqual([10, 15, 25]);
  });
});

describe("query executor (3.14.9)", () => {
  const target = {
    aggregation: "SUM" as const,
    missingDataBehavior: "EXCLUDE" as const,
    timeGrain: "DAY" as const,
  };
  const row = (day: string, value: number, dimensions: Record<string, string> = {}) => ({
    periodStart: `${day}T00:00:00.000Z`,
    periodEnd: `${day}T00:00:00.000Z`,
    value,
    dimensions,
  });

  it("segments by a dimension with per-segment series", async () => {
    const { executeMetricQuery } = await import("./analytics.js");
    const result = executeMetricQuery(
      target,
      [
        row("2026-01-01", 10, { plan: "pro" }),
        row("2026-01-02", 20, { plan: "pro" }),
        row("2026-01-01", 5, { plan: "free" }),
      ],
      { metricId: "m1", segmentBy: "plan" },
    );
    expect(result.segments.map((s) => s.segment)).toEqual(["free", "pro"]);
    const pro = result.segments.find((s) => s.segment === "pro")!;
    expect(pro.points.map((p) => p.value)).toEqual([10, 20]);
    expect(pro.rowCount).toBe(2);
    expect(result.rowCount).toBe(3);
  });

  it("applies dimension filters and window bounds", async () => {
    const { executeMetricQuery } = await import("./analytics.js");
    const result = executeMetricQuery(
      target,
      [
        row("2026-01-01", 10, { plan: "pro" }),
        row("2026-01-02", 20, { plan: "pro" }),
        row("2026-01-02", 7, { plan: "free" }),
      ],
      {
        metricId: "m1",
        from: "2026-01-02T00:00:00.000Z",
        filters: [{ dimension: "plan", values: ["pro"] }],
      },
    );
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]!.segment).toBeNull();
    expect(result.segments[0]!.points.map((p) => p.value)).toEqual([20]);
    expect(result.rowCount).toBe(1);
  });

  it("compares against the preceding equal-length window", async () => {
    const { executeMetricQuery } = await import("./analytics.js");
    const result = executeMetricQuery(
      target,
      [row("2026-01-01", 10), row("2026-01-02", 20), row("2026-01-03", 30), row("2026-01-04", 40)],
      {
        metricId: "m1",
        from: "2026-01-03T00:00:00.000Z",
        to: "2026-01-04T00:00:00.000Z",
        compareWithPreviousPeriod: true,
      },
    );
    expect(result.segments[0]!.points.map((p) => p.value)).toEqual([30, 40]);
    expect(result.segments[0]!.previousPoints?.map((p) => p.value)).toEqual([10, 20]);
  });

  it("rejects unsafe specs (unknown keys, bad dimensions)", async () => {
    const { validateMetricQuerySpec } = await import("./analytics.js");
    expect(validateMetricQuerySpec({ metricId: "m1", segmentBy: "plan" }).success).toBe(true);
    expect(validateMetricQuerySpec({ metricId: "m1", segmentBy: "Bad Name!" }).success).toBe(false);
    expect(validateMetricQuerySpec({ metricId: "m1", rawSql: "DROP TABLE x" }).success).toBe(false);
    expect(
      validateMetricQuerySpec({ metricId: "m1", filters: [{ dimension: "plan", values: [] }] })
        .success,
    ).toBe(false);
  });
});

describe("dashboard contracts (3.14.10)", () => {
  it("validates widget uniqueness and bounds", async () => {
    const { createDashboardInputSchema } = await import("./analytics.js");
    const widget = { id: "w1", kind: "KPI_CARD" as const, metricId: "m1" };
    expect(createDashboardInputSchema.parse({ title: "Overview", widgets: [widget] }).title).toBe(
      "Overview",
    );
    expect(
      createDashboardInputSchema.safeParse({ title: "X", widgets: [widget, widget] }).success,
    ).toBe(false);
    expect(createDashboardInputSchema.safeParse({ title: "X", widgets: [] }).success).toBe(false);
    expect(
      createDashboardInputSchema.safeParse({
        title: "X",
        widgets: [{ id: "w1", kind: "PIE_CHART", metricId: "m1" }],
      }).success,
    ).toBe(false);
  });

  it("instantiates templates by metric key, skipping missing metrics", async () => {
    const { DASHBOARD_TEMPLATES, instantiateDashboardTemplate } = await import("./analytics.js");
    expect(DASHBOARD_TEMPLATES.length).toBeGreaterThanOrEqual(3);
    const overview = instantiateDashboardTemplate("product_overview", { signups: "m-signups" });
    expect(overview?.title).toBe("Product Overview");
    expect(overview?.widgets).toHaveLength(3);
    expect(overview?.widgets[0]).toMatchObject({ kind: "KPI_CARD", metricId: "m-signups" });
    expect(instantiateDashboardTemplate("activation", { signups: "m1" })).toBeNull();
    expect(instantiateDashboardTemplate("nope", {})).toBeNull();
  });
});

describe("funnel executor (3.14.11)", () => {
  const spec = {
    steps: [
      { key: "created", event: "account_created" },
      { key: "configured", event: "workspace_configured" },
      { key: "customer", event: "first_customer" },
    ],
    countingMode: "UNIQUE_SUBJECT" as const,
    conversionWindowDays: 30,
    subjectDimension: "subject",
    eventDimension: "event",
  };
  const ev = (subjectId: string, event: string, day: string, weight = 1) => ({
    timestamp: `${day}T00:00:00.000Z`,
    event,
    subjectId,
    weight,
  });

  // Controlled dataset (independently verified expectations):
  // u1 completes all 3 steps in 2 days; u2 stops at step 2;
  // u3 stops at step 1; u4 configures BEFORE creating (order
  // violation — enters at step 1 only); u5 converts too slowly
  // for the 30-day window.
  const rows = [
    ev("u1", "account_created", "2026-01-01"),
    ev("u1", "workspace_configured", "2026-01-02"),
    ev("u1", "first_customer", "2026-01-03"),
    ev("u2", "account_created", "2026-01-01"),
    ev("u2", "workspace_configured", "2026-01-02"),
    ev("u3", "account_created", "2026-01-01"),
    ev("u4", "workspace_configured", "2026-01-01"),
    ev("u4", "account_created", "2026-01-02"),
    ev("u4", "first_customer", "2026-01-03"),
    ev("u5", "account_created", "2026-01-01"),
    ev("u5", "workspace_configured", "2026-02-15"),
  ];

  it("unique-subject mode: ordered matching, window, drop-off, median TTC", async () => {
    const { executeFunnel } = await import("./analytics.js");
    const result = executeFunnel(rows, spec);
    expect(result.enteredCount).toBe(5);
    expect(result.convertedCount).toBe(1);
    expect(result.steps.map((s) => s.count)).toEqual([5, 2, 1]);
    expect(result.steps[1]!.conversionFromPrevious).toBe(0.4);
    expect(result.steps[2]!.conversionFromPrevious).toBe(0.5);
    expect(result.steps[2]!.conversionFromFirst).toBe(0.2);
    expect(result.steps[1]!.dropOffFromPrevious).toBe(0.6);
    expect(result.overallConversion).toBe(0.2);
    expect(result.medianTimeToConvertHours).toBe(48);
  });

  it("repeated events never double-count a unique subject", async () => {
    const { executeFunnel } = await import("./analytics.js");
    const withRepeats = [
      ...rows,
      ev("u1", "workspace_configured", "2026-01-02"),
      ev("u1", "account_created", "2026-01-01"),
      ev("u2", "workspace_configured", "2026-01-03"),
    ];
    const result = executeFunnel(withRepeats, spec);
    expect(result.steps.map((s) => s.count)).toEqual([5, 2, 1]);
  });

  it("event-count mode sums weights for subjects whose chain reached the step", async () => {
    const { executeFunnel } = await import("./analytics.js");
    const weighted = [
      ev("u1", "account_created", "2026-01-01", 1),
      ev("u1", "workspace_configured", "2026-01-02", 2),
      ev("u1", "workspace_configured", "2026-01-02", 3),
      ev("u1", "first_customer", "2026-01-03", 1),
    ];
    const result = executeFunnel(weighted, { ...spec, countingMode: "EVENT_COUNT" });
    expect(result.steps.map((s) => s.count)).toEqual([1, 5, 1]);
    expect(result.overallConversion).toBe(1);
  });

  it("validates specs (unique events, bounds)", async () => {
    const { funnelQueryInputSchema, validateFunnelAnalysisSpec } = await import("./analytics.js");
    expect(
      funnelQueryInputSchema.safeParse({
        steps: [
          { key: "a", event: "x" },
          { key: "b", event: "x" },
        ],
      }).success,
    ).toBe(false);
    expect(funnelQueryInputSchema.safeParse({ steps: [{ key: "a", event: "x" }] }).success).toBe(
      false,
    );
    expect(validateFunnelAnalysisSpec({ metricId: "m1", steps: spec.steps }).success).toBe(true);
  });
});

describe("retention executor (3.14.12)", () => {
  // Controlled dataset (monthly grain, independently verified):
  // Jan cohort: u1 (Jan,Feb,Apr — returning after a Mar gap),
  // u2 (Jan,Feb), u3 (Jan only). Feb cohort: u4 (Feb,Mar), u5 (Feb).
  const act = (subjectId: string, month: string) => ({
    timestamp: `${month}-15T00:00:00.000Z`,
    event: "active",
    subjectId,
  });
  const rows = [
    act("u1", "2026-01"),
    act("u1", "2026-02"),
    act("u1", "2026-04"),
    act("u2", "2026-01"),
    act("u2", "2026-02"),
    act("u3", "2026-01"),
    act("u4", "2026-02"),
    act("u4", "2026-03"),
    act("u5", "2026-02"),
  ];
  const base = {
    subjectDimension: "subject",
    eventDimension: "event",
    maxPeriods: 12,
    grain: "MONTH" as const,
  };

  it("classic: exact-period rates, cohort entry, returning users", async () => {
    const { executeRetention } = await import("./analytics.js");
    const result = executeRetention(rows, { ...base, mode: "CLASSIC" as const });
    expect(result.subjectCount).toBe(5);
    expect(result.cohortCount).toBe(2);
    const jan = result.cohorts[0]!;
    expect(jan.cohortStart).toBe("2026-01-01T00:00:00.000Z");
    expect(jan.size).toBe(3);
    expect(jan.cells.map((c) => c.retained)).toEqual([3, 2, 0, 1]);
    expect(jan.cells.map((c) => c.rate)).toEqual([1, 0.6666666667, 0, 0.3333333333]);
    expect(jan.cells.every((c) => c.complete)).toBe(true);
    const feb = result.cohorts[1]!;
    expect(feb.size).toBe(2);
    expect(feb.cells.map((c) => c.retained)).toEqual([2, 1, 0]);
  });

  it("rolling: cumulative-from-period rates differ from classic", async () => {
    const { executeRetention } = await import("./analytics.js");
    const result = executeRetention(rows, { ...base, mode: "ROLLING" as const });
    const jan = result.cohorts[0]!;
    expect(jan.cells.map((c) => c.retained)).toEqual([3, 2, 1, 1]);
    expect(jan.cells.map((c) => c.rate)).toEqual([1, 0.6666666667, 0.3333333333, 0.3333333333]);
  });

  it("incomplete trailing periods are flagged with null rate", async () => {
    const { executeRetention } = await import("./analytics.js");
    const result = executeRetention(rows, {
      ...base,
      mode: "CLASSIC" as const,
      to: "2026-06-15T00:00:00.000Z",
    });
    const jan = result.cohorts[0]!;
    const jun = jan.cells[jan.cells.length - 1]!;
    expect(jun.periodStart).toBe("2026-06-01T00:00:00.000Z");
    expect(jun.complete).toBe(false);
    expect(jun.rate).toBeNull();
    expect(jan.cells[jan.cells.length - 2]!.complete).toBe(false);
  });

  it("cohortEvent gates entry to subjects with that first event", async () => {
    const { executeRetention } = await import("./analytics.js");
    const mixed = [
      { timestamp: "2026-01-15T00:00:00.000Z", event: "visited", subjectId: "u9" },
      { timestamp: "2026-03-15T00:00:00.000Z", event: "signed_up", subjectId: "u9" },
      { timestamp: "2026-04-15T00:00:00.000Z", event: "active", subjectId: "u9" },
    ];
    const result = executeRetention(mixed, {
      ...base,
      mode: "CLASSIC" as const,
      cohortEvent: "signed_up",
    });
    expect(result.subjectCount).toBe(1);
    expect(result.cohorts[0]!.cohortStart).toBe("2026-03-01T00:00:00.000Z");
    expect(result.cohorts[0]!.cells.map((c) => c.retained)).toEqual([1, 1]);
  });

  it("spec validation: strict shape, mode enum", async () => {
    const { retentionQueryInputSchema, validateRetentionAnalysisSpec } =
      await import("./analytics.js");
    expect(retentionQueryInputSchema.safeParse({ mode: "CLASSIC" }).success).toBe(true);
    expect(retentionQueryInputSchema.safeParse({ mode: "WEEKLY" }).success).toBe(false);
    expect(retentionQueryInputSchema.safeParse({ grain: "MONTH", extra: 1 }).success).toBe(false);
    expect(validateRetentionAnalysisSpec({ metricId: "m1", mode: "ROLLING" }).success).toBe(true);
  });
});

describe("feature adoption executor (3.14.13)", () => {
  // Controlled dataset (independently verified): u1..u6 eligible
  // (signed_up); u7 uses search but never signed up.
  // search: u1(Jan+Feb), u2(Jan), u3(Feb) + excluded u7(Jan).
  // export: u1(Jan) only.
  const ev = (subjectId: string, event: string, feature: string, day: string) => ({
    timestamp: `${day}T00:00:00.000Z`,
    event,
    subjectId,
    feature,
  });
  const rows = [
    ...["u1", "u2", "u3", "u4", "u5", "u6"].map((s) => ev(s, "signed_up", "", "2026-01-05")),
    ev("u1", "used", "search", "2026-01-10"),
    ev("u1", "used", "search", "2026-02-10"),
    ev("u2", "used", "search", "2026-01-12"),
    ev("u3", "used", "search", "2026-02-12"),
    ev("u7", "used", "search", "2026-01-12"),
    ev("u1", "used", "export", "2026-01-20"),
  ];
  const spec = {
    featureDimension: "feature",
    subjectDimension: "subject",
    eventDimension: "event",
    eligibleEvent: "signed_up",
    lowAdoptionThreshold: 0.2,
    grain: "MONTH" as const,
  };

  it("adoption rates use the eligible population only", async () => {
    const { executeFeatureAdoption } = await import("./analytics.js");
    const result = executeFeatureAdoption(rows, spec);
    expect(result.eligibleCount).toBe(6);
    expect(result.subjectCount).toBe(7);
    const search = result.features.find((f) => f.feature === "search")!;
    expect(search.uniqueUsers).toBe(3);
    expect(search.eventCount).toBe(4);
    expect(search.adoptionRate).toBe(0.5);
    expect(search.frequencyPerUser).toBe(1.3333333333);
    expect(search.repeatRate).toBe(0.3333333333);
    expect(search.lowAdoption).toBe(false);
    expect(search.trend).toEqual([
      { periodStart: "2026-01-01T00:00:00.000Z", uniqueUsers: 2 },
      { periodStart: "2026-02-01T00:00:00.000Z", uniqueUsers: 2 },
    ]);
    const exportF = result.features.find((f) => f.feature === "export")!;
    expect(exportF.uniqueUsers).toBe(1);
    expect(exportF.adoptionRate).toBe(0.1666666667);
    expect(exportF.repeatRate).toBe(0);
    expect(exportF.lowAdoption).toBe(true);
  });

  it("without eligibleEvent every observed subject is eligible", async () => {
    const { executeFeatureAdoption } = await import("./analytics.js");
    const { eligibleEvent: _drop, ...rest } = spec;
    const result = executeFeatureAdoption(rows, rest);
    expect(result.eligibleCount).toBe(7);
    const search = result.features.find((f) => f.feature === "search")!;
    expect(search.uniqueUsers).toBe(4);
    expect(search.adoptionRate).toBe(0.5714285714);
  });

  it("feature filter + linkage echo + strict spec", async () => {
    const { executeFeatureAdoption, validateFeatureAdoptionAnalysisSpec } =
      await import("./analytics.js");
    const result = executeFeatureAdoption(rows, {
      ...spec,
      feature: "export",
      canonicalFeatureId: "ent-feature-1",
      launchedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(result.features.map((f) => f.feature)).toEqual(["export"]);
    expect(result.canonicalFeatureId).toBe("ent-feature-1");
    expect(result.launchedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(validateFeatureAdoptionAnalysisSpec({ metricId: "m1" }).success).toBe(true);
    expect(
      validateFeatureAdoptionAnalysisSpec({ metricId: "m1", lowAdoptionThreshold: 2 }).success,
    ).toBe(false);
  });
});

describe("segment comparison executor (3.14.14)", () => {
  // Controlled dataset: plan=free {u1,u2}, plan=pro {u3};
  // u4 appears in both groups via a second plan value (overlap).
  const row = (periodStart: string, value: number, dimensions: Record<string, string>) => ({
    periodStart,
    periodEnd: periodStart,
    value,
    dimensions,
  });
  const rows = [
    row("2026-01-05T00:00:00.000Z", 10, { plan: "free", subject: "u1" }),
    row("2026-01-06T00:00:00.000Z", 20, { plan: "free", subject: "u2" }),
    row("2026-01-07T00:00:00.000Z", 5, { plan: "pro", subject: "u3" }),
    row("2026-01-08T00:00:00.000Z", 1, { plan: "free", subject: "u4" }),
    row("2026-01-09T00:00:00.000Z", 2, { plan: "pro", subject: "u4" }),
    // Previous DAY window (2026-01-04) for period comparison.
    row("2026-01-04T00:00:00.000Z", 15, { plan: "free", subject: "u1" }),
    row("2026-01-04T00:00:00.000Z", 10, { plan: "free", subject: "u2" }),
  ];
  const target = {
    aggregation: "SUM" as const,
    missingDataBehavior: "EXCLUDE" as const,
    timeGrain: "DAY" as const,
  };

  it("dimension groups with privacy-floor suppression + overlap warning", async () => {
    const { executeSegmentComparison } = await import("./analytics.js");
    const result = executeSegmentComparison(target, rows, {
      segmentBy: "plan",
      population: "DIMENSION",
      subjectDimension: "subject",
      minGroupSize: 2,
      compareWithPreviousPeriod: false,
      from: "2026-01-05T00:00:00.000Z",
      to: "2026-01-09T00:00:00.000Z",
    });
    const free = result.groups.find((g) => g.segment === "free")!;
    expect(free.subjectCount).toBe(3);
    expect(free.value).toBe(31);
    expect(free.suppressed).toBe(false);
    const pro = result.groups.find((g) => g.segment === "pro")!;
    expect(pro.subjectCount).toBe(2);
    expect(pro.value).toBe(7);
    expect(result.overlapSubjects).toBe(1);
    expect(result.warnings.some((w) => w.includes("more than one group"))).toBe(true);
    expect(result.totalSubjects).toBe(4);
  });

  it("groups below minGroupSize are suppressed with value withheld", async () => {
    const { executeSegmentComparison } = await import("./analytics.js");
    const result = executeSegmentComparison(target, rows, {
      segmentBy: "plan",
      population: "DIMENSION",
      subjectDimension: "subject",
      minGroupSize: 3,
      compareWithPreviousPeriod: false,
    });
    const pro = result.groups.find((g) => g.segment === "pro")!;
    expect(pro.suppressed).toBe(true);
    expect(pro.value).toBeNull();
    expect(result.warnings.some((w) => w.includes("suppressed"))).toBe(true);
  });

  it("previous-period comparison uses equal-length preceding window", async () => {
    const { executeSegmentComparison } = await import("./analytics.js");
    const result = executeSegmentComparison(target, rows, {
      segmentBy: "plan",
      population: "DIMENSION",
      subjectDimension: "subject",
      minGroupSize: 1,
      compareWithPreviousPeriod: true,
      from: "2026-01-05T00:00:00.000Z",
      to: "2026-01-05T00:00:00.000Z",
    });
    const free = result.groups.find((g) => g.segment === "free")!;
    // Current window: only u1 on Jan 5 (value 10). Previous day
    // (Jan 4): u1 15 + u2 10 = 25. delta = (10-25)/25 = -60%.
    expect(free.value).toBe(10);
    expect(free.previousValue).toBe(25);
    expect(free.deltaPct).toBe(-60);
  });

  it("new-vs-returning derives from first activity before window", async () => {
    const { executeSegmentComparison } = await import("./analytics.js");
    const result = executeSegmentComparison(target, rows, {
      population: "NEW_VS_RETURNING",
      subjectDimension: "subject",
      minGroupSize: 1,
      compareWithPreviousPeriod: false,
      from: "2026-01-05T00:00:00.000Z",
    });
    const returning = result.groups.find((g) => g.segment === "RETURNING")!;
    // u1/u2 active Jan 4 (before window) → RETURNING with their
    // in-window rows (u1 10). u3/u4 first seen in-window → NEW.
    expect(returning.subjectCount).toBe(2);
    expect(returning.value).toBe(30);
    const fresh = result.groups.find((g) => g.segment === "NEW")!;
    expect(fresh.subjectCount).toBe(2);
  });

  it("spec validation: DIMENSION requires segmentBy; saved segment CRUD shape", async () => {
    const { segmentComparisonQueryInputSchema, segmentDefinitionSchema } =
      await import("./analytics.js");
    expect(segmentComparisonQueryInputSchema.safeParse({ population: "DIMENSION" }).success).toBe(
      false,
    );
    expect(
      segmentComparisonQueryInputSchema.safeParse({ population: "NEW_VS_RETURNING" }).success,
    ).toBe(true);
    expect(segmentDefinitionSchema.safeParse({ filters: [] }).success).toBe(true);
    expect(
      segmentDefinitionSchema.safeParse({ filters: [{ dimension: "Plan", values: ["free"] }] })
        .success,
    ).toBe(false);
  });
});

describe("experiments (3.14.15)", () => {
  it("lifecycle transitions are forward-only with archive escape", async () => {
    const { canTransitionExperiment, analyticsExperimentStatusSchema } =
      await import("./analytics.js");
    expect(analyticsExperimentStatusSchema.options).toEqual([
      "DRAFT",
      "PLANNED",
      "RUNNING",
      "COMPLETED",
      "ANALYZED",
      "REVIEWED",
      "ARCHIVED",
    ]);
    expect(canTransitionExperiment("DRAFT", "PLANNED")).toBe(true);
    expect(canTransitionExperiment("DRAFT", "RUNNING")).toBe(false);
    expect(canTransitionExperiment("PLANNED", "RUNNING")).toBe(true);
    expect(canTransitionExperiment("RUNNING", "COMPLETED")).toBe(true);
    expect(canTransitionExperiment("COMPLETED", "ANALYZED")).toBe(true);
    expect(canTransitionExperiment("ANALYZED", "REVIEWED")).toBe(true);
    expect(canTransitionExperiment("REVIEWED", "ARCHIVED")).toBe(true);
    expect(canTransitionExperiment("RUNNING", "PLANNED")).toBe(false);
    expect(canTransitionExperiment("ARCHIVED", "DRAFT")).toBe(false);
  });

  it("create contract: controlKey must be a variant", async () => {
    const { createAnalyticsExperimentInputSchema } = await import("./analytics.js");
    const base = {
      key: "onboarding_v2",
      name: "Onboarding v2",
      hypothesis: "Simplified onboarding lifts activation.",
      variants: [
        { key: "control", name: "Control" },
        { key: "treatment", name: "Treatment" },
      ],
    };
    expect(createAnalyticsExperimentInputSchema.safeParse(base).success).toBe(true);
    expect(
      createAnalyticsExperimentInputSchema.safeParse({ ...base, controlKey: "control" }).success,
    ).toBe(true);
    expect(
      createAnalyticsExperimentInputSchema.safeParse({ ...base, controlKey: "nope" }).success,
    ).toBe(false);
  });

  it("normalQuantile matches known values", async () => {
    const { normalQuantile } = await import("./analytics.js");
    expect(normalQuantile(0.5)).toBeCloseTo(0, 6);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 4);
    expect(normalQuantile(0.8)).toBeCloseTo(0.841621, 4);
    expect(normalQuantile(0.025)).toBeCloseTo(-1.959964, 4);
  });

  it("sample-size planning: 20% baseline, +3pts effect → ~2940 per group", async () => {
    const { planExperimentSampleSize } = await import("./analytics.js");
    const n = planExperimentSampleSize({ baselineRate: 0.2, minDetectableEffectAbs: 0.03 });
    expect(n).not.toBeNull();
    expect(n!).toBeGreaterThanOrEqual(2930);
    expect(n!).toBeLessThanOrEqual(2950);
    expect(planExperimentSampleSize({ baselineRate: 0.2, minDetectableEffectAbs: 0 })).toBeNull();
    expect(
      planExperimentSampleSize({ baselineRate: 1.2, minDetectableEffectAbs: 0.03 }),
    ).toBeNull();
  });
});

describe("statistics core (3.14.16)", () => {
  it("blueprint example: 20% vs 23% at n=1000 is inconclusive, not a win", async () => {
    const { evaluateProportionExperiment } = await import("./analytics.js");
    const ev = evaluateProportionExperiment({
      control: { successes: 200, n: 1000 },
      treatment: { successes: 230, n: 1000 },
      controlVariantKey: "control",
      treatmentVariantKey: "treatment",
    });
    expect(ev.controlRate).toBe(0.2);
    expect(ev.treatmentRate).toBe(0.23);
    expect(ev.absDifference).toBeCloseTo(0.03, 6);
    expect(ev.relativeLift).toBeCloseTo(0.15, 6);
    // 95% CI must straddle zero: percentages alone prove nothing.
    expect(ev.ciLower).toBeLessThan(0);
    expect(ev.ciUpper).toBeGreaterThan(0);
    expect(ev.verdict).toBe("INCONCLUSIVE");
    expect(ev.pValue).toBeGreaterThan(0.09);
    expect(ev.pValue).toBeLessThan(0.12);
    expect(ev.effectSizeH).toBeGreaterThan(0.06);
    expect(ev.effectSizeH).toBeLessThan(0.09);
  });

  it("clear effect: 20% vs 30% at n=1000 is POSITIVE and significant", async () => {
    const { evaluateProportionExperiment } = await import("./analytics.js");
    const ev = evaluateProportionExperiment({
      control: { successes: 200, n: 1000 },
      treatment: { successes: 300, n: 1000 },
      controlVariantKey: "control",
      treatmentVariantKey: "treatment",
      minimumPracticalEffectAbs: 0.05,
    });
    expect(ev.verdict).toBe("POSITIVE");
    expect(ev.statisticallySignificant).toBe(true);
    expect(ev.pValue).toBeLessThan(0.001);
    expect(ev.practicallyImportant).toBe(true);
    expect(ev.ciLower).toBeGreaterThan(0.05);
  });

  it("significant but below practical threshold warns", async () => {
    const { evaluateProportionExperiment } = await import("./analytics.js");
    const ev = evaluateProportionExperiment({
      control: { successes: 2000, n: 10000 },
      treatment: { successes: 2150, n: 10000 },
      controlVariantKey: "control",
      treatmentVariantKey: "treatment",
      minimumPracticalEffectAbs: 0.05,
    });
    expect(ev.verdict).toBe("POSITIVE");
    expect(ev.practicallyImportant).toBe(false);
    expect(ev.warnings.some((w) => w.includes("practical importance"))).toBe(true);
  });

  it("small samples and repeated looks produce warnings", async () => {
    const { evaluateProportionExperiment } = await import("./analytics.js");
    const ev = evaluateProportionExperiment({
      control: { successes: 4, n: 20 },
      treatment: { successes: 9, n: 20 },
      controlVariantKey: "control",
      treatmentVariantKey: "treatment",
      priorLooks: 3,
      randomizationConfirmed: false,
    });
    expect(ev.warnings.some((w) => w.includes("Small sample"))).toBe(true);
    expect(ev.warnings.some((w) => w.includes("Repeated significance testing"))).toBe(true);
    expect(ev.warnings.some((w) => w.includes("Randomization is not confirmed"))).toBe(true);
  });

  it("Welch means: known fixture t and p ranges", async () => {
    const { differenceInMeans } = await import("./analytics.js");
    const r = differenceInMeans({ mean1: 10, sd1: 2, n1: 20, mean2: 12, sd2: 2, n2: 20 });
    expect(r.diff).toBe(2);
    expect(r.tStatistic).toBeCloseTo(3.1623, 3);
    expect(r.pValue).toBeGreaterThan(0.002);
    expect(r.pValue).toBeLessThan(0.005);
    expect(r.cohensD).toBeCloseTo(1, 6);
    expect(r.ciLower).toBeGreaterThan(0);
  });

  it("bootstrap CI is seeded-deterministic and straddles zero for 20/23", async () => {
    const { bootstrapProportionDifferenceCi } = await import("./analytics.js");
    const input = {
      controlSuccesses: 200,
      controlN: 1000,
      treatmentSuccesses: 230,
      treatmentN: 1000,
      seed: 7,
    };
    const a = bootstrapProportionDifferenceCi(input);
    const b = bootstrapProportionDifferenceCi(input);
    expect(a).toEqual(b);
    expect(a.lower).toBeLessThan(0);
    expect(a.upper).toBeGreaterThan(0);
  });

  it("power at the planned n is ~0.80; Wilson interval sane", async () => {
    const { powerForProportions, wilsonProportionCi, normalQuantile } =
      await import("./analytics.js");
    const power = powerForProportions({
      baselineRate: 0.2,
      treatmentRate: 0.23,
      nPerGroup: 2940,
    });
    expect(power!).toBeGreaterThan(0.79);
    expect(power!).toBeLessThan(0.82);
    const ci = wilsonProportionCi(200, 1000, normalQuantile(0.975));
    expect(ci.lower).toBeGreaterThan(0.17);
    expect(ci.lower).toBeLessThan(0.19);
    expect(ci.upper).toBeGreaterThan(0.21);
    expect(ci.upper).toBeLessThan(0.24);
  });
});

describe("agent grounding helpers (3.14.17)", () => {
  it("extracts numbers but ignores ISO dates", async () => {
    const { extractAnswerNumbers } = await import("./analytics.js");
    expect(extractAnswerNumbers("On 2026-01-05 value was 42.5 (66.7%).")).toEqual([42.5, 66.7]);
    expect(extractAnswerNumbers("no numbers here")).toEqual([]);
  });

  it("grounding tolerates display rounding, rejects invented numbers", async () => {
    const { answerNumbersGrounded } = await import("./analytics.js");
    expect(answerNumbersGrounded("Adoption was 66.7%", [0.6667, 66.6666667])).toBe(true);
    expect(answerNumbersGrounded("Conversion rose 42%", [0.2, 0.23, 3])).toBe(false);
    expect(answerNumbersGrounded("No numeric claims.", [])).toBe(true);
  });

  it("causal claims are detected; correlational phrasing is not", async () => {
    const { containsCausalClaim } = await import("./analytics.js");
    expect(containsCausalClaim("The release caused the increase.")).toBe(true);
    expect(containsCausalClaim("Due to the redesign, activation rose.")).toBe(true);
    expect(containsCausalClaim("Activation rose in the same period as the release.")).toBe(false);
    expect(containsCausalClaim("The change coincided with higher activation.")).toBe(false);
  });

  it("tool-name enum matches the blueprint surface", async () => {
    const { analyticsToolNameSchema, executeAnalyticsToolInputSchema } =
      await import("./analytics.js");
    expect(analyticsToolNameSchema.options).toHaveLength(11);
    expect(
      executeAnalyticsToolInputSchema.safeParse({ tool: "analytics.query_metric", arguments: {} })
        .success,
    ).toBe(true);
    expect(
      executeAnalyticsToolInputSchema.safeParse({ tool: "analytics.drop_table", arguments: {} })
        .success,
    ).toBe(false);
  });
});

describe("outcome classifier (3.14.18)", () => {
  it("pending when no current data; not measurable without baseline or target", async () => {
    const { classifyOutcome } = await import("./analytics.js");
    expect(
      classifyOutcome({
        baselineValue: 10,
        currentValue: null,
        hasCurrentData: false,
        desiredDirection: "INCREASE",
      }),
    ).toBe("MEASUREMENT_PENDING");
    expect(
      classifyOutcome({
        baselineValue: null,
        currentValue: 5,
        hasCurrentData: true,
        desiredDirection: "INCREASE",
      }),
    ).toBe("NOT_MEASURABLE");
  });

  it("explicit target wins; opposite baseline movement is MIXED", async () => {
    const { classifyOutcome } = await import("./analytics.js");
    expect(
      classifyOutcome({
        baselineValue: 10,
        currentValue: 20,
        hasCurrentData: true,
        desiredDirection: "INCREASE",
        targetValue: 15,
      }),
    ).toBe("TARGET_ACHIEVED");
    expect(
      classifyOutcome({
        baselineValue: 10,
        currentValue: 12,
        hasCurrentData: true,
        desiredDirection: "INCREASE",
        targetValue: 15,
      }),
    ).toBe("TARGET_NOT_ACHIEVED");
    expect(
      classifyOutcome({
        baselineValue: 20,
        currentValue: 16,
        hasCurrentData: true,
        desiredDirection: "DECREASE",
        targetValue: 18,
      }),
    ).toBe("TARGET_ACHIEVED");
    expect(
      classifyOutcome({
        baselineValue: 20,
        currentValue: 16,
        hasCurrentData: true,
        desiredDirection: "DECREASE",
        targetValue: 10,
      }),
    ).toBe("TARGET_NOT_ACHIEVED");
  });

  it("baseline-only movement maps to SUCCEEDED/FAILED/INCONCLUSIVE by direction", async () => {
    const { classifyOutcome } = await import("./analytics.js");
    expect(
      classifyOutcome({
        baselineValue: 10,
        currentValue: 12,
        hasCurrentData: true,
        desiredDirection: "INCREASE",
      }),
    ).toBe("SUCCEEDED");
    expect(
      classifyOutcome({
        baselineValue: 10,
        currentValue: 9,
        hasCurrentData: true,
        desiredDirection: "INCREASE",
      }),
    ).toBe("FAILED");
    expect(
      classifyOutcome({
        baselineValue: 10,
        currentValue: 10,
        hasCurrentData: true,
        desiredDirection: "DECREASE",
      }),
    ).toBe("INCONCLUSIVE");
    expect(
      classifyOutcome({
        baselineValue: 100,
        currentValue: 90,
        hasCurrentData: true,
        desiredDirection: "INCREASE",
        targetDeltaPct: 5,
      }),
    ).toBe("TARGET_NOT_ACHIEVED");
  });
});

describe("learning review due (3.14.19)", () => {
  it("due only when past reviewDueAt and not archived", async () => {
    const { isLearningReviewDue } = await import("./analytics.js");
    const now = "2026-02-01T00:00:00.000Z";
    expect(
      isLearningReviewDue({ reviewDueAt: "2026-01-15T00:00:00.000Z", status: "ACTIVE" }, now),
    ).toBe(true);
    expect(
      isLearningReviewDue({ reviewDueAt: "2026-03-15T00:00:00.000Z", status: "DRAFT" }, now),
    ).toBe(false);
    expect(
      isLearningReviewDue({ reviewDueAt: "2026-01-15T00:00:00.000Z", status: "ARCHIVED" }, now),
    ).toBe(false);
    expect(isLearningReviewDue({ reviewDueAt: null, status: "ACTIVE" }, now)).toBe(false);
  });

  it("learning status enum includes DRAFT approval state", async () => {
    const { learningStatusSchema, learningDtoSchema } = await import("./analytics.js");
    expect(learningStatusSchema.options).toEqual(["DRAFT", "ACTIVE", "ARCHIVED"]);
    expect(
      learningDtoSchema.safeParse({
        id: "x1",
        projectId: "p1",
        title: "t",
        conclusion: "c",
        evidenceEntityIds: [],
        decisionEntityId: null,
        metricEntityId: null,
        nextAction: null,
        ownerId: null,
        hypothesis: null,
        expectedOutcome: null,
        observedResult: null,
        interpretation: null,
        limitations: null,
        confidence: null,
        reviewerId: null,
        reviewDueAt: null,
        outcomeReviewId: null,
        experimentId: null,
        status: "DRAFT", // (unique anchor line)
        createdById: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }).success,
    ).toBe(true);
  });
});

describe("alert evaluation (3.14.20 deterministic rules)", () => {
  const points = [
    { periodStart: "2026-01-05T00:00:00.000Z", value: 10 },
    { periodStart: "2026-01-06T00:00:00.000Z", value: 30 },
  ];
  const base = { points, missingPeriodCount: 0, freshness: "FRESH" as const, agePeriods: 1 };

  it("GT triggers on latest breach with a stable dedup key", () => {
    const out = evaluateAlertRule({
      rule: { id: "r1", operator: "GT", threshold: 25, windowDays: 7, title: "Spike" },
      ...base,
    });
    expect(out.triggered).toBe(true);
    expect(out.observedValue).toBe(30);
    expect(out.dedupKey).toBe("r1:GT:2026-01-06T00:00:00.000Z");
  });

  it("LT does not trigger on the same series", () => {
    const out = evaluateAlertRule({
      rule: { id: "r1", operator: "LT", threshold: 25, windowDays: 7, title: "Dip" },
      ...base,
    });
    expect(out.triggered).toBe(false);
  });

  it("PCT_CHANGE measures latest vs prior mean (10 -> 30 = +200%)", () => {
    const out = evaluateAlertRule({
      rule: { id: "r1", operator: "PCT_CHANGE", threshold: 50, windowDays: 7, title: "Surge" },
      ...base,
    });
    expect(out.triggered).toBe(true);
    expect(out.observedValue).toBe(200);
  });

  it("MOVING_AVERAGE deviation uses the trailing window", () => {
    const out = evaluateAlertRule({
      rule: {
        id: "r1",
        operator: "MOVING_AVERAGE",
        threshold: 10,
        windowDays: 2,
        title: "Deviation",
      },
      ...base,
    });
    expect(out.observedValue).toBe(50);
    expect(out.triggered).toBe(true);
  });

  it("MISSING_DATA and STALE_DATA consume quality signals", () => {
    const missing = evaluateAlertRule({
      rule: { id: "r1", operator: "MISSING_DATA", threshold: 0, windowDays: 7, title: "Gaps" },
      points: [],
      missingPeriodCount: 3,
      freshness: "FRESH",
      agePeriods: 0,
    });
    expect(missing.triggered).toBe(true);
    expect(missing.observedValue).toBe(3);
    const stale = evaluateAlertRule({
      rule: { id: "r1", operator: "STALE_DATA", threshold: 0, windowDays: 7, title: "Stale" },
      points: [],
      missingPeriodCount: 0,
      freshness: "STALE",
      agePeriods: 5,
    });
    expect(stale.triggered).toBe(true);
    expect(stale.observedValue).toBe(5);
  });
});

describe("analytics report contracts (3.14.21)", () => {
  it("parses a report draft request and rejects unknown keys", async () => {
    const { createAnalyticsReportInputSchema, analyticsReportArtifactDtoSchema } =
      await import("./analytics.js");
    expect(
      createAnalyticsReportInputSchema.parse({ kind: "INVESTIGATION_TASK", sourceEntityId: "e1" })
        .kind,
    ).toBe("INVESTIGATION_TASK");
    expect(
      createAnalyticsReportInputSchema.safeParse({
        kind: "INVESTIGATION_TASK",
        sourceEntityId: "e1",
        sendExternally: true,
      }).success,
    ).toBe(false);
    expect(
      analyticsReportArtifactDtoSchema.parse({
        kind: "OUTCOME_REVIEW",
        artifactType: "DOCUMENT",
        artifactId: "a1",
        title: "Outcome review",
        sourceKind: "OUTCOME_REVIEW",
        sourceEntityId: "o1",
        lineage: ["outcome_review:o1"],
        status: "DRAFT",
      }).status,
    ).toBe("DRAFT");
  });
});

describe("collaboration contracts (3.14.22)", () => {
  it("bookmark + notebook inputs parse and reject unknown keys", async () => {
    const {
      createAnalyticsBookmarkInputSchema,
      createNotebookEntryInputSchema,
      outcomeTimelineEventDtoSchema,
    } = await import("./analytics.js");
    expect(
      createAnalyticsBookmarkInputSchema.parse({ targetType: "ANALYSIS", targetId: "a1" })
        .targetType,
    ).toBe("ANALYSIS");
    expect(
      createAnalyticsBookmarkInputSchema.safeParse({
        targetType: "ANALYSIS",
        targetId: "a1",
        pinned: true,
      }).success,
    ).toBe(false);
    expect(
      createNotebookEntryInputSchema.parse({ question: "Why did activation rise?" }).question,
    ).toContain("activation");
    expect(
      outcomeTimelineEventDtoSchema.parse({
        kind: "DECISION",
        id: "d1",
        at: "2026-01-01T00:00:00.000Z",
        title: "Simplify onboarding",
        detail: "Decision recorded.",
      }).kind,
    ).toBe("DECISION");
  });

  it("comment target types include analytics ANALYSIS/DASHBOARD", async () => {
    const { commentTargetTypeSchema } = await import("./collaboration.js");
    expect(commentTargetTypeSchema.options).toContain("ANALYSIS");
    expect(commentTargetTypeSchema.options).toContain("DASHBOARD");
  });
});

describe("executor performance budgets (3.14.23)", () => {
  it("funnel over 10k events completes within the 5s blueprint budget", async () => {
    const { executeFunnel } = await import("./analytics.js");
    const rows = [];
    for (let i = 0; i < 10_000; i++) {
      const subject = `u${i % 2500}`;
      const step = i % 3;
      const event = ["account_created", "workspace_configured", "first_customer"][step]!;
      rows.push({
        timestamp: `2026-01-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00.000Z`,
        event,
        subjectId: subject,
        weight: 1,
      });
    }
    const started = Date.now();
    const result = executeFunnel(rows, {
      steps: [
        { key: "created", event: "account_created" },
        { key: "configured", event: "workspace_configured" },
        { key: "customer", event: "first_customer" },
      ],
      countingMode: "UNIQUE_SUBJECT",
      conversionWindowDays: 30,
      subjectDimension: "subject",
      eventDimension: "event",
    });
    const elapsed = Date.now() - started;
    expect(result.enteredCount).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(5_000);
  });

  it("metric query over 100k rows completes within the 5s blueprint budget", async () => {
    const { executeMetricQuery } = await import("./analytics.js");
    const rows = [];
    for (let i = 0; i < 100_000; i++) {
      rows.push({
        periodStart: `2026-01-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00.000Z`,
        periodEnd: `2026-01-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00.000Z`,
        value: 1,
        dimensions: { plan: i % 2 === 0 ? "pro" : "free" },
      });
    }
    const started = Date.now();
    const result = executeMetricQuery(
      { aggregation: "SUM", missingDataBehavior: "EXCLUDE", timeGrain: "DAY" },
      rows,
      { metricId: "m-perf", segmentBy: "plan" },
    );
    const elapsed = Date.now() - started;
    expect(result.rowCount).toBe(100_000);
    expect(result.segments).toHaveLength(2);
    expect(elapsed).toBeLessThan(5_000);
  });
});
