import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import {
  metricAggregationSchema,
  metricCategorySchema,
  metricMissingDataSchema,
  metricSourceKindSchema,
  metricTimeGrainSchema,
  type MetricAggregation,
  type MetricCategory,
  type MetricMissingData,
  type MetricTimeGrain,
} from "./product-brain.js";

/**
 * Stage 3.14.1/3.14.2: Product Analytics contracts. Canonical
 * metric definitions live on METRIC ProductEntity rows (payload
 * extended additively in product-brain.ts); measurements,
 * versions, sources, analyses, experiments, outcome reviews,
 * learnings, and alerts are analytics side tables server-side.
 * Later waves (3.14.3+) build the studio, import/connector
 * ingestion, calculation/query engines, and intelligence on
 * these contracts without breaking their shapes.
 */

export {
  metricAggregationSchema,
  metricCategorySchema,
  metricMissingDataSchema,
  metricSourceKindSchema,
  metricTimeGrainSchema,
};
export type {
  MetricAggregation,
  MetricCategory,
  MetricMissingData,
  MetricSourceKind,
  MetricTimeGrain,
} from "./product-brain.js";

const shortText = (max: number) => z.string().trim().min(1).max(max);
const longText = z.string().trim().min(1).max(4000);
const metricKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]*$/, "metric key must be a lowercase snake_case slug")
  .max(64);

// ── Metric definitions ─────────────────────────────────────────

export const createMetricInputSchema = z
  .object({
    key: metricKeySchema,
    name: shortText(200),
    description: longText.optional(),
    definition: longText,
    category: metricCategorySchema.optional(),
    numeratorDefinition: longText.optional(),
    denominatorDefinition: longText.optional(),
    aggregation: metricAggregationSchema.optional(),
    timeGrain: metricTimeGrainSchema.default("DAY"),
    timezone: shortText(64).optional(),
    populationDefinition: longText.optional(),
    missingDataBehavior: metricMissingDataSchema.default("EXCLUDE"),
    sourceKind: metricSourceKindSchema.default("MANUAL"),
    unit: shortText(64).optional(),
    baseline: z.number().finite().optional(),
    target: z.number().finite().optional(),
    dependsOnMetricIds: z.array(idSchema).max(20).optional(),
    ownerId: idSchema.nullable().optional(),
  })
  .strict();
export type CreateMetricInput = z.infer<typeof createMetricInputSchema>;

export const updateMetricInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    name: shortText(200).optional(),
    description: longText.optional(),
    definition: longText.optional(),
    category: metricCategorySchema.nullable().optional(),
    numeratorDefinition: longText.nullable().optional(),
    denominatorDefinition: longText.nullable().optional(),
    aggregation: metricAggregationSchema.nullable().optional(),
    timeGrain: metricTimeGrainSchema.optional(),
    timezone: shortText(64).nullable().optional(),
    populationDefinition: longText.nullable().optional(),
    missingDataBehavior: metricMissingDataSchema.optional(),
    sourceKind: metricSourceKindSchema.nullable().optional(),
    unit: shortText(64).nullable().optional(),
    baseline: z.number().finite().nullable().optional(),
    target: z.number().finite().nullable().optional(),
    dependsOnMetricIds: z.array(idSchema).max(20).optional(),
    ownerId: idSchema.nullable().optional(),
  })
  .strict();
export type UpdateMetricInput = z.infer<typeof updateMetricInputSchema>;

export const metricDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    key: metricKeySchema.nullable(),
    name: shortText(200),
    description: longText.nullable(),
    definition: longText,
    category: metricCategorySchema.nullable(),
    numeratorDefinition: longText.nullable(),
    denominatorDefinition: longText.nullable(),
    aggregation: metricAggregationSchema.nullable(),
    timeGrain: metricTimeGrainSchema,
    timezone: shortText(64).nullable(),
    populationDefinition: longText.nullable(),
    missingDataBehavior: metricMissingDataSchema,
    sourceKind: metricSourceKindSchema,
    unit: shortText(64).nullable(),
    baseline: z.number().finite().nullable(),
    target: z.number().finite().nullable(),
    dependsOnMetricIds: z.array(idSchema),
    ownerId: idSchema.nullable(),
    definitionVersion: z.number().int().min(1),
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type MetricDto = z.infer<typeof metricDtoSchema>;

export const metricVersionDtoSchema = z
  .object({
    id: idSchema,
    metricId: idSchema,
    version: z.number().int().min(1),
    definition: z
      .object({
        definition: longText,
        numeratorDefinition: longText.nullable(),
        denominatorDefinition: longText.nullable(),
        aggregation: metricAggregationSchema.nullable(),
        timeGrain: metricTimeGrainSchema.nullable(),
        timezone: shortText(64).nullable(),
        populationDefinition: longText.nullable(),
        missingDataBehavior: metricMissingDataSchema.nullable(),
      })
      .strict(),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type MetricVersionDto = z.infer<typeof metricVersionDtoSchema>;

// ── Measurements ───────────────────────────────────────────────

export const measurementSourceSchema = z.enum(["MANUAL", "IMPORT", "CONNECTOR", "COMPUTED"]);
export type MeasurementSource = z.infer<typeof measurementSourceSchema>;

export const recordMeasurementInputSchema = z
  .object({
    periodStart: timestampSchema,
    periodEnd: timestampSchema.optional(),
    value: z.number().finite(),
    numerator: z.number().finite().optional(),
    denominator: z.number().finite().optional(),
    dimensions: z
      .record(z.string(), z.string().max(200))
      .refine((r) => Object.keys(r).length <= 8, {
        message: "at most 8 dimensions allowed",
      }),
  })
  .strict();
export type RecordMeasurementInput = z.infer<typeof recordMeasurementInputSchema>;

export const measurementDtoSchema = z
  .object({
    id: idSchema,
    metricId: idSchema,
    projectId: idSchema,
    periodStart: timestampSchema,
    periodEnd: timestampSchema,
    timeGrain: metricTimeGrainSchema,
    value: z.number().finite(),
    numerator: z.number().finite().nullable(),
    denominator: z.number().finite().nullable(),
    dimensions: z.record(z.string(), z.string()),
    source: measurementSourceSchema,
    dataSourceId: idSchema.nullable(),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type MeasurementDto = z.infer<typeof measurementDtoSchema>;

export const measurementListQuerySchema = z
  .object({
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
  })
  .strict();
export type MeasurementListQuery = z.infer<typeof measurementListQuerySchema>;

// ── Data sources & imports ─────────────────────────────────────

export const analyticsDataSourceKindSchema = z.enum([
  "MANUAL",
  "CSV_IMPORT",
  "POSTHOG",
  "MIXPANEL",
  "AMPLITUDE",
  "GA4",
  "CLARITY",
]);
export type AnalyticsDataSourceKind = z.infer<typeof analyticsDataSourceKindSchema>;

export const analyticsConnectorConfigSchema = z
  .object({
    host: shortText(300).optional(),
    projectRef: shortText(200).optional(),
    /** Name of the env var holding the credential — never the secret itself. */
    credentialEnvRef: shortText(100).optional(),
  })
  .strict();
export type AnalyticsConnectorConfig = z.infer<typeof analyticsConnectorConfigSchema>;

export const createDataSourceInputSchema = z
  .object({
    kind: analyticsDataSourceKindSchema,
    name: shortText(200),
    config: analyticsConnectorConfigSchema.optional(),
  })
  .strict();
export type CreateDataSourceInput = z.infer<typeof createDataSourceInputSchema>;

export const dataSourceStatusSchema = z.enum(["ACTIVE", "DISABLED"]);
export type DataSourceStatus = z.infer<typeof dataSourceStatusSchema>;

export const dataSourceDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    kind: analyticsDataSourceKindSchema,
    name: shortText(200),
    status: dataSourceStatusSchema,
    config: analyticsConnectorConfigSchema,
    lastSyncAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type DataSourceDto = z.infer<typeof dataSourceDtoSchema>;

export const dataImportStatusSchema = z.enum(["PENDING", "COMPLETED", "FAILED"]);
export type DataImportStatus = z.infer<typeof dataImportStatusSchema>;

export const dataImportDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    dataSourceId: idSchema.nullable(),
    format: z.enum(["CSV", "JSON", "MANUAL_SYNC"]),
    status: dataImportStatusSchema,
    rowCount: z.number().int().min(0),
    acceptedCount: z.number().int().min(0),
    rejectedCount: z.number().int().min(0),
    error: z.string().max(2000).nullable(),
    contentHash: z.string().max(128).nullable(),
    schemaVersion: z.number().int().min(1),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    completedAt: timestampSchema.nullable(),
  })
  .strict();
export type DataImportDto = z.infer<typeof dataImportDtoSchema>;

// ── Saved analyses ─────────────────────────────────────────────

export const analysisKindSchema = z.enum([
  "QUERY",
  "FUNNEL",
  "RETENTION",
  "ENGAGEMENT",
  "COMPARISON",
  "EXPERIMENT",
  "OUTCOME",
]);
export type AnalysisKind = z.infer<typeof analysisKindSchema>;

export const createAnalysisInputSchema = z
  .object({
    title: shortText(200),
    kind: analysisKindSchema,
    spec: z.record(z.string(), z.unknown()),
  })
  .strict();
export type CreateAnalysisInput = z.infer<typeof createAnalysisInputSchema>;

export const analysisDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    title: shortText(200),
    kind: analysisKindSchema,
    spec: z.record(z.string(), z.unknown()),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type AnalysisDto = z.infer<typeof analysisDtoSchema>;

// ── Experiments ────────────────────────────────────────────────

export const experimentVariantSchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]*$/, "variant key must be a lowercase snake_case slug")
      .max(64),
    name: shortText(200),
    description: longText.optional(),
  })
  .strict();
export type ExperimentVariant = z.infer<typeof experimentVariantSchema>;

export const analyticsExperimentStatusSchema = z.enum([
  "DRAFT",
  "PLANNED",
  "RUNNING",
  "COMPLETED",
  "ANALYZED",
  "REVIEWED",
  "ARCHIVED",
]);
export type AnalyticsExperimentStatus = z.infer<typeof analyticsExperimentStatusSchema>;

/** 3.14.15 lifecycle: forward-only transitions (archive from
 * any non-terminal state). Predefined hypothesis, metrics and
 * analysis plan are frozen once an experiment leaves DRAFT —
 * there is intentionally no generic update endpoint. */
export const EXPERIMENT_TRANSITIONS: Record<
  AnalyticsExperimentStatus,
  AnalyticsExperimentStatus[]
> = {
  DRAFT: ["PLANNED", "ARCHIVED"],
  PLANNED: ["RUNNING", "DRAFT", "ARCHIVED"],
  RUNNING: ["COMPLETED", "ARCHIVED"],
  COMPLETED: ["ANALYZED", "ARCHIVED"],
  ANALYZED: ["REVIEWED", "ARCHIVED"],
  REVIEWED: ["ARCHIVED"],
  ARCHIVED: [],
};

export function canTransitionExperiment(
  from: AnalyticsExperimentStatus,
  to: AnalyticsExperimentStatus,
): boolean {
  return EXPERIMENT_TRANSITIONS[from].includes(to);
}

export const experimentAssignmentMethodSchema = z.enum([
  "RANDOM_USER",
  "RANDOM_ACCOUNT",
  "MANUAL",
  "OTHER",
]);
export type ExperimentAssignmentMethod = z.infer<typeof experimentAssignmentMethodSchema>;

export const createAnalyticsExperimentInputSchema = z
  .object({
    key: metricKeySchema,
    name: shortText(200),
    hypothesis: longText,
    metricId: idSchema.optional(),
    variants: z.array(experimentVariantSchema).min(2).max(10),
    startsAt: timestampSchema.optional(),
    endsAt: timestampSchema.optional(),
    targetPopulation: longText.optional(),
    controlKey: shortText(64).optional(),
    primaryMetricId: idSchema.optional(),
    guardrailMetricIds: z.array(idSchema).max(8).optional(),
    assignmentMethod: experimentAssignmentMethodSchema.optional(),
    plannedSampleSize: z.number().int().min(1).max(100_000_000).optional(),
    successCriteria: longText.optional(),
    decisionEntityId: idSchema.optional(),
  })
  .strict()
  .refine((v) => !v.controlKey || v.variants.some((variant) => variant.key === v.controlKey), {
    message: "controlKey must be one of the variants",
    path: ["controlKey"],
  });
export type CreateAnalyticsExperimentInput = z.infer<typeof createAnalyticsExperimentInputSchema>;

export const experimentDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    key: metricKeySchema,
    name: shortText(200),
    hypothesis: longText,
    metricId: idSchema.nullable(),
    status: analyticsExperimentStatusSchema,
    variants: z.array(experimentVariantSchema),
    startsAt: timestampSchema.nullable(),
    endsAt: timestampSchema.nullable(),
    targetPopulation: longText.nullable(),
    controlKey: shortText(64).nullable(),
    primaryMetricId: idSchema.nullable(),
    guardrailMetricIds: z.array(idSchema),
    assignmentMethod: experimentAssignmentMethodSchema.nullable(),
    plannedSampleSize: z.number().int().min(1).max(100_000_000).nullable(),
    successCriteria: longText.nullable(),
    decisionEntityId: idSchema.nullable(),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type ExperimentDto = z.infer<typeof experimentDtoSchema>;

export const transitionExperimentInputSchema = z
  .object({
    toStatus: analyticsExperimentStatusSchema,
    expectedStatus: analyticsExperimentStatusSchema,
  })
  .strict();
export type TransitionExperimentInput = z.infer<typeof transitionExperimentInputSchema>;

export const createExperimentResultInputSchema = z
  .object({
    variantKey: shortText(64),
    metricId: idSchema.optional(),
    sampleSize: z.number().int().min(0).max(1_000_000_000),
    numerator: z.number().finite().min(0).optional(),
    denominator: z.number().finite().min(0).optional(),
    value: z.number().finite(),
  })
  .strict();
export type CreateExperimentResultInput = z.infer<typeof createExperimentResultInputSchema>;

/** Acklam's rational approximation of the inverse normal CDF —
 * deterministic, dependency-free; shared by sample-size
 * planning (3.14.15) and statistics (3.14.16). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) return Number.NaN;
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2,
    -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1,
    -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734,
    4.374664141464968, 2.938163982698783,
  ];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  let q: number;
  let r: number;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
      ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
    );
  }
  if (p > phigh) {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return (
      -(((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
      ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
    );
  }
  q = p - 0.5;
  r = q * q;
  return (
    ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
    (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1)
  );
}

export interface SampleSizePlanInput {
  baselineRate: number;
  minDetectableEffectAbs: number;
  alpha?: number;
  power?: number;
}

/** Per-group sample size for a two-proportion comparison
 * (normal approximation): n = (zα/2 + zβ)² · (p₁q₁ + p₂q₂) / δ². */
export function planExperimentSampleSize(input: SampleSizePlanInput): number | null {
  const p1 = input.baselineRate;
  const delta = input.minDetectableEffectAbs;
  const alpha = input.alpha ?? 0.05;
  const power = input.power ?? 0.8;
  const p2 = p1 + delta;
  if (
    !(p1 > 0 && p1 < 1) ||
    !(delta > 0) ||
    !(p2 > 0 && p2 < 1) ||
    !(alpha > 0 && alpha < 0.5) ||
    !(power > 0.5 && power < 1)
  ) {
    return null;
  }
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zBeta = normalQuantile(power);
  const numerator = (zAlpha + zBeta) ** 2 * (p1 * (1 - p1) + p2 * (1 - p2));
  return Math.ceil(numerator / delta ** 2);
}

export const experimentResultDtoSchema = z
  .object({
    id: idSchema,
    experimentId: idSchema,
    variantKey: shortText(64),
    metricId: idSchema.nullable(),
    sampleSize: z.number().int().min(0),
    numerator: z.number().finite().nullable(),
    denominator: z.number().finite().nullable(),
    value: z.number().finite(),
    stats: z.record(z.string(), z.unknown()).nullable(),
    computedAt: timestampSchema,
  })
  .strict();
export type ExperimentResultDto = z.infer<typeof experimentResultDtoSchema>;

// ── Outcome reviews (Decision-to-Outcome) ──────────────────────

export const outcomeVerdictSchema = z.enum([
  "SUCCEEDED",
  "FAILED",
  "INCONCLUSIVE",
  "MIXED",
  "TARGET_ACHIEVED",
  "TARGET_NOT_ACHIEVED",
  "NOT_MEASURABLE",
  "MEASUREMENT_PENDING",
]);
export type OutcomeVerdict = z.infer<typeof outcomeVerdictSchema>;

export const outcomeDesiredDirectionSchema = z.enum(["INCREASE", "DECREASE"]);
export type OutcomeDesiredDirection = z.infer<typeof outcomeDesiredDirectionSchema>;

export const createOutcomeReviewInputSchema = z
  .object({
    decisionEntityId: idSchema,
    metricId: idSchema,
    baselinePeriodStart: timestampSchema,
    baselinePeriodEnd: timestampSchema,
    currentPeriodStart: timestampSchema,
    currentPeriodEnd: timestampSchema,
    successCriteria: longText.optional(),
    desiredDirection: outcomeDesiredDirectionSchema.default("INCREASE"),
    targetValue: z.number().finite().optional(),
    targetDeltaPct: z.number().finite().optional(),
  })
  .strict();
export type CreateOutcomeReviewInput = z.infer<typeof createOutcomeReviewInputSchema>;

/**
 * 3.14.18 outcome classification (pure). Explicit targets win;
 * baseline-only movement is reported as movement in the
 * desired direction, never as proof the decision caused it.
 * MIXED: target met while the baseline comparison moved the
 * opposite way.
 */
export function classifyOutcome(input: {
  baselineValue: number | null;
  currentValue: number | null;
  hasCurrentData: boolean;
  desiredDirection: OutcomeDesiredDirection;
  targetValue?: number | null;
  targetDeltaPct?: number | null;
}): OutcomeVerdict {
  if (!input.hasCurrentData || input.currentValue === null) return "MEASUREMENT_PENDING";
  const dir = input.desiredDirection === "INCREASE" ? 1 : -1;
  const baseline = input.baselineValue;
  const current = input.currentValue;
  const movedDesired = baseline === null ? null : dir * (current - baseline) > 0;
  if (input.targetValue !== undefined && input.targetValue !== null) {
    const met = dir * (current - input.targetValue) >= 0;
    if (met && movedDesired === false) return "MIXED";
    return met ? "TARGET_ACHIEVED" : "TARGET_NOT_ACHIEVED";
  }
  if (input.targetDeltaPct !== undefined && input.targetDeltaPct !== null) {
    if (baseline === null || baseline === 0) return "NOT_MEASURABLE";
    const deltaPct = ((current - baseline) / Math.abs(baseline)) * 100;
    const met = dir * deltaPct >= input.targetDeltaPct;
    if (met && movedDesired === false) return "MIXED";
    return met ? "TARGET_ACHIEVED" : "TARGET_NOT_ACHIEVED";
  }
  if (baseline === null) return "NOT_MEASURABLE";
  if (current === baseline) return "INCONCLUSIVE";
  return movedDesired ? "SUCCEEDED" : "FAILED";
}

export const outcomeAnalysisSpecSchema = createOutcomeReviewInputSchema;
export type OutcomeAnalysisSpec = CreateOutcomeReviewInput;

export function validateOutcomeAnalysisSpec(
  spec: unknown,
): { success: true; data: OutcomeAnalysisSpec } | { success: false; issues: string[] } {
  const parsed = outcomeAnalysisSpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

export const outcomeReviewDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    decisionEntityId: idSchema,
    metricId: idSchema,
    baselineValue: z.number().finite().nullable(),
    currentValue: z.number().finite().nullable(),
    deltaPct: z.number().finite().nullable(),
    verdict: outcomeVerdictSchema.nullable(),
    summary: longText.nullable(),
    desiredDirection: outcomeDesiredDirectionSchema.nullable(),
    targetValue: z.number().finite().nullable(),
    targetDeltaPct: z.number().finite().nullable(),
    limitations: z.array(shortText(300)),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type OutcomeReviewDto = z.infer<typeof outcomeReviewDtoSchema>;

// ── Product learnings ──────────────────────────────────────────

export const learningConfidenceSchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type LearningConfidence = z.infer<typeof learningConfidenceSchema>;

export const learningStatusSchema = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]);
export type LearningStatus = z.infer<typeof learningStatusSchema>;

export const createLearningInputSchema = z
  .object({
    title: shortText(200),
    conclusion: longText,
    evidenceEntityIds: z.array(idSchema).max(20).optional(),
    decisionEntityId: idSchema.optional(),
    metricEntityId: idSchema.optional(),
    nextAction: longText.optional(),
    ownerId: idSchema.optional(),
    hypothesis: longText.optional(),
    expectedOutcome: longText.optional(),
    observedResult: longText.optional(),
    interpretation: longText.optional(),
    limitations: longText.optional(),
    confidence: learningConfidenceSchema.optional(),
    reviewerId: idSchema.optional(),
    reviewDueAt: timestampSchema.optional(),
    outcomeReviewId: idSchema.optional(),
    experimentId: idSchema.optional(),
  })
  .strict();
export type CreateLearningInput = z.infer<typeof createLearningInputSchema>;

export const learningDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    title: shortText(200),
    conclusion: longText,
    evidenceEntityIds: z.array(idSchema),
    decisionEntityId: idSchema.nullable(),
    metricEntityId: idSchema.nullable(),
    nextAction: longText.nullable(),
    ownerId: idSchema.nullable(),
    hypothesis: longText.nullable(),
    expectedOutcome: longText.nullable(),
    observedResult: longText.nullable(),
    interpretation: longText.nullable(),
    limitations: longText.nullable(),
    confidence: learningConfidenceSchema.nullable(),
    reviewerId: idSchema.nullable(),
    reviewDueAt: timestampSchema.nullable(),
    outcomeReviewId: idSchema.nullable(),
    experimentId: idSchema.nullable(),
    status: learningStatusSchema,
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type LearningDto = z.infer<typeof learningDtoSchema>;

/** Review reminder predicate (pure): due when reviewDueAt is
 * at/before `now` and the learning is not archived. */
export function isLearningReviewDue(
  learning: { reviewDueAt: string | null; status: LearningStatus },
  nowIso: string,
): boolean {
  if (learning.status === "ARCHIVED" || !learning.reviewDueAt) return false;
  return new Date(learning.reviewDueAt).getTime() <= new Date(nowIso).getTime();
}

// ── Alert rules ────────────────────────────────────────────────

export const alertOperatorSchema = z.enum([
  "GT",
  "LT",
  "GTE",
  "LTE",
  "PCT_CHANGE",
  "MOVING_AVERAGE",
  "MISSING_DATA",
  "STALE_DATA",
]);
export type AlertOperator = z.infer<typeof alertOperatorSchema>;

export const createAlertRuleInputSchema = z
  .object({
    metricId: idSchema,
    title: shortText(200),
    operator: alertOperatorSchema,
    threshold: z.number().finite(),
    windowDays: z.number().int().min(1).max(366),
    cooldownHours: z.number().int().min(0).max(8760).optional(),
  })
  .strict();
export type CreateAlertRuleInput = z.infer<typeof createAlertRuleInputSchema>;

export const alertRuleDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    metricId: idSchema,
    title: shortText(200),
    operator: alertOperatorSchema,
    threshold: z.number().finite(),
    windowDays: z.number().int().min(1).max(366),
    status: dataSourceStatusSchema,
    lastTriggeredAt: timestampSchema.nullable(),
    cooldownHours: z.number().int().min(0).max(8760),
    createdAt: timestampSchema,
  })
  .strict();
export type AlertRuleDto = z.infer<typeof alertRuleDtoSchema>;

export const alertEventDtoSchema = z
  .object({
    id: idSchema,
    alertRuleId: idSchema,
    projectId: idSchema,
    metricId: idSchema,
    operator: alertOperatorSchema,
    threshold: z.number().finite(),
    observedValue: z.number().finite().nullable(),
    dedupKey: shortText(200),
    summary: longText,
    acknowledgedAt: timestampSchema.nullable(),
    acknowledgedById: idSchema.nullable(),
    triggeredAt: timestampSchema,
  })
  .strict();
export type AlertEventDto = z.infer<typeof alertEventDtoSchema>;

export const evaluateAlertRuleInputSchema = z
  .object({
    now: timestampSchema.optional(),
  })
  .strict();
export type EvaluateAlertRuleInput = z.infer<typeof evaluateAlertRuleInputSchema>;

export const alertEvaluationResultSchema = z
  .object({
    alertRuleId: idSchema,
    triggered: z.boolean(),
    deduped: z.boolean(),
    observedValue: z.number().finite().nullable(),
    summary: longText,
    event: alertEventDtoSchema.nullable(),
  })
  .strict();
export type AlertEvaluationResult = z.infer<typeof alertEvaluationResultSchema>;

export interface AlertSeriesPoint {
  periodStart: string;
  value: number | null;
}

export interface AlertEvaluationOutcome {
  triggered: boolean;
  observedValue: number | null;
  summary: string;
  dedupKey: string;
}

/**
 * 3.14.20 deterministic alert evaluation (blueprint: start
 * with deterministic rules; sophisticated anomaly detection
 * only after measuring false positives). Operators:
 * GT/LT/GTE/LTE compare the latest value to threshold;
 * PCT_CHANGE compares latest to the mean of prior points
 * (percent, signed — trigger at/above threshold);
 * MOVING_AVERAGE triggers when |deviation %| vs the trailing
 * windowDays mean reaches threshold; MISSING_DATA/STALE_DATA
 * consume data-quality signals. The dedup key pins
 * rule+operator+latest period so re-evaluation is idempotent.
 */
export function evaluateAlertRule(input: {
  rule: {
    id: string;
    operator: AlertOperator;
    threshold: number;
    windowDays: number;
    title: string;
  };
  points: AlertSeriesPoint[];
  missingPeriodCount: number;
  freshness: "FRESH" | "STALE" | "EMPTY";
  agePeriods: number | null;
}): AlertEvaluationOutcome {
  const { rule } = input;
  const usable = input.points.filter((p) => p.value !== null && Number.isFinite(p.value));
  const latest = usable[usable.length - 1] ?? null;
  const latestKey = latest?.periodStart ?? "none";
  const dedupKey = `${rule.id}:${rule.operator}:${latestKey}`;
  const done = (
    triggered: boolean,
    observedValue: number | null,
    summary: string,
  ): AlertEvaluationOutcome => ({
    triggered,
    observedValue,
    summary,
    dedupKey,
  });

  switch (rule.operator) {
    case "GT":
    case "LT":
    case "GTE":
    case "LTE": {
      if (!latest || latest.value === null) {
        return done(false, null, `${rule.title}: no data points to evaluate.`);
      }
      const v = latest!.value!;
      const hit =
        rule.operator === "GT"
          ? v > rule.threshold
          : rule.operator === "LT"
            ? v < rule.threshold
            : rule.operator === "GTE"
              ? v >= rule.threshold
              : v <= rule.threshold;
      return done(
        hit,
        v,
        `${rule.title}: latest value ${v} ${hit ? "breaches" : "is within"} ${rule.operator} ${rule.threshold}.`,
      );
    }
    case "PCT_CHANGE": {
      if (usable.length < 2) return done(false, null, `${rule.title}: needs at least two points.`);
      const prior = usable.slice(0, -1);
      const mean = prior.reduce((s, p) => s + p.value!, 0) / prior.length;
      if (mean === 0)
        return done(false, null, `${rule.title}: prior mean is zero; pct change undefined.`);
      const pct = ((latest!.value! - mean) / Math.abs(mean)) * 100;
      return done(
        pct >= rule.threshold,
        round10(pct),
        `${rule.title}: pct change ${round10(pct)}% vs threshold ${rule.threshold}%.`,
      );
    }
    case "MOVING_AVERAGE": {
      if (!latest) return done(false, null, `${rule.title}: no data points to evaluate.`);
      const trailing = usable.slice(-rule.windowDays);
      const mean = trailing.reduce((s, p) => s + p.value!, 0) / trailing.length;
      if (mean === 0) return done(false, null, `${rule.title}: moving average is zero.`);
      const deviation = ((latest.value! - mean) / Math.abs(mean)) * 100;
      return done(
        Math.abs(deviation) >= rule.threshold,
        round10(deviation),
        `${rule.title}: deviation ${round10(deviation)}% from ${trailing.length}-point moving average (threshold ${rule.threshold}%).`,
      );
    }
    case "MISSING_DATA":
      return done(
        input.missingPeriodCount > 0,
        input.missingPeriodCount,
        `${rule.title}: ${input.missingPeriodCount} missing period(s) detected.`,
      );
    case "STALE_DATA":
      return done(
        input.freshness !== "FRESH",
        input.agePeriods,
        `${rule.title}: data freshness is ${input.freshness} (age ${input.agePeriods ?? "—"} periods).`,
      );
  }
}

// ── Definition engine (3.14.4): templates, completeness, cycles ──

export const metricTemplateSchema = z
  .object({
    id: metricKeySchema,
    category: metricCategorySchema,
    name: shortText(200),
    keySuggestion: metricKeySchema,
    definition: longText,
    numeratorDefinition: longText.optional(),
    denominatorDefinition: longText.optional(),
    populationDefinition: longText.optional(),
    aggregation: metricAggregationSchema.optional(),
    timeGrain: metricTimeGrainSchema.optional(),
    unit: shortText(64).optional(),
  })
  .strict();
export type MetricTemplate = z.infer<typeof metricTemplateSchema>;

export const METRIC_TEMPLATES: MetricTemplate[] = [
  {
    id: "acquisition_signups",
    category: "ACQUISITION",
    name: "New signups",
    keySuggestion: "new_signups",
    definition: "Count of new workspace signups created in the period.",
    populationDefinition: "All workspaces created in the period.",
    aggregation: "COUNT",
    timeGrain: "DAY",
  },
  {
    id: "activation_rate",
    category: "ACTIVATION",
    name: "Activation rate",
    keySuggestion: "activation_rate",
    definition:
      "Share of eligible new accounts that complete the activation event within the activation window (×100).",
    numeratorDefinition: "Eligible new accounts completing the activation event in the window.",
    denominatorDefinition: "Eligible new accounts created in the period.",
    populationDefinition: "New accounts excluding staff/test accounts and bots.",
    aggregation: "RATIO",
    timeGrain: "WEEK",
    unit: "percent",
  },
  {
    id: "engagement_weekly_active",
    category: "ENGAGEMENT",
    name: "Weekly active users",
    keySuggestion: "weekly_active_users",
    definition: "Distinct users with at least one qualifying session in the trailing 7 days.",
    populationDefinition: "All registered users excluding staff/test accounts.",
    aggregation: "COUNT",
    timeGrain: "WEEK",
  },
  {
    id: "retention_rate",
    category: "RETENTION",
    name: "Period retention rate",
    keySuggestion: "retention_rate",
    definition:
      "Share of users active in the previous period who are also active in this period (×100).",
    numeratorDefinition: "Users active in both the previous and current period.",
    denominatorDefinition: "Users active in the previous period.",
    populationDefinition: "Users who were active at least once in the previous period.",
    aggregation: "RATIO",
    timeGrain: "MONTH",
    unit: "percent",
  },
  {
    id: "conversion_rate",
    category: "CONVERSION",
    name: "Trial-to-paid conversion",
    keySuggestion: "trial_to_paid_rate",
    definition: "Share of trials started in the period that convert to a paid plan (×100).",
    numeratorDefinition: "Trials started in the period that converted to paid.",
    denominatorDefinition: "Trials started in the period.",
    populationDefinition: "Self-serve trials excluding staff/test accounts.",
    aggregation: "RATIO",
    timeGrain: "MONTH",
    unit: "percent",
  },
  {
    id: "revenue_mrr",
    category: "REVENUE",
    name: "Monthly recurring revenue",
    keySuggestion: "mrr",
    definition: "Sum of active subscription revenue recognized in the period.",
    populationDefinition: "Active paid subscriptions at period end.",
    aggregation: "SUM",
    timeGrain: "MONTH",
    unit: "currency",
  },
  {
    id: "churn_rate",
    category: "CHURN",
    name: "Churn rate",
    keySuggestion: "churn_rate",
    definition:
      "Share of subscriptions active at period start that cancel before period end (×100).",
    numeratorDefinition: "Subscriptions cancelled during the period.",
    denominatorDefinition: "Subscriptions active at period start.",
    populationDefinition: "Paid subscriptions active at period start.",
    aggregation: "RATIO",
    timeGrain: "MONTH",
    unit: "percent",
  },
  {
    id: "feature_adoption",
    category: "FEATURE_ADOPTION",
    name: "Feature adoption rate",
    keySuggestion: "feature_adoption_rate",
    definition:
      "Share of eligible workspaces using the feature at least once in the period (×100).",
    numeratorDefinition: "Eligible workspaces using the feature in the period.",
    denominatorDefinition: "Workspaces eligible for the feature in the period.",
    populationDefinition: "Workspaces on plans that include the feature.",
    aggregation: "RATIO",
    timeGrain: "WEEK",
    unit: "percent",
  },
  {
    id: "satisfaction_score",
    category: "SATISFACTION",
    name: "Satisfaction score",
    keySuggestion: "satisfaction_score",
    definition: "Average satisfaction survey score collected in the period.",
    populationDefinition: "Survey respondents in the period; excludes staff responses.",
    aggregation: "AVERAGE",
    timeGrain: "MONTH",
    unit: "score",
  },
  {
    id: "operational_error_rate",
    category: "OPERATIONAL",
    name: "Error rate",
    keySuggestion: "error_rate",
    definition: "Share of requests returning a 5xx error in the period (×100).",
    numeratorDefinition: "Requests returning a 5xx response.",
    denominatorDefinition: "All requests received in the period.",
    populationDefinition: "Production API requests excluding health checks.",
    aggregation: "RATIO",
    timeGrain: "DAY",
    unit: "percent",
  },
];

/** Instantiate a template into a create-metric input (estimates only — review before saving). */
export function instantiateMetricTemplate(templateId: string): CreateMetricInput | null {
  const template = METRIC_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return null;
  const parsed = createMetricInputSchema.safeParse({
    key: template.keySuggestion,
    name: template.name,
    definition: template.definition,
    category: template.category,
    numeratorDefinition: template.numeratorDefinition,
    denominatorDefinition: template.denominatorDefinition,
    populationDefinition: template.populationDefinition,
    aggregation: template.aggregation,
    timeGrain: template.timeGrain ?? "DAY",
    unit: template.unit,
  });
  return parsed.success ? parsed.data : null;
}

export interface MetricDefinitionShape {
  definition: string;
  category: MetricCategory | null;
  numeratorDefinition: string | null;
  denominatorDefinition: string | null;
  aggregation: MetricAggregation | null;
  timezone: string | null;
  populationDefinition: string | null;
  unit: string | null;
}

export interface MetricDefinitionCompleteness {
  score: number;
  complete: boolean;
  missing: string[];
  warnings: string[];
}

/**
 * Pure completeness evaluation (3.14.4 acceptance: same definition
 * ⇒ same report; feeds the deterministic calculation gate in 3.14.8).
 */
export function evaluateMetricDefinitionCompleteness(
  shape: MetricDefinitionShape,
): MetricDefinitionCompleteness {
  const checks: Array<[string, boolean]> = [
    ["definition", shape.definition.trim().length >= 10],
    ["category", shape.category !== null],
    ["aggregation", shape.aggregation !== null],
    [
      "calculation",
      shape.aggregation === "RATIO"
        ? Boolean(shape.numeratorDefinition?.trim()) && Boolean(shape.denominatorDefinition?.trim())
        : shape.definition.trim().length >= 10,
    ],
    ["population", Boolean(shape.populationDefinition?.trim())],
    ["timezone", Boolean(shape.timezone?.trim())],
    ["unit", Boolean(shape.unit?.trim())],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name);
  const warnings: string[] = [];
  if (shape.aggregation === "RATIO") {
    if (!shape.numeratorDefinition?.trim())
      warnings.push("RATIO metric has no numerator definition.");
    if (!shape.denominatorDefinition?.trim())
      warnings.push("RATIO metric has no denominator definition.");
  } else if (shape.aggregation && shape.denominatorDefinition?.trim()) {
    warnings.push("Denominator definition is set but aggregation is not RATIO.");
  }
  if (shape.aggregation === "PCT_CHANGE") {
    warnings.push("PCT_CHANGE compares against the previous period by construction.");
  }
  return {
    score: Math.round((100 * (checks.length - missing.length)) / checks.length),
    complete: missing.length === 0,
    missing,
    warnings,
  };
}

/** Depth-first cycle search over a metric dependency graph; returns the cycle path or null. */
export function findMetricDependencyCycle(
  edges: Array<{ id: string; dependsOnMetricIds: string[] }>,
): string[] | null {
  const graph = new Map(edges.map((e) => [e.id, e.dependsOnMetricIds]));
  const state = new Map<string, "visiting" | "done">();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    state.set(id, "visiting");
    stack.push(id);
    for (const dep of graph.get(id) ?? []) {
      if (!graph.has(dep)) continue;
      if (state.get(dep) === "visiting") {
        return [...stack.slice(stack.indexOf(dep)), dep];
      }
      if (!state.has(dep)) {
        const found = visit(dep);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, "done");
    return null;
  };
  for (const edge of edges) {
    if (!state.has(edge.id)) {
      const found = visit(edge.id);
      if (found) return found;
    }
  }
  return null;
}

export const metricDefinitionReportSchema = z
  .object({
    metricId: idSchema,
    score: z.number().int().min(0).max(100),
    complete: z.boolean(),
    missing: z.array(z.string().max(64)),
    warnings: z.array(z.string().max(300)),
    unknownDependencyIds: z.array(idSchema),
    dependencyCycle: z.array(idSchema).nullable(),
  })
  .strict();
export type MetricDefinitionReport = z.infer<typeof metricDefinitionReportSchema>;

// ── Data import (3.14.5): pure CSV/JSON measurement parser ──────

export const IMPORT_SCHEMA_VERSION = 1;
export const MAX_IMPORT_ROWS = 10_000;
export const MAX_IMPORT_CONTENT_CHARS = 1_000_000;

export interface RawImportRow {
  periodStart: string;
  periodEnd?: string;
  value: number;
  numerator?: number;
  denominator?: number;
  dimensions: Record<string, string>;
}

export interface ImportRowRejection {
  row: number;
  reason: string;
}

export interface ImportParseResult {
  accepted: RawImportRow[];
  rejected: ImportRowRejection[];
  rowCount: number;
}

function normalizeImportRow(
  raw: {
    periodStart?: unknown;
    periodEnd?: unknown;
    value?: unknown;
    numerator?: unknown;
    denominator?: unknown;
    dimensions?: Record<string, unknown>;
  },
  rowNumber: number,
  rejected: ImportRowRejection[],
): RawImportRow | null {
  const reject = (reason: string): null => {
    rejected.push({ row: rowNumber, reason });
    return null;
  };
  const startRaw = raw.periodStart;
  if (typeof startRaw !== "string" || startRaw.trim() === "") {
    return reject("Missing period_start timestamp.");
  }
  const start = new Date(startRaw.trim());
  if (Number.isNaN(start.getTime())) {
    return reject(`Invalid period_start timestamp: ${startRaw}.`);
  }
  let end: Date | undefined;
  if (raw.periodEnd !== undefined && raw.periodEnd !== null && raw.periodEnd !== "") {
    if (typeof raw.periodEnd !== "string")
      return reject("period_end must be an ISO timestamp string.");
    end = new Date(raw.periodEnd.trim());
    if (Number.isNaN(end.getTime()))
      return reject(`Invalid period_end timestamp: ${raw.periodEnd}.`);
    if (end <= start) return reject("period_end must be after period_start.");
  }
  const value = typeof raw.value === "number" ? raw.value : Number(raw.value);
  if (raw.value === undefined || raw.value === "" || !Number.isFinite(value)) {
    return reject("value must be a finite number.");
  }
  const optionalNumber = (v: unknown, _name: string): number | undefined | "invalid" => {
    if (v === undefined || v === null || v === "") return undefined;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : "invalid";
  };
  const numerator = optionalNumber(raw.numerator, "numerator");
  if (numerator === "invalid") return reject("numerator must be a finite number.");
  const denominator = optionalNumber(raw.denominator, "denominator");
  if (denominator === "invalid") return reject("denominator must be a finite number.");

  const dimensions: Record<string, string> = {};
  for (const [key, dimValue] of Object.entries(raw.dimensions ?? {})) {
    if (dimValue === undefined || dimValue === null || dimValue === "") continue;
    if (
      typeof dimValue !== "string" &&
      typeof dimValue !== "number" &&
      typeof dimValue !== "boolean"
    ) {
      return reject(`Dimension "${key}" must be a scalar value.`);
    }
    dimensions[key] = String(dimValue);
  }
  if (Object.keys(dimensions).length > 8) {
    return reject("At most 8 dimensions allowed per row.");
  }
  for (const [key, dimValue] of Object.entries(dimensions)) {
    if (dimValue.length > 200) return reject(`Dimension "${key}" exceeds 200 characters.`);
  }

  return {
    periodStart: start.toISOString(),
    ...(end ? { periodEnd: end.toISOString() } : {}),
    value,
    ...(numerator !== undefined ? { numerator } : {}),
    ...(denominator !== undefined ? { denominator } : {}),
    dimensions,
  };
}

function dedupeImportRows(
  accepted: Array<{ row: RawImportRow; rowNumber: number }>,
  rejected: ImportRowRejection[],
): RawImportRow[] {
  const seen = new Set<string>();
  const kept: RawImportRow[] = [];
  for (const { row, rowNumber } of accepted) {
    const dims = Object.entries(row.dimensions)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(",");
    const key = `${row.periodStart}|${row.periodEnd ?? ""}|${dims}`;
    if (seen.has(key)) {
      rejected.push({ row: rowNumber, reason: "Duplicate row (same period and dimensions)." });
    } else {
      seen.add(key);
      kept.push(row);
    }
  }
  return kept;
}

/**
 * Pure CSV parser: header row required with `period_start` and
 * `value` columns; optional `period_end`, `numerator`,
 * `denominator`; any `dim_<name>` column becomes a dimension.
 * Quoted commas inside cells are not supported (documented
 * limitation — use JSON for values containing commas).
 */
export function parseMeasurementCsv(content: string): ImportParseResult {
  const rejected: ImportRowRejection[] = [];
  const lines = content.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) {
    return { accepted: [], rejected: [{ row: 0, reason: "Empty CSV content." }], rowCount: 0 };
  }
  const header = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
  const required = ["period_start", "value"];
  for (const column of required) {
    if (!header.includes(column)) {
      return {
        accepted: [],
        rejected: [{ row: 1, reason: `Missing required column: ${column}.` }],
        rowCount: Math.max(0, lines.length - 1),
      };
    }
  }
  const dataLines = lines.slice(1);
  if (dataLines.length > MAX_IMPORT_ROWS) {
    rejected.push({ row: 0, reason: `Import exceeds maximum of ${MAX_IMPORT_ROWS} rows.` });
  }
  const accepted: Array<{ row: RawImportRow; rowNumber: number }> = [];
  dataLines.slice(0, MAX_IMPORT_ROWS).forEach((line, index) => {
    const rowNumber = index + 2;
    const cells = line.split(",");
    const get = (name: string): string | undefined => {
      const i = header.indexOf(name);
      return i >= 0 ? cells[i]?.trim() : undefined;
    };
    const dimensions: Record<string, unknown> = {};
    header.forEach((name, i) => {
      if (name.startsWith("dim_") && name.length > 4) {
        dimensions[name.slice(4)] = cells[i]?.trim();
      }
    });
    const normalized = normalizeImportRow(
      {
        periodStart: get("period_start"),
        periodEnd: get("period_end"),
        value: get("value"),
        numerator: get("numerator"),
        denominator: get("denominator"),
        dimensions,
      },
      rowNumber,
      rejected,
    );
    if (normalized) accepted.push({ row: normalized, rowNumber });
  });
  return {
    accepted: dedupeImportRows(accepted, rejected),
    rejected,
    rowCount: dataLines.length,
  };
}

/** Pure JSON parser: array of row objects (snake_case or camelCase keys). */
export function parseMeasurementJson(content: string): ImportParseResult {
  const rejected: ImportRowRejection[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    return {
      accepted: [],
      rejected: [
        { row: 0, reason: `Invalid JSON: ${err instanceof Error ? err.message : "parse error"}.` },
      ],
      rowCount: 0,
    };
  }
  if (!Array.isArray(parsed)) {
    return {
      accepted: [],
      rejected: [{ row: 0, reason: "JSON content must be an array of rows." }],
      rowCount: 0,
    };
  }
  if (parsed.length > MAX_IMPORT_ROWS) {
    rejected.push({ row: 0, reason: `Import exceeds maximum of ${MAX_IMPORT_ROWS} rows.` });
  }
  const accepted: Array<{ row: RawImportRow; rowNumber: number }> = [];
  parsed.slice(0, MAX_IMPORT_ROWS).forEach((item, index) => {
    const rowNumber = index + 1;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      rejected.push({ row: rowNumber, reason: "Row must be an object." });
      return;
    }
    const record = item as Record<string, unknown>;
    const dimensionsRaw = record.dimensions;
    const dimensions: Record<string, unknown> =
      dimensionsRaw && typeof dimensionsRaw === "object" && !Array.isArray(dimensionsRaw)
        ? (dimensionsRaw as Record<string, unknown>)
        : {};
    const normalized = normalizeImportRow(
      {
        periodStart: record.period_start ?? record.periodStart,
        periodEnd: record.period_end ?? record.periodEnd,
        value: record.value,
        numerator: record.numerator,
        denominator: record.denominator,
        dimensions,
      },
      rowNumber,
      rejected,
    );
    if (normalized) accepted.push({ row: normalized, rowNumber });
  });
  return { accepted: dedupeImportRows(accepted, rejected), rejected, rowCount: parsed.length };
}

export const importMeasurementsInputSchema = z
  .object({
    format: z.enum(["CSV", "JSON"]),
    content: z.string().max(MAX_IMPORT_CONTENT_CHARS),
    dataSourceId: idSchema.optional(),
    dryRun: z.boolean().default(false),
  })
  .strict();
export type ImportMeasurementsInput = z.infer<typeof importMeasurementsInputSchema>;

export const importRowRejectionSchema = z
  .object({
    row: z.number().int().min(0),
    reason: z.string().max(500),
  })
  .strict();
export type ImportRowRejectionDto = z.infer<typeof importRowRejectionSchema>;

export const measurementImportResultSchema = z
  .object({
    importId: idSchema,
    format: z.enum(["CSV", "JSON"]),
    status: dataImportStatusSchema,
    rowCount: z.number().int().min(0),
    acceptedCount: z.number().int().min(0),
    rejectedCount: z.number().int().min(0),
    rejections: z.array(importRowRejectionSchema).max(100),
    contentHash: z.string().max(128),
    schemaVersion: z.number().int().min(1),
    dryRun: z.boolean(),
    // 3.14.23: true when an identical prior import was replayed
    // without writing duplicate measurements (safe retry).
    deduplicated: z.boolean(),
  })
  .strict();
export type MeasurementImportResult = z.infer<typeof measurementImportResultSchema>;

export const metricExportQuerySchema = z
  .object({
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
    format: z.enum(["csv"]).default("csv"),
  })
  .strict();
export type MetricExportQuery = z.infer<typeof metricExportQuerySchema>;

// ── Connector framework (3.14.6) ────────────────────────────────

export const analyticsConnectionStatusSchema = z.enum([
  "HEALTHY",
  "UNCONFIGURED",
  "UNAUTHORIZED",
  "RATE_LIMITED",
  "UNREACHABLE",
]);
export type AnalyticsConnectionStatus = z.infer<typeof analyticsConnectionStatusSchema>;

export const connectorCapabilitiesSchema = z
  .object({
    kind: analyticsDataSourceKindSchema,
    supportsSync: z.boolean(),
    supportsDiscovery: z.boolean(),
    supportsIncremental: z.boolean(),
  })
  .strict();
export type ConnectorCapabilities = z.infer<typeof connectorCapabilitiesSchema>;

export const datasetDescriptorSchema = z
  .object({
    id: shortText(64),
    name: shortText(200),
    description: longText.nullable(),
  })
  .strict();
export type DatasetDescriptor = z.infer<typeof datasetDescriptorSchema>;

export const connectionValidationDtoSchema = z
  .object({
    dataSourceId: idSchema,
    kind: analyticsDataSourceKindSchema,
    status: analyticsConnectionStatusSchema,
    message: z.string().max(500).nullable(),
    checkedAt: timestampSchema,
  })
  .strict();
export type ConnectionValidationDto = z.infer<typeof connectionValidationDtoSchema>;

export const syncMeasurementsInputSchema = z
  .object({
    dataSourceId: idSchema,
    datasetId: shortText(64).default("events"),
    from: timestampSchema,
    to: timestampSchema,
  })
  .strict()
  .refine((v) => new Date(v.to).getTime() > new Date(v.from).getTime(), {
    message: "to must be after from",
    path: ["to"],
  });
export type SyncMeasurementsInput = z.infer<typeof syncMeasurementsInputSchema>;

export const syncResultDtoSchema = z
  .object({
    importId: idSchema,
    dataSourceId: idSchema,
    fetchedCount: z.number().int().min(0),
    insertedCount: z.number().int().min(0),
    skippedCount: z.number().int().min(0),
    cursor: z.string().max(500).nullable(),
    lastSyncAt: timestampSchema.nullable(),
  })
  .strict();
export type SyncResultDto = z.infer<typeof syncResultDtoSchema>;

// ── Data quality (3.14.7): period math + pure evaluator ─────────

/** Floor a date to its UTC period start for the grain. */
export function periodStartOf(date: Date, grain: MetricTimeGrain): Date {
  const d = new Date(date);
  d.setUTCMinutes(0, 0, 0);
  switch (grain) {
    case "HOUR":
      break;
    case "DAY":
      d.setUTCHours(0);
      break;
    case "WEEK": {
      d.setUTCHours(0);
      const sinceMonday = (d.getUTCDay() + 6) % 7;
      d.setUTCDate(d.getUTCDate() - sinceMonday);
      break;
    }
    case "MONTH":
      d.setUTCHours(0);
      d.setUTCDate(1);
      break;
    case "QUARTER":
      d.setUTCHours(0);
      d.setUTCDate(1);
      d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3);
      break;
  }
  return d;
}

/** Advance a period-start date by n grains (input should be period-aligned). */
export function addGrainPeriods(date: Date, grain: MetricTimeGrain, count: number): Date {
  const d = new Date(date);
  switch (grain) {
    case "HOUR":
      d.setUTCHours(d.getUTCHours() + count);
      break;
    case "DAY":
      d.setUTCDate(d.getUTCDate() + count);
      break;
    case "WEEK":
      d.setUTCDate(d.getUTCDate() + 7 * count);
      break;
    case "MONTH":
      d.setUTCMonth(d.getUTCMonth() + count);
      break;
    case "QUARTER":
      d.setUTCMonth(d.getUTCMonth() + 3 * count);
      break;
  }
  return d;
}

/** Whole periods between two period-aligned dates (b - a). */
export function grainPeriodsBetween(a: Date, b: Date, grain: MetricTimeGrain): number {
  switch (grain) {
    case "HOUR":
      return Math.round((b.getTime() - a.getTime()) / 3_600_000);
    case "DAY":
      return Math.round((b.getTime() - a.getTime()) / 86_400_000);
    case "WEEK":
      return Math.round((b.getTime() - a.getTime()) / (7 * 86_400_000));
    case "MONTH":
      return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
    case "QUARTER":
      return Math.round(
        ((b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())) / 3,
      );
  }
}

export interface QualityMeasurementShape {
  periodStart: string;
  periodEnd: string;
  value: number;
  dimensions: Record<string, string>;
}

export const metricQualityReportSchema = z
  .object({
    metricId: idSchema,
    status: z.enum(["OK", "WARNINGS", "EMPTY"]),
    score: z.number().int().min(0).max(100),
    totalMeasurements: z.number().int().min(0),
    expectedPeriods: z.number().int().min(0),
    presentPeriods: z.number().int().min(0),
    missingPeriodStarts: z.array(timestampSchema),
    largestGapPeriods: z.number().int().min(0),
    duplicateGroups: z.number().int().min(0),
    duplicateRows: z.number().int().min(0),
    invalidValueCount: z.number().int().min(0),
    freshness: z.enum(["FRESH", "STALE", "EMPTY"]),
    agePeriods: z.number().int().min(0).nullable(),
    earliestPeriodStart: timestampSchema.nullable(),
    latestPeriodEnd: timestampSchema.nullable(),
    checkedAt: timestampSchema,
  })
  .strict();
export type MetricQualityReport = z.infer<typeof metricQualityReportSchema>;

export const metricQualityQuerySchema = z
  .object({
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
  })
  .strict();
export type MetricQualityQuery = z.infer<typeof metricQualityQuerySchema>;

// ── Calculation engine (3.14.8): pure deterministic aggregates ──

export const CALCULATION_ENGINE_VERSION = 1;

export interface CalcMeasurementShape {
  periodStart: string;
  periodEnd: string;
  value: number;
  numerator?: number | null;
  denominator?: number | null;
  dimensions: Record<string, string>;
}

export interface CalcOptions {
  aggregation: MetricAggregation;
  missingDataBehavior: MetricMissingData;
}

export interface MetricCalculation {
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  rowCount: number;
  excludedCount: number;
  zeroDenominator: boolean;
  aggregation: MetricAggregation;
  calculationVersion: number;
}

function round10(n: number): number {
  const rounded = Math.round(n * 1e10) / 1e10;
  return rounded === 0 ? 0 : rounded;
}

function finiteRows(rows: CalcMeasurementShape[]): {
  valid: CalcMeasurementShape[];
  excludedCount: number;
} {
  const valid = rows.filter((r) => Number.isFinite(r.value));
  return { valid, excludedCount: rows.length - valid.length };
}

/**
 * Deterministic single-value calculation. Policies:
 * - SUM/COUNT of an empty set are 0; AVERAGE/MIN/MAX/LAST/RATIO/
 *   PCT_CHANGE of an empty set are null.
 * - RATIO prefers explicit numerator/denominator columns
 *   (Σnum/Σden; zero denominator ⇒ null + zeroDenominator).
 *   With no denominator data at all it averages stored values
 *   (metrics that persist precomputed ratios).
 * - PCT_CHANGE compares the last two period totals.
 * - Non-finite values are excluded and counted.
 * Results are rounded to 10 decimal places for reproducibility.
 */
export function calculateMetricValue(
  options: CalcOptions,
  rows: CalcMeasurementShape[],
): MetricCalculation {
  const { valid, excludedCount } = finiteRows(rows);
  const base = {
    numerator: null,
    denominator: null,
    rowCount: valid.length,
    excludedCount,
    zeroDenominator: false,
    aggregation: options.aggregation,
    calculationVersion: CALCULATION_ENGINE_VERSION,
  };
  const done = (
    value: number | null,
    extra: Partial<MetricCalculation> = {},
  ): MetricCalculation => ({
    ...base,
    value: value === null ? null : round10(value),
    ...extra,
  });

  switch (options.aggregation) {
    case "SUM":
      return done(valid.reduce((sum, r) => sum + r.value, 0));
    case "COUNT":
      return done(valid.length);
    case "AVERAGE":
      return done(valid.length ? valid.reduce((s, r) => s + r.value, 0) / valid.length : null);
    case "MIN":
      return done(valid.length ? Math.min(...valid.map((r) => r.value)) : null);
    case "MAX":
      return done(valid.length ? Math.max(...valid.map((r) => r.value)) : null);
    case "LAST": {
      if (!valid.length) return done(null);
      const sorted = [...valid].sort(
        (a, b) => a.periodStart.localeCompare(b.periodStart) || a.value - b.value,
      );
      return done(sorted[sorted.length - 1]!.value);
    }
    case "RATIO": {
      const withDenominator = valid.filter(
        (r) =>
          r.denominator !== null && r.denominator !== undefined && Number.isFinite(r.denominator),
      );
      if (withDenominator.length === 0) {
        return done(valid.length ? valid.reduce((s, r) => s + r.value, 0) / valid.length : null);
      }
      const numSum = withDenominator.reduce(
        (s, r) =>
          s +
          (r.numerator !== null && r.numerator !== undefined && Number.isFinite(r.numerator)
            ? r.numerator
            : 0),
        0,
      );
      const denSum = withDenominator.reduce((s, r) => s + (r.denominator as number), 0);
      if (denSum === 0)
        return done(null, { zeroDenominator: true, numerator: numSum, denominator: denSum });
      return done(numSum / denSum, { numerator: numSum, denominator: denSum });
    }
    case "PCT_CHANGE": {
      if (valid.length < 2) return done(null);
      const byPeriod = new Map<string, number>();
      for (const r of valid) {
        byPeriod.set(r.periodStart, (byPeriod.get(r.periodStart) ?? 0) + r.value);
      }
      const totals = [...byPeriod.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, v]) => v);
      const prev = totals[totals.length - 2]!;
      const last = totals[totals.length - 1]!;
      if (prev === 0) return done(null, { zeroDenominator: true });
      return done((last - prev) / Math.abs(prev));
    }
  }
}

export interface MetricSeriesPoint {
  periodStart: string;
  periodEnd: string;
  value: number | null;
  rowCount: number;
}

/**
 * Per-period series: bucket rows by grain-aligned period start,
 * aggregate each bucket with the metric aggregation, then apply
 * the missing-data policy to gaps between first and last period.
 */
export function calculateMetricSeries(
  options: CalcOptions & { timeGrain: MetricTimeGrain },
  rows: CalcMeasurementShape[],
): MetricSeriesPoint[] {
  const { valid } = finiteRows(rows);
  if (!valid.length) return [];
  const buckets = new Map<string, CalcMeasurementShape[]>();
  for (const r of valid) {
    const key = periodStartOf(new Date(r.periodStart), options.timeGrain).toISOString();
    const list = buckets.get(key) ?? [];
    list.push(r);
    buckets.set(key, list);
  }
  const starts = [...buckets.keys()].sort();
  const first = new Date(starts[0]!);
  const last = new Date(starts[starts.length - 1]!);

  const points: MetricSeriesPoint[] = [];
  let carried: number | null = null;
  for (
    let cursor = new Date(first);
    cursor <= last;
    cursor = addGrainPeriods(cursor, options.timeGrain, 1)
  ) {
    const iso = cursor.toISOString();
    const bucketRows = buckets.get(iso);
    if (bucketRows) {
      const value = calculateMetricValue(options, bucketRows).value;
      carried = value;
      points.push({
        periodStart: iso,
        periodEnd: addGrainPeriods(cursor, options.timeGrain, 1).toISOString(),
        value,
        rowCount: bucketRows.length,
      });
    } else if (options.missingDataBehavior === "EXCLUDE") {
      // Gap excluded from the series entirely (policy: EXCLUDE).
    } else {
      const value =
        options.missingDataBehavior === "ZERO"
          ? 0
          : options.missingDataBehavior === "CARRY_FORWARD"
            ? carried
            : null;
      points.push({
        periodStart: iso,
        periodEnd: addGrainPeriods(cursor, options.timeGrain, 1).toISOString(),
        value,
        rowCount: 0,
      });
    }
    if (points.length > 10_000) break;
  }
  return points;
}

/** Trailing rolling average over non-null point values. */
export function calculateRollingAverage(
  points: MetricSeriesPoint[],
  windowPeriods: number,
): Array<MetricSeriesPoint & { rollingValue: number | null }> {
  const window = Math.max(1, Math.floor(windowPeriods));
  return points.map((point, index) => {
    const slice = points.slice(Math.max(0, index - window + 1), index + 1);
    const values = slice.map((p) => p.value).filter((v): v is number => v !== null);
    return {
      ...point,
      rollingValue: values.length
        ? round10(values.reduce((s, v) => s + v, 0) / values.length)
        : null,
    };
  });
}

export const metricCalculationResultSchema = z
  .object({
    metricId: idSchema,
    value: z.number().finite().nullable(),
    numerator: z.number().finite().nullable(),
    denominator: z.number().finite().nullable(),
    rowCount: z.number().int().min(0),
    excludedCount: z.number().int().min(0),
    zeroDenominator: z.boolean(),
    aggregation: metricAggregationSchema,
    calculationVersion: z.number().int().min(1),
  })
  .strict();
export type MetricCalculationResult = z.infer<typeof metricCalculationResultSchema>;

export const metricSeriesPointSchema = z
  .object({
    periodStart: timestampSchema,
    periodEnd: timestampSchema,
    value: z.number().finite().nullable(),
    rowCount: z.number().int().min(0),
  })
  .strict();
export type MetricSeriesPointDto = z.infer<typeof metricSeriesPointSchema>;

export const metricSeriesResultSchema = z
  .object({
    metricId: idSchema,
    aggregation: metricAggregationSchema,
    timeGrain: metricTimeGrainSchema,
    calculationVersion: z.number().int().min(1),
    points: z.array(metricSeriesPointSchema),
    rowCount: z.number().int().min(0),
    excludedCount: z.number().int().min(0),
  })
  .strict();
export type MetricSeriesResult = z.infer<typeof metricSeriesResultSchema>;

export const metricSeriesQuerySchema = z
  .object({
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || new Date(v.to).getTime() >= new Date(v.from).getTime(), {
    message: "to must not be before from",
    path: ["to"],
  });
export type MetricSeriesQuery = z.infer<typeof metricSeriesQuerySchema>;

// ── Query engine (3.14.9): typed specs + pure executor ──────────

export const MAX_QUERY_SEGMENTS = 50;

export const metricQueryFilterSchema = z
  .object({
    dimension: metricKeySchema,
    values: z.array(z.string().trim().min(1).max(200)).min(1).max(20),
  })
  .strict();
export type MetricQueryFilter = z.infer<typeof metricQueryFilterSchema>;

export const metricQuerySpecSchema = z
  .object({
    metricId: idSchema,
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
    groupBy: metricTimeGrainSchema.optional(),
    segmentBy: metricKeySchema.optional(),
    filters: z.array(metricQueryFilterSchema).max(8).optional(),
    compareWithPreviousPeriod: z.boolean().optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || new Date(v.to).getTime() >= new Date(v.from).getTime(), {
    message: "to must not be before from",
    path: ["to"],
  });
export type MetricQuerySpec = z.infer<typeof metricQuerySpecSchema>;

/** Validate an untyped saved-analysis spec as a metric query (allowlist via strict schema). */
export function validateMetricQuerySpec(
  spec: unknown,
): { success: true; data: MetricQuerySpec } | { success: false; issues: string[] } {
  const parsed = metricQuerySpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

export const metricQuerySegmentResultSchema = z
  .object({
    segment: z.string().max(200).nullable(),
    points: z.array(metricSeriesPointSchema),
    previousPoints: z.array(metricSeriesPointSchema).nullable(),
    rowCount: z.number().int().min(0),
  })
  .strict();
export type MetricQuerySegmentResult = z.infer<typeof metricQuerySegmentResultSchema>;

export const metricQueryResultSchema = z
  .object({
    metricId: idSchema,
    aggregation: metricAggregationSchema,
    timeGrain: metricTimeGrainSchema,
    calculationVersion: z.number().int().min(1),
    segments: z.array(metricQuerySegmentResultSchema),
    rowCount: z.number().int().min(0),
  })
  .strict();
export type MetricQueryResult = z.infer<typeof metricQueryResultSchema>;

// ── Dashboards (3.14.10): widgets, CRUD contracts, templates ────

export const dashboardWidgetKindSchema = z.enum(["KPI_CARD", "LINE_CHART", "BAR_CHART", "TABLE"]);
export type DashboardWidgetKind = z.infer<typeof dashboardWidgetKindSchema>;

export const dashboardWidgetSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    kind: dashboardWidgetKindSchema,
    metricId: idSchema,
    title: shortText(200).optional(),
    segmentBy: metricKeySchema.optional(),
  })
  .strict();
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;

export const createDashboardInputSchema = z
  .object({
    title: shortText(200),
    description: longText.optional(),
    widgets: z.array(dashboardWidgetSchema).min(1).max(12),
  })
  .strict()
  .refine((v) => new Set(v.widgets.map((w) => w.id)).size === v.widgets.length, {
    message: "widget ids must be unique",
    path: ["widgets"],
  });
export type CreateDashboardInput = z.infer<typeof createDashboardInputSchema>;

export const updateDashboardInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    title: shortText(200).optional(),
    description: longText.nullable().optional(),
    widgets: z.array(dashboardWidgetSchema).min(1).max(12).optional(),
  })
  .strict()
  .refine((v) => !v.widgets || new Set(v.widgets.map((w) => w.id)).size === v.widgets.length, {
    message: "widget ids must be unique",
    path: ["widgets"],
  });
export type UpdateDashboardInput = z.infer<typeof updateDashboardInputSchema>;

export const dashboardDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    title: shortText(200),
    description: longText.nullable(),
    widgets: z.array(dashboardWidgetSchema),
    version: z.number().int().min(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type DashboardDto = z.infer<typeof dashboardDtoSchema>;

export interface DashboardTemplateWidget {
  id: string;
  kind: DashboardWidgetKind;
  metricKey: string;
  title?: string;
  segmentBy?: string;
}

export interface DashboardTemplate {
  id: string;
  name: string;
  description: string;
  widgets: DashboardTemplateWidget[];
}

export const DASHBOARD_TEMPLATES: DashboardTemplate[] = [
  {
    id: "product_overview",
    name: "Product Overview",
    description: "Headline KPI plus trend and recent periods for the primary signup metric.",
    widgets: [
      { id: "signups-kpi", kind: "KPI_CARD", metricKey: "signups", title: "Signups (latest)" },
      { id: "signups-line", kind: "LINE_CHART", metricKey: "signups", title: "Signups trend" },
      { id: "signups-table", kind: "TABLE", metricKey: "signups", title: "Signups by period" },
    ],
  },
  {
    id: "activation",
    name: "Activation",
    description: "Activation rate KPI and trend once an activation_rate metric exists.",
    widgets: [
      {
        id: "activation-kpi",
        kind: "KPI_CARD",
        metricKey: "activation_rate",
        title: "Activation rate (latest)",
      },
      {
        id: "activation-line",
        kind: "LINE_CHART",
        metricKey: "activation_rate",
        title: "Activation trend",
      },
      {
        id: "activation-bar",
        kind: "BAR_CHART",
        metricKey: "activation_rate",
        title: "Activation by period",
      },
    ],
  },
  {
    id: "engagement",
    name: "Engagement",
    description: "Weekly active users trend and latest value.",
    widgets: [
      {
        id: "wau-kpi",
        kind: "KPI_CARD",
        metricKey: "weekly_active_users",
        title: "Weekly active users (latest)",
      },
      {
        id: "wau-line",
        kind: "LINE_CHART",
        metricKey: "weekly_active_users",
        title: "Weekly active trend",
      },
    ],
  },
];

/**
 * Instantiate a template against project metrics keyed by metric
 * `key`; widgets whose metric is missing are skipped. Returns
 * null when no widget could be instantiated.
 */
export function instantiateDashboardTemplate(
  templateId: string,
  metricsByKey: Record<string, string>,
): CreateDashboardInput | null {
  const template = DASHBOARD_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return null;
  const widgets: DashboardWidget[] = [];
  for (const widget of template.widgets) {
    const metricId = metricsByKey[widget.metricKey];
    if (!metricId) continue;
    widgets.push({
      id: widget.id,
      kind: widget.kind,
      metricId,
      ...(widget.title ? { title: widget.title } : {}),
      ...(widget.segmentBy ? { segmentBy: widget.segmentBy } : {}),
    });
  }
  if (!widgets.length) return null;
  return { title: template.name, description: template.description, widgets };
}

// ── Funnels (3.14.11): ordered step conversion over events ──────

export const funnelCountingModeSchema = z.enum(["UNIQUE_SUBJECT", "EVENT_COUNT"]);
export type FunnelCountingMode = z.infer<typeof funnelCountingModeSchema>;

export const funnelStepSchema = z
  .object({
    key: metricKeySchema,
    event: shortText(200),
  })
  .strict();
export type FunnelStep = z.infer<typeof funnelStepSchema>;

const funnelFields = {
  steps: z.array(funnelStepSchema).min(2).max(8),
  countingMode: funnelCountingModeSchema.default("UNIQUE_SUBJECT"),
  /** Required order window from first-step entry, in days. */
  conversionWindowDays: z.number().int().min(1).max(365).default(30),
  subjectDimension: metricKeySchema.default("subject"),
  eventDimension: metricKeySchema.default("event"),
  from: timestampSchema.optional(),
  to: timestampSchema.optional(),
};

function uniqueStepEvents(v: { steps: FunnelStep[] }): boolean {
  return new Set(v.steps.map((s) => s.event)).size === v.steps.length;
}

export const funnelQueryInputSchema = z
  .object(funnelFields)
  .strict()
  .refine(uniqueStepEvents, {
    message: "step events must be unique",
    path: ["steps"],
  });
export type FunnelQueryInput = z.infer<typeof funnelQueryInputSchema>;

export const funnelAnalysisSpecSchema = z
  .object({ metricId: idSchema, ...funnelFields })
  .strict()
  .refine(uniqueStepEvents, { message: "step events must be unique", path: ["steps"] });
export type FunnelAnalysisSpec = z.infer<typeof funnelAnalysisSpecSchema>;

export function validateFunnelAnalysisSpec(
  spec: unknown,
): { success: true; data: FunnelAnalysisSpec } | { success: false; issues: string[] } {
  const parsed = funnelAnalysisSpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

export interface FunnelEventRow {
  timestamp: string;
  event: string;
  subjectId: string;
  weight: number;
}

export const funnelStepResultSchema = z
  .object({
    index: z.number().int().min(0),
    key: metricKeySchema,
    event: shortText(200),
    count: z.number().finite().min(0),
    conversionFromPrevious: z.number().finite().nullable(),
    conversionFromFirst: z.number().finite().nullable(),
    dropOffFromPrevious: z.number().finite().nullable(),
  })
  .strict();
export type FunnelStepResult = z.infer<typeof funnelStepResultSchema>;

export const funnelResultSchema = z
  .object({
    countingMode: funnelCountingModeSchema,
    conversionWindowDays: z.number().int().min(1),
    enteredCount: z.number().finite().min(0),
    convertedCount: z.number().finite().min(0),
    overallConversion: z.number().finite().nullable(),
    medianTimeToConvertHours: z.number().finite().nullable(),
    steps: z.array(funnelStepResultSchema),
    calculationVersion: z.number().int().min(1),
  })
  .strict();
export type FunnelResult = z.infer<typeof funnelResultSchema>;

/**
 * Pure ordered-funnel execution over event rows (blueprint
 * calculation rules made explicit):
 * - a subject enters at their first step-1 event in window;
 * - each later step must occur at/after the previous step's
 *   match, within `conversionWindowDays` of entry — out-of-order
 *   and repeated events never advance or double-count a step;
 * - UNIQUE_SUBJECT counts 1 per subject per step reached;
 *   EVENT_COUNT sums event weights at/after the previous match
 *   (from entry for step 1) within the window, for subjects
 *   whose chain reached that step.
 */
export function executeFunnel(
  rows: FunnelEventRow[],
  spec: Omit<FunnelAnalysisSpec, "metricId">,
): FunnelResult {
  const windowMs = spec.conversionWindowDays * 86_400_000;
  const bySubject = new Map<string, FunnelEventRow[]>();
  for (const row of rows) {
    const list = bySubject.get(row.subjectId) ?? [];
    list.push(row);
    bySubject.set(row.subjectId, list);
  }

  const stepCounts = spec.steps.map(() => 0);
  const durationsHours: number[] = [];

  for (const events of bySubject.values()) {
    const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const entry = sorted.find((e) => e.event === spec.steps[0]!.event);
    if (!entry) continue;
    const entryMs = new Date(entry.timestamp).getTime();
    if (Number.isNaN(entryMs)) continue;
    const deadline = entryMs + windowMs;

    // Chain: first-match times per step, in order, within window.
    const matchTimes: number[] = [entryMs];
    let cursorMs = entryMs;
    for (let s = 1; s < spec.steps.length; s++) {
      const next = sorted.find((e) => {
        if (e.event !== spec.steps[s]!.event) return false;
        const t = new Date(e.timestamp).getTime();
        return t >= cursorMs && t <= deadline;
      });
      if (!next) break;
      cursorMs = new Date(next.timestamp).getTime();
      matchTimes.push(cursorMs);
    }

    if (spec.countingMode === "UNIQUE_SUBJECT") {
      matchTimes.forEach((_, i) => {
        stepCounts[i] = (stepCounts[i] ?? 0) + 1;
      });
    } else {
      for (let s = 0; s < matchTimes.length; s++) {
        const fromMs = s === 0 ? entryMs : matchTimes[s - 1]!;
        let sum = 0;
        for (const e of sorted) {
          if (e.event !== spec.steps[s]!.event) continue;
          const t = new Date(e.timestamp).getTime();
          if (t >= fromMs && t <= deadline && Number.isFinite(e.weight)) sum += e.weight;
        }
        stepCounts[s] = (stepCounts[s] ?? 0) + sum;
      }
    }

    if (matchTimes.length === spec.steps.length) {
      durationsHours.push((matchTimes[matchTimes.length - 1]! - entryMs) / 3_600_000);
    }
  }

  durationsHours.sort((a, b) => a - b);
  const medianTimeToConvertHours = durationsHours.length
    ? round10(
        durationsHours.length % 2 === 1
          ? durationsHours[Math.floor(durationsHours.length / 2)]!
          : (durationsHours[durationsHours.length / 2 - 1]! +
              durationsHours[durationsHours.length / 2]!) /
              2,
      )
    : null;

  const steps: FunnelStepResult[] = spec.steps.map((step, i) => {
    const count = stepCounts[i] ?? 0;
    const prev = i > 0 ? (stepCounts[i - 1] ?? 0) : null;
    const first = stepCounts[0] ?? 0;
    return {
      index: i,
      key: step.key,
      event: step.event,
      count: round10(count),
      conversionFromPrevious: i === 0 || prev === null || prev === 0 ? null : round10(count / prev),
      conversionFromFirst: first === 0 ? null : round10(count / first),
      dropOffFromPrevious:
        i === 0 || prev === null || prev === 0 ? null : round10(1 - count / prev),
    };
  });

  const enteredCount = stepCounts[0] ?? 0;
  const convertedCount = steps.length ? (stepCounts[stepCounts.length - 1] ?? 0) : 0;
  return {
    countingMode: spec.countingMode,
    conversionWindowDays: spec.conversionWindowDays,
    enteredCount: round10(enteredCount),
    convertedCount: round10(convertedCount),
    overallConversion: enteredCount === 0 ? null : round10(convertedCount / enteredCount),
    medianTimeToConvertHours,
    steps,
    calculationVersion: CALCULATION_ENGINE_VERSION,
  };
}

/**
 * 3.14.12 retention modes — deliberately distinct definitions
 * (blueprint §16: classic and rolling retention must not be
 * combined without explicitly defining the calculation).
 * CLASSIC: % of cohort active in exactly cohort+age period.
 * ROLLING: % of cohort active in cohort+age period or later.
 */
export const retentionModeSchema = z.enum(["CLASSIC", "ROLLING"]);
export type RetentionMode = z.infer<typeof retentionModeSchema>;

const retentionFields = {
  mode: retentionModeSchema.default("CLASSIC"),
  grain: metricTimeGrainSchema.optional(),
  subjectDimension: metricKeySchema.default("subject"),
  eventDimension: metricKeySchema.default("event"),
  /** When set, cohort entry is the first period with this event. */
  cohortEvent: shortText(200).optional(),
  maxPeriods: z.number().int().min(1).max(104).default(12),
  from: timestampSchema.optional(),
  to: timestampSchema.optional(),
};

export const retentionQueryInputSchema = z.object(retentionFields).strict();
export type RetentionQueryInput = z.infer<typeof retentionQueryInputSchema>;

export const retentionAnalysisSpecSchema = z
  .object({ metricId: idSchema, ...retentionFields })
  .strict();
export type RetentionAnalysisSpec = z.infer<typeof retentionAnalysisSpecSchema>;

export function validateRetentionAnalysisSpec(
  spec: unknown,
): { success: true; data: RetentionAnalysisSpec } | { success: false; issues: string[] } {
  const parsed = retentionAnalysisSpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

export interface RetentionActivityRow {
  timestamp: string;
  event: string;
  subjectId: string;
}

export const retentionCellSchema = z
  .object({
    age: z.number().int().min(0),
    periodStart: timestampSchema,
    retained: z.number().int().min(0),
    rate: z.number().finite().nullable(),
    complete: z.boolean(),
  })
  .strict();
export type RetentionCell = z.infer<typeof retentionCellSchema>;

export const retentionCohortSchema = z
  .object({
    cohortStart: timestampSchema,
    size: z.number().int().min(0),
    cells: z.array(retentionCellSchema),
  })
  .strict();
export type RetentionCohort = z.infer<typeof retentionCohortSchema>;

export const retentionResultSchema = z
  .object({
    mode: retentionModeSchema,
    grain: metricTimeGrainSchema,
    subjectCount: z.number().int().min(0),
    cohortCount: z.number().int().min(0),
    cohorts: z.array(retentionCohortSchema),
    calculationVersion: z.number().int().min(1),
  })
  .strict();
export type RetentionResult = z.infer<typeof retentionResultSchema>;

/**
 * Pure cohort retention over activity rows (acceptance gate:
 * cohort entry dates, incomplete periods, returning users).
 * - cohort entry = subject's first period (of `cohortEvent`
 *   when set, else any event) at the chosen grain;
 * - activity in a later period counts even after gaps
 *   (returning users), per the explicit CLASSIC/ROLLING mode;
 * - cells past the last observed period (e.g. when `to`
 *   extends beyond the data) are flagged incomplete with a
 *   null rate rather than a fabricated 0.
 */
export function executeRetention(
  rows: RetentionActivityRow[],
  spec: Omit<RetentionAnalysisSpec, "metricId" | "grain"> & { grain: MetricTimeGrain },
): RetentionResult {
  const grain = spec.grain;
  const fromMs = spec.from ? new Date(spec.from).getTime() : null;
  const toMs = spec.to ? new Date(spec.to).getTime() : null;

  const activityBySubject = new Map<string, Set<number>>();
  const cohortPeriodBySubject = new Map<string, number>();
  let lastObservedMs: number | null = null;

  for (const row of rows) {
    const t = new Date(row.timestamp).getTime();
    if (Number.isNaN(t)) continue;
    if (fromMs !== null && t < fromMs) continue;
    if (toMs !== null && t > toMs) continue;
    const periodMs = periodStartOf(new Date(t), grain).getTime();
    if (lastObservedMs === null || periodMs > lastObservedMs) lastObservedMs = periodMs;
    const periods = activityBySubject.get(row.subjectId) ?? new Set<number>();
    periods.add(periodMs);
    activityBySubject.set(row.subjectId, periods);
    if (!spec.cohortEvent || row.event === spec.cohortEvent) {
      const current = cohortPeriodBySubject.get(row.subjectId);
      if (current === undefined || periodMs < current) {
        cohortPeriodBySubject.set(row.subjectId, periodMs);
      }
    }
  }

  if (lastObservedMs === null || cohortPeriodBySubject.size === 0) {
    return {
      mode: spec.mode,
      grain,
      subjectCount: 0,
      cohortCount: 0,
      cohorts: [],
      calculationVersion: CALCULATION_ENGINE_VERSION,
    };
  }

  const horizonMs = spec.to
    ? Math.min(periodStartOf(new Date(spec.to), grain).getTime(), lastObservedMs)
    : lastObservedMs;
  // When `to` extends beyond observed data we still emit the
  // trailing cells (flagged incomplete) up to `to`'s period.
  const emitThroughMs = spec.to
    ? Math.max(horizonMs, periodStartOf(new Date(spec.to), grain).getTime())
    : lastObservedMs;

  const subjectsByCohort = new Map<number, string[]>();
  for (const [subjectId, cohortMs] of cohortPeriodBySubject) {
    const list = subjectsByCohort.get(cohortMs) ?? [];
    list.push(subjectId);
    subjectsByCohort.set(cohortMs, list);
  }

  const cohorts: RetentionCohort[] = [...subjectsByCohort.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([cohortMs, subjectIds]) => {
      const maxAge = Math.min(
        grainPeriodsBetween(new Date(cohortMs), new Date(emitThroughMs), grain),
        spec.maxPeriods - 1,
      );
      const cells: RetentionCell[] = [];
      for (let age = 0; age <= maxAge; age++) {
        const period = addGrainPeriods(new Date(cohortMs), grain, age);
        const periodMs = period.getTime();
        const complete = periodMs <= lastObservedMs;
        let retained = 0;
        for (const subjectId of subjectIds) {
          const periods = activityBySubject.get(subjectId)!;
          const hit =
            spec.mode === "CLASSIC"
              ? periods.has(periodMs)
              : [...periods].some((p) => p >= periodMs);
          if (hit) retained++;
        }
        cells.push({
          age,
          periodStart: period.toISOString(),
          retained,
          rate: complete ? round10(retained / subjectIds.length) : null,
          complete,
        });
      }
      return {
        cohortStart: new Date(cohortMs).toISOString(),
        size: subjectIds.length,
        cells,
      };
    });

  return {
    mode: spec.mode,
    grain,
    subjectCount: cohortPeriodBySubject.size,
    cohortCount: cohorts.length,
    cohorts,
    calculationVersion: CALCULATION_ENGINE_VERSION,
  };
}

/**
 * 3.14.13 feature adoption & engagement: per-feature unique
 * users against an explicit eligible population (subjects with
 * the `eligibleEvent` when set, else every observed subject),
 * frequency, repeat usage, period trend, and low-adoption
 * flagging. Product-Brain linkage ids are echoed as lineage —
 * the executor never invents relationships.
 */
export const featureAdoptionQueryInputSchema = z
  .object({
    featureDimension: metricKeySchema.default("feature"),
    subjectDimension: metricKeySchema.default("subject"),
    eventDimension: metricKeySchema.default("event"),
    eligibleEvent: shortText(200).optional(),
    feature: shortText(200).optional(),
    grain: metricTimeGrainSchema.optional(),
    lowAdoptionThreshold: z.number().finite().min(0).max(1).default(0.1),
    canonicalFeatureId: idSchema.optional(),
    releaseEntityId: idSchema.optional(),
    requirementEntityId: idSchema.optional(),
    decisionEntityId: idSchema.optional(),
    launchedAt: timestampSchema.optional(),
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
  })
  .strict();
export type FeatureAdoptionQueryInput = z.infer<typeof featureAdoptionQueryInputSchema>;

export const featureAdoptionAnalysisSpecSchema = z
  .object({
    metricId: idSchema,
    featureDimension: metricKeySchema.default("feature"),
    subjectDimension: metricKeySchema.default("subject"),
    eventDimension: metricKeySchema.default("event"),
    eligibleEvent: shortText(200).optional(),
    feature: shortText(200).optional(),
    grain: metricTimeGrainSchema.optional(),
    lowAdoptionThreshold: z.number().finite().min(0).max(1).default(0.1),
    canonicalFeatureId: idSchema.optional(),
    releaseEntityId: idSchema.optional(),
    requirementEntityId: idSchema.optional(),
    decisionEntityId: idSchema.optional(),
    launchedAt: timestampSchema.optional(),
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
  })
  .strict();
export type FeatureAdoptionAnalysisSpec = z.infer<typeof featureAdoptionAnalysisSpecSchema>;

export function validateFeatureAdoptionAnalysisSpec(
  spec: unknown,
): { success: true; data: FeatureAdoptionAnalysisSpec } | { success: false; issues: string[] } {
  const parsed = featureAdoptionAnalysisSpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

export interface AdoptionEventRow {
  timestamp: string;
  event: string;
  subjectId: string;
  feature: string;
}

export const adoptionTrendPointSchema = z
  .object({
    periodStart: timestampSchema,
    uniqueUsers: z.number().int().min(0),
  })
  .strict();

export const featureAdoptionFeatureSchema = z
  .object({
    feature: shortText(200),
    uniqueUsers: z.number().int().min(0),
    eventCount: z.number().int().min(0),
    adoptionRate: z.number().finite().nullable(),
    frequencyPerUser: z.number().finite().nullable(),
    repeatRate: z.number().finite().nullable(),
    firstSeen: timestampSchema.nullable(),
    lastSeen: timestampSchema.nullable(),
    lowAdoption: z.boolean(),
    trend: z.array(adoptionTrendPointSchema),
  })
  .strict();
export type FeatureAdoptionFeature = z.infer<typeof featureAdoptionFeatureSchema>;

export const featureAdoptionResultSchema = z
  .object({
    eligibleCount: z.number().int().min(0),
    subjectCount: z.number().int().min(0),
    grain: metricTimeGrainSchema,
    lowAdoptionThreshold: z.number().finite().min(0).max(1),
    canonicalFeatureId: idSchema.nullable(),
    releaseEntityId: idSchema.nullable(),
    requirementEntityId: idSchema.nullable(),
    decisionEntityId: idSchema.nullable(),
    launchedAt: timestampSchema.nullable(),
    features: z.array(featureAdoptionFeatureSchema),
    calculationVersion: z.number().int().min(1),
  })
  .strict();
export type FeatureAdoptionResult = z.infer<typeof featureAdoptionResultSchema>;

/** Pure feature-adoption execution (blueprint §17 gate: verified
 * event definitions, correct eligible populations). */
export function executeFeatureAdoption(
  rows: AdoptionEventRow[],
  spec: Omit<FeatureAdoptionAnalysisSpec, "metricId" | "grain"> & { grain: MetricTimeGrain },
): FeatureAdoptionResult {
  const grain = spec.grain;
  const fromMs = spec.from ? new Date(spec.from).getTime() : null;
  const toMs = spec.to ? new Date(spec.to).getTime() : null;
  const inWindow = rows.filter((r) => {
    const t = new Date(r.timestamp).getTime();
    if (Number.isNaN(t)) return false;
    if (fromMs !== null && t < fromMs) return false;
    if (toMs !== null && t > toMs) return false;
    return true;
  });

  const allSubjects = new Set(inWindow.map((r) => r.subjectId));
  const eligible = spec.eligibleEvent
    ? new Set(inWindow.filter((r) => r.event === spec.eligibleEvent).map((r) => r.subjectId))
    : allSubjects;

  const byFeature = new Map<string, AdoptionEventRow[]>();
  for (const row of inWindow) {
    if (!row.feature) continue;
    if (spec.feature && row.feature !== spec.feature) continue;
    // With an explicit eligible population, adoption counts
    // only eligible subjects — ineligible usage never inflates
    // the numerator against an eligible denominator.
    if (spec.eligibleEvent && !eligible.has(row.subjectId)) continue;
    const list = byFeature.get(row.feature) ?? [];
    list.push(row);
    byFeature.set(row.feature, list);
  }

  const features: FeatureAdoptionFeature[] = [...byFeature.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([feature, featureRows]) => {
      const users = new Set(featureRows.map((r) => r.subjectId));
      const perUser = new Map<string, number>();
      const perPeriod = new Map<number, Set<string>>();
      let firstMs: number | null = null;
      let lastMs: number | null = null;
      for (const r of featureRows) {
        perUser.set(r.subjectId, (perUser.get(r.subjectId) ?? 0) + 1);
        const t = new Date(r.timestamp).getTime();
        if (firstMs === null || t < firstMs) firstMs = t;
        if (lastMs === null || t > lastMs) lastMs = t;
        const periodMs = periodStartOf(new Date(t), grain).getTime();
        const set = perPeriod.get(periodMs) ?? new Set<string>();
        set.add(r.subjectId);
        perPeriod.set(periodMs, set);
      }
      const repeatUsers = [...perUser.values()].filter((c) => c >= 2).length;
      const adoptionRate = eligible.size === 0 ? null : round10(users.size / eligible.size);
      return {
        feature,
        uniqueUsers: users.size,
        eventCount: featureRows.length,
        adoptionRate,
        frequencyPerUser: users.size === 0 ? null : round10(featureRows.length / users.size),
        repeatRate: users.size === 0 ? null : round10(repeatUsers / users.size),
        firstSeen: firstMs === null ? null : new Date(firstMs).toISOString(),
        lastSeen: lastMs === null ? null : new Date(lastMs).toISOString(),
        lowAdoption: adoptionRate !== null && adoptionRate < spec.lowAdoptionThreshold,
        trend: [...perPeriod.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([periodMs, set]) => ({
            periodStart: new Date(periodMs).toISOString(),
            uniqueUsers: set.size,
          })),
      };
    });

  return {
    eligibleCount: eligible.size,
    subjectCount: allSubjects.size,
    grain,
    lowAdoptionThreshold: spec.lowAdoptionThreshold,
    canonicalFeatureId: spec.canonicalFeatureId ?? null,
    releaseEntityId: spec.releaseEntityId ?? null,
    requirementEntityId: spec.requirementEntityId ?? null,
    decisionEntityId: spec.decisionEntityId ?? null,
    launchedAt: spec.launchedAt ?? null,
    features,
    calculationVersion: CALCULATION_ENGINE_VERSION,
  };
}

/**
 * 3.14.14 segmentation & comparative analysis: grouped values
 * over an explicit population definition (a dimension's values,
 * or new-vs-returning subjects derived from first activity
 * before the window), with a server-enforced privacy floor —
 * groups whose distinct-subject count falls below
 * `minGroupSize` are suppressed (value withheld), never merely
 * hidden in the UI. Subject overlap across groups and small
 * samples surface as warnings, not silent numbers.
 */
export const segmentPopulationSchema = z.enum(["DIMENSION", "NEW_VS_RETURNING"]);
export type SegmentPopulation = z.infer<typeof segmentPopulationSchema>;

export const segmentFilterSchema = z
  .object({
    dimension: metricKeySchema,
    values: z.array(shortText(200)).min(1).max(20),
  })
  .strict();
export type SegmentFilter = z.infer<typeof segmentFilterSchema>;

export const segmentDefinitionSchema = z
  .object({
    filters: z.array(segmentFilterSchema).max(8).default([]),
  })
  .strict();
export type SegmentDefinition = z.infer<typeof segmentDefinitionSchema>;

export const createSegmentInputSchema = z
  .object({
    key: metricKeySchema,
    name: shortText(200),
    definition: segmentDefinitionSchema,
  })
  .strict();
export type CreateSegmentInput = z.infer<typeof createSegmentInputSchema>;

export const segmentDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    key: metricKeySchema,
    name: shortText(200),
    definition: segmentDefinitionSchema,
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type SegmentDto = z.infer<typeof segmentDtoSchema>;

const segmentComparisonFields = {
  segmentBy: metricKeySchema.optional(),
  population: segmentPopulationSchema.default("DIMENSION"),
  subjectDimension: metricKeySchema.default("subject"),
  minGroupSize: z.number().int().min(1).max(10_000).default(10),
  compareWithPreviousPeriod: z.boolean().default(false),
  segmentId: idSchema.optional(),
  from: timestampSchema.optional(),
  to: timestampSchema.optional(),
};

function segmentComparisonRefine(v: {
  population: SegmentPopulation;
  segmentBy?: string;
}): boolean {
  return v.population !== "DIMENSION" || Boolean(v.segmentBy);
}

export const segmentComparisonQueryInputSchema = z
  .object(segmentComparisonFields)
  .strict()
  .refine(segmentComparisonRefine, {
    message: "segmentBy is required for DIMENSION population",
    path: ["segmentBy"],
  });
export type SegmentComparisonQueryInput = z.infer<typeof segmentComparisonQueryInputSchema>;

export const segmentComparisonAnalysisSpecSchema = z
  .object({ metricId: idSchema, ...segmentComparisonFields })
  .strict()
  .refine(segmentComparisonRefine, {
    message: "segmentBy is required for DIMENSION population",
    path: ["segmentBy"],
  });
export type SegmentComparisonAnalysisSpec = z.infer<typeof segmentComparisonAnalysisSpecSchema>;

export function validateSegmentComparisonAnalysisSpec(
  spec: unknown,
): { success: true; data: SegmentComparisonAnalysisSpec } | { success: false; issues: string[] } {
  const parsed = segmentComparisonAnalysisSpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

export const segmentComparisonGroupSchema = z
  .object({
    segment: shortText(200),
    subjectCount: z.number().int().min(0),
    rowCount: z.number().int().min(0),
    value: z.number().finite().nullable(),
    suppressed: z.boolean(),
    previousValue: z.number().finite().nullable(),
    deltaPct: z.number().finite().nullable(),
  })
  .strict();
export type SegmentComparisonGroup = z.infer<typeof segmentComparisonGroupSchema>;

export const segmentComparisonResultSchema = z
  .object({
    population: segmentPopulationSchema,
    segmentBy: metricKeySchema.nullable(),
    minGroupSize: z.number().int().min(1),
    totalSubjects: z.number().int().min(0),
    overlapSubjects: z.number().int().min(0),
    warnings: z.array(shortText(300)),
    groups: z.array(segmentComparisonGroupSchema),
    calculationVersion: z.number().int().min(1),
  })
  .strict();
export type SegmentComparisonResult = z.infer<typeof segmentComparisonResultSchema>;

/** Pure segment comparison over measurement rows. For
 * NEW_VS_RETURNING the caller passes full history rows and
 * `from` marks the window: subjects first active before
 * `from` are RETURNING, the rest NEW. Values come from the
 * shared calculation engine; previous-period windows mirror
 * the query executor's equal-period-count rule. */
export function executeSegmentComparison(
  target: CalcOptions & { timeGrain: MetricTimeGrain },
  rows: CalcMeasurementShape[],
  spec: Omit<SegmentComparisonAnalysisSpec, "metricId">,
): SegmentComparisonResult {
  const grain = target.timeGrain;
  const fromMs = spec.from ? new Date(spec.from).getTime() : null;
  const toMs = spec.to ? new Date(spec.to).getTime() : null;
  const inWindow = (r: CalcMeasurementShape, lo: number | null, hi: number | null): boolean => {
    const t = new Date(r.periodStart).getTime();
    return (lo === null || t >= lo) && (hi === null || t <= hi);
  };
  const subjectOf = (r: CalcMeasurementShape): string | null =>
    r.dimensions[spec.subjectDimension] ?? null;

  // Population assignment.
  const labelOf = (r: CalcMeasurementShape): string | null => {
    if (spec.population === "NEW_VS_RETURNING") {
      const subject = subjectOf(r);
      if (!subject) return null;
      return "NEW";
    }
    return spec.segmentBy ? (r.dimensions[spec.segmentBy] ?? null) : null;
  };
  let returningSubjects = new Set<string>();
  if (spec.population === "NEW_VS_RETURNING" && fromMs !== null) {
    returningSubjects = new Set(
      rows
        .filter((r) => new Date(r.periodStart).getTime() < fromMs)
        .flatMap((r) => {
          const s = subjectOf(r);
          return s ? [s] : [];
        }),
    );
  }
  const labelFor = (r: CalcMeasurementShape): string | null => {
    if (spec.population === "NEW_VS_RETURNING") {
      const subject = subjectOf(r);
      if (!subject) return null;
      return returningSubjects.has(subject) ? "RETURNING" : "NEW";
    }
    return labelOf(r);
  };

  const current = rows.filter((r) => inWindow(r, fromMs, toMs));
  const compare = Boolean(spec.compareWithPreviousPeriod && fromMs !== null && toMs !== null);
  const prevRows = compare
    ? (() => {
        const count =
          grainPeriodsBetween(
            periodStartOf(new Date(fromMs!), grain),
            periodStartOf(new Date(toMs!), grain),
            grain,
          ) + 1;
        const prevStartMs = addGrainPeriods(
          periodStartOf(new Date(fromMs!), grain),
          grain,
          -count,
        ).getTime();
        return rows.filter((r) => {
          const t = new Date(r.periodStart).getTime();
          return t >= prevStartMs && t < fromMs!;
        });
      })()
    : [];

  const groups = new Map<string, CalcMeasurementShape[]>();
  for (const r of current) {
    const label = labelFor(r);
    if (label === null) continue;
    const list = groups.get(label) ?? [];
    list.push(r);
    groups.set(label, list);
  }

  const subjectsPerGroup = new Map<string, Set<string>>();
  const groupCountBySubject = new Map<string, number>();
  for (const [label, list] of groups) {
    const subjects = new Set(
      list.flatMap((r) => {
        const s = subjectOf(r);
        return s ? [s] : [];
      }),
    );
    subjectsPerGroup.set(label, subjects);
    for (const s of subjects) groupCountBySubject.set(s, (groupCountBySubject.get(s) ?? 0) + 1);
  }
  const overlapSubjects = [...groupCountBySubject.values()].filter((c) => c > 1).length;
  const totalSubjects = groupCountBySubject.size;

  const warnings: string[] = [];
  if (overlapSubjects > 0) {
    warnings.push(
      `${overlapSubjects} subject(s) appear in more than one group; group values are not mutually exclusive.`,
    );
  }

  const groupResults: SegmentComparisonGroup[] = [...groups.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((label) => {
      const list = groups.get(label)!;
      const subjects = subjectsPerGroup.get(label)!;
      const suppressed = subjects.size < spec.minGroupSize;
      const value = suppressed ? null : calculateMetricValue(target, list).value;
      let previousValue: number | null = null;
      let deltaPct: number | null = null;
      if (compare && !suppressed) {
        const prevList = prevRows.filter((r) => labelFor(r) === label);
        previousValue = calculateMetricValue(target, prevList).value;
        deltaPct =
          previousValue === null || previousValue === 0 || value === null
            ? null
            : round10(((value - previousValue) / Math.abs(previousValue)) * 100);
      }
      if (suppressed) {
        warnings.push(
          `Group "${label}" suppressed: ${subjects.size} subject(s) below minimum reporting threshold ${spec.minGroupSize}.`,
        );
      }
      return {
        segment: label,
        subjectCount: subjects.size,
        rowCount: list.length,
        value,
        suppressed,
        previousValue: suppressed ? null : previousValue,
        deltaPct,
      };
    });

  return {
    population: spec.population,
    segmentBy: spec.segmentBy ?? null,
    minGroupSize: spec.minGroupSize,
    totalSubjects,
    overlapSubjects,
    warnings,
    groups: groupResults,
    calculationVersion: CALCULATION_ENGINE_VERSION,
  };
}

/**
 * 3.14.16 statistical analysis: deterministic, dependency-free
 * core. Safeguards are structural — evaluations consume raw
 * counts (never percentages alone), report uncertainty with
 * every claim, list assumptions, and warn on small samples and
 * repeated looks. Significance is never presented as practical
 * importance, and no verdict claims causation.
 */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  const cdf = 0.5 * (1 + erf);
  return z < 0 ? 1 - cdf : cdf;
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function lgamma(x: number): number {
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += cof[j]! / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Two-sided Student-t p-value and CDF via the incomplete beta. */
export function studentTCdf(t: number, df: number): number {
  if (!(df > 0)) return Number.NaN;
  const x = df / (df + t * t);
  const ib = regularizedIncompleteBeta(x, df / 2, 0.5);
  return t < 0 ? ib / 2 : 1 - ib / 2;
}

function studentTQuantile(p: number, df: number): number {
  // Bisection inversion of the CDF — deterministic and ample
  // for the degrees of freedom product experiments produce.
  let lo = -100;
  let hi = 100;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (studentTCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface ProportionCi {
  lower: number;
  upper: number;
}

/** Wilson score interval for a single proportion. */
export function wilsonProportionCi(successes: number, n: number, z: number): ProportionCi {
  if (!(n > 0)) return { lower: 0, upper: 1 };
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const margin = (z / denom) * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
  return {
    lower: round10(Math.max(0, centre - margin)),
    upper: round10(Math.min(1, centre + margin)),
  };
}

export interface ProportionDifference {
  controlRate: number;
  treatmentRate: number;
  absDifference: number;
  relativeLift: number | null;
  ciLower: number;
  ciUpper: number;
  zStatistic: number;
  pValue: number;
  cohensH: number;
}

/** Difference in proportions with Newcombe hybrid-score CI,
 * pooled z test, and Cohen's h. Treatment minus control. */
export function differenceInProportions(input: {
  controlSuccesses: number;
  controlN: number;
  treatmentSuccesses: number;
  treatmentN: number;
  alpha?: number;
}): ProportionDifference {
  const alpha = input.alpha ?? 0.05;
  const zCrit = normalQuantile(1 - alpha / 2);
  const p1 = input.controlN > 0 ? input.controlSuccesses / input.controlN : 0;
  const p2 = input.treatmentN > 0 ? input.treatmentSuccesses / input.treatmentN : 0;
  const d = p2 - p1;
  const w1 = wilsonProportionCi(input.controlSuccesses, input.controlN, zCrit);
  const w2 = wilsonProportionCi(input.treatmentSuccesses, input.treatmentN, zCrit);
  const lower = d - Math.sqrt((p2 - w2.lower) ** 2 + (w1.upper - p1) ** 2);
  const upper = d + Math.sqrt((w2.upper - p2) ** 2 + (p1 - w1.lower) ** 2);
  const pooledN = input.controlN + input.treatmentN;
  const pooled = pooledN > 0 ? (input.controlSuccesses + input.treatmentSuccesses) / pooledN : 0;
  const se = Math.sqrt(
    pooled * (1 - pooled) * (1 / Math.max(1, input.controlN) + 1 / Math.max(1, input.treatmentN)),
  );
  const zStatistic = se === 0 ? 0 : d / se;
  const pValue = 2 * (1 - normalCdf(Math.abs(zStatistic)));
  return {
    controlRate: round10(p1),
    treatmentRate: round10(p2),
    absDifference: round10(d),
    relativeLift: p1 === 0 ? null : round10(d / p1),
    ciLower: round10(lower),
    ciUpper: round10(upper),
    zStatistic: round10(zStatistic),
    pValue: round10(Math.min(1, Math.max(0, pValue))),
    cohensH: round10(2 * Math.asin(Math.sqrt(p2)) - 2 * Math.asin(Math.sqrt(p1))),
  };
}

export interface MeanDifference {
  diff: number;
  ciLower: number;
  ciUpper: number;
  tStatistic: number;
  df: number;
  pValue: number;
  cohensD: number;
}

/** Welch two-sample t comparison (unequal variances). */
export function differenceInMeans(input: {
  mean1: number;
  sd1: number;
  n1: number;
  mean2: number;
  sd2: number;
  n2: number;
  alpha?: number;
}): MeanDifference {
  const alpha = input.alpha ?? 0.05;
  const diff = input.mean2 - input.mean1;
  const v1 = input.sd1 ** 2 / Math.max(1, input.n1);
  const v2 = input.sd2 ** 2 / Math.max(1, input.n2);
  const se = Math.sqrt(v1 + v2);
  const tStatistic = se === 0 ? 0 : diff / se;
  const denom = v1 ** 2 / Math.max(1, input.n1 - 1) + v2 ** 2 / Math.max(1, input.n2 - 1);
  const df = denom === 0 ? Math.max(1, input.n1 + input.n2 - 2) : (v1 + v2) ** 2 / denom;
  const pValue = 2 * (1 - studentTCdf(Math.abs(tStatistic), df));
  const tCrit = studentTQuantile(1 - alpha / 2, df);
  const pooledSd = Math.sqrt(
    ((input.n1 - 1) * input.sd1 ** 2 + (input.n2 - 1) * input.sd2 ** 2) /
      Math.max(1, input.n1 + input.n2 - 2),
  );
  return {
    diff: round10(diff),
    ciLower: round10(diff - tCrit * se),
    ciUpper: round10(diff + tCrit * se),
    tStatistic: round10(tStatistic),
    df: round10(df),
    pValue: round10(Math.min(1, Math.max(0, pValue))),
    cohensD: pooledSd === 0 ? 0 : round10(diff / pooledSd),
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded bootstrap percentile CI for a proportion difference.
 * Deterministic for a given seed (same inputs ⇒ same interval). */
export function bootstrapProportionDifferenceCi(input: {
  controlSuccesses: number;
  controlN: number;
  treatmentSuccesses: number;
  treatmentN: number;
  iterations?: number;
  seed?: number;
  alpha?: number;
}): ProportionCi {
  const iterations = Math.min(5000, Math.max(100, input.iterations ?? 1000));
  const alpha = input.alpha ?? 0.05;
  const rand = mulberry32(input.seed ?? 42);
  const drawRate = (successes: number, n: number): number => {
    if (n <= 0) return 0;
    const p = successes / n;
    let count = 0;
    for (let i = 0; i < n; i++) if (rand() < p) count++;
    return count / n;
  };
  const diffs: number[] = [];
  for (let i = 0; i < iterations; i++) {
    diffs.push(
      drawRate(input.treatmentSuccesses, input.treatmentN) -
        drawRate(input.controlSuccesses, input.controlN),
    );
  }
  diffs.sort((a, b) => a - b);
  const loIdx = Math.floor((alpha / 2) * diffs.length);
  const hiIdx = Math.min(diffs.length - 1, Math.floor((1 - alpha / 2) * diffs.length));
  return { lower: round10(diffs[loIdx]!), upper: round10(diffs[hiIdx]!) };
}

/** Achieved power for a two-proportion test at per-group n. */
export function powerForProportions(input: {
  baselineRate: number;
  treatmentRate: number;
  nPerGroup: number;
  alpha?: number;
}): number | null {
  const { baselineRate: p1, treatmentRate: p2, nPerGroup: n } = input;
  const alpha = input.alpha ?? 0.05;
  if (!(p1 > 0 && p1 < 1) || !(p2 > 0 && p2 < 1) || !(n > 0) || p1 === p2) return null;
  const delta = Math.abs(p2 - p1);
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zBeta = Math.sqrt((n * delta ** 2) / (p1 * (1 - p1) + p2 * (1 - p2))) - zAlpha;
  return round10(normalCdf(zBeta));
}

export const experimentVerdictSchema = z.enum(["POSITIVE", "NEGATIVE", "INCONCLUSIVE"]);
export type ExperimentVerdict = z.infer<typeof experimentVerdictSchema>;

export const experimentEvaluationSchema = z
  .object({
    controlVariantKey: shortText(64),
    treatmentVariantKey: shortText(64),
    controlRate: z.number().finite(),
    treatmentRate: z.number().finite(),
    absDifference: z.number().finite(),
    relativeLift: z.number().finite().nullable(),
    ciLower: z.number().finite(),
    ciUpper: z.number().finite(),
    alpha: z.number().finite().min(0).max(1),
    pValue: z.number().finite().min(0).max(1),
    statisticallySignificant: z.boolean(),
    effectSizeH: z.number().finite(),
    minimumPracticalEffectAbs: z.number().finite().nullable(),
    practicallyImportant: z.boolean().nullable(),
    verdict: experimentVerdictSchema,
    warnings: z.array(shortText(300)),
    assumptions: z.array(shortText(300)),
    calculationVersion: z.number().int().min(1),
  })
  .strict();
export type ExperimentEvaluation = z.infer<typeof experimentEvaluationSchema>;

export interface ProportionGroupCounts {
  successes: number;
  n: number;
}

/** Evidence-aware interpretation of a two-proportion
 * experiment. Percentages alone never decide: the verdict
 * follows the confidence interval, practical importance is
 * judged against an explicit minimum effect when provided,
 * and design caveats are surfaced as warnings. */
export function evaluateProportionExperiment(input: {
  control: ProportionGroupCounts;
  treatment: ProportionGroupCounts;
  controlVariantKey: string;
  treatmentVariantKey: string;
  alpha?: number;
  minimumPracticalEffectAbs?: number;
  priorLooks?: number;
  randomizationConfirmed?: boolean;
}): ExperimentEvaluation {
  const alpha = input.alpha ?? 0.05;
  const diff = differenceInProportions({
    controlSuccesses: input.control.successes,
    controlN: input.control.n,
    treatmentSuccesses: input.treatment.successes,
    treatmentN: input.treatment.n,
    alpha,
  });
  const significant = diff.ciLower > 0 || diff.ciUpper < 0;
  const verdict: ExperimentVerdict =
    diff.ciLower > 0 ? "POSITIVE" : diff.ciUpper < 0 ? "NEGATIVE" : "INCONCLUSIVE";
  const mpe = input.minimumPracticalEffectAbs ?? null;
  const practicallyImportant =
    mpe === null
      ? null
      : verdict === "POSITIVE"
        ? diff.ciLower >= mpe
        : verdict === "NEGATIVE"
          ? diff.ciUpper <= -mpe
          : Math.abs(diff.absDifference) >= mpe;

  const warnings: string[] = [];
  const expectedSmall =
    Math.min(input.control.successes, input.control.n - input.control.successes) < 5 ||
    Math.min(input.treatment.successes, input.treatment.n - input.treatment.successes) < 5;
  if (expectedSmall || input.control.n < 30 || input.treatment.n < 30) {
    warnings.push(
      "Small sample: at least one group has few observations or expected cell counts below 5; interval estimates are approximate.",
    );
  }
  if ((input.priorLooks ?? 0) > 0) {
    warnings.push(
      `Repeated significance testing: ${input.priorLooks} prior look(s) were reported; the nominal alpha does not account for peeking and false-positive risk is inflated.`,
    );
  }
  if (input.randomizationConfirmed === false) {
    warnings.push(
      "Randomization is not confirmed for this design; treat the comparison as observational — causal claims are unsupported.",
    );
  }
  if (significant && mpe !== null && practicallyImportant === false && verdict !== "INCONCLUSIVE") {
    warnings.push(
      "Statistically significant but the confidence interval does not clear the minimum practical effect; statistical significance is not practical importance.",
    );
  }
  if (verdict === "INCONCLUSIVE") {
    warnings.push(
      "The confidence interval includes zero; the data do not establish a difference in either direction.",
    );
  }

  return {
    controlVariantKey: input.controlVariantKey,
    treatmentVariantKey: input.treatmentVariantKey,
    controlRate: diff.controlRate,
    treatmentRate: diff.treatmentRate,
    absDifference: diff.absDifference,
    relativeLift: diff.relativeLift,
    ciLower: diff.ciLower,
    ciUpper: diff.ciUpper,
    alpha,
    pValue: diff.pValue,
    statisticallySignificant: significant,
    effectSizeH: diff.cohensH,
    minimumPracticalEffectAbs: mpe,
    practicallyImportant,
    verdict,
    warnings,
    assumptions: [
      "Independent observations within and between groups (no unit-level interference).",
      "Counts are raw successes/trials, not percentages.",
      "Normal-approximation intervals (Wilson/Newcombe); bootstrap available for verification.",
      "Causation requires a randomized, uncontaminated assignment — not established by this calculation alone.",
    ],
    calculationVersion: CALCULATION_ENGINE_VERSION,
  };
}

export const evaluateExperimentInputSchema = z
  .object({
    treatmentVariantKey: shortText(64).optional(),
    alpha: z.number().finite().min(0.001).max(0.5).optional(),
    minimumPracticalEffectAbs: z.number().finite().min(0).optional(),
    priorLooks: z.number().int().min(0).max(1000).optional(),
    randomizationConfirmed: z.boolean().optional(),
  })
  .strict();
export type EvaluateExperimentInput = z.infer<typeof evaluateExperimentInputSchema>;

export const evaluateExperimentAnalysisSpecSchema = z
  .object({
    experimentId: idSchema,
    treatmentVariantKey: shortText(64).optional(),
    alpha: z.number().finite().min(0.001).max(0.5).optional(),
    minimumPracticalEffectAbs: z.number().finite().min(0).optional(),
    priorLooks: z.number().int().min(0).max(1000).optional(),
    randomizationConfirmed: z.boolean().optional(),
  })
  .strict();
export type EvaluateExperimentAnalysisSpec = z.infer<typeof evaluateExperimentAnalysisSpecSchema>;

export function validateEvaluateExperimentAnalysisSpec(
  spec: unknown,
): { success: true; data: EvaluateExperimentAnalysisSpec } | { success: false; issues: string[] } {
  const parsed = evaluateExperimentAnalysisSpecSchema.safeParse(spec);
  if (parsed.success) return { success: true, data: parsed.data };
  return {
    success: false,
    issues: parsed.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`),
  };
}

/**
 * 3.14.17 AI analytics agent: tool names are the blueprint's
 * `analytics.*` surface, executed server-side under the
 * caller's permissions. Answers are evidence-grounded: every
 * number in any generated text must appear in tool evidence
 * (within display-rounding tolerance), ISO dates are excluded
 * from that check, and causal phrasing is rejected outright.
 */
export const analyticsToolNameSchema = z.enum([
  "analytics.list_metrics",
  "analytics.get_metric",
  "analytics.query_metric",
  "analytics.compare_periods",
  "analytics.analyze_funnel",
  "analytics.analyze_retention",
  "analytics.compare_segments",
  "analytics.evaluate_experiment",
  "analytics.inspect_data_quality",
  "analytics.generate_chart",
  "analytics.create_report_draft",
]);
export type AnalyticsToolName = z.infer<typeof analyticsToolNameSchema>;

export const executeAnalyticsToolInputSchema = z
  .object({
    tool: analyticsToolNameSchema,
    arguments: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type ExecuteAnalyticsToolInput = z.infer<typeof executeAnalyticsToolInputSchema>;

export const analyticsAgentAskInputSchema = z
  .object({
    question: longText.max(2000),
    metricId: idSchema.optional(),
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
  })
  .strict();
export type AnalyticsAgentAskInput = z.infer<typeof analyticsAgentAskInputSchema>;

export const analyticsEvidenceItemSchema = z
  .object({
    tool: analyticsToolNameSchema,
    metricId: idSchema.nullable(),
    summary: shortText(500),
    numbers: z.array(z.number().finite()).max(64),
  })
  .strict();
export type AnalyticsEvidenceItem = z.infer<typeof analyticsEvidenceItemSchema>;

export const analyticsAgentAnswerSchema = z
  .object({
    answer: longText,
    evidence: z.array(analyticsEvidenceItemSchema).max(16),
    toolsUsed: z.array(analyticsToolNameSchema).max(16),
    grounded: z.boolean(),
    provider: shortText(100),
    limitations: z.array(shortText(300)).max(8),
  })
  .strict();
export type AnalyticsAgentAnswer = z.infer<typeof analyticsAgentAnswerSchema>;

/** Extract display numbers from prose (ISO dates stripped so
 * calendar references never count as metric claims). */
export function extractAnswerNumbers(text: string): number[] {
  const withoutDates = text.replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?\b/g, " ");
  const matches = withoutDates.match(/-?\d[\d,]*(?:\.\d+)?%?/g) ?? [];
  const numbers: number[] = [];
  for (const m of matches) {
    const n = Number(m.replace(/,/g, "").replace(/%$/, ""));
    if (Number.isFinite(n)) numbers.push(n);
  }
  return numbers;
}

/** Every number in the answer must match tool evidence within
 * display tolerance (1-decimal rounding): abs ≤ 0.06 or ≤1%. */
export function answerNumbersGrounded(text: string, evidenceNumbers: number[]): boolean {
  const claimed = extractAnswerNumbers(text);
  return claimed.every((c) =>
    evidenceNumbers.some((e) => Math.abs(c - e) <= 0.06 || Math.abs(c - e) <= Math.abs(e) * 0.01),
  );
}

/** Causal overclaim detector for agent/outcome prose. */
export function containsCausalClaim(text: string): boolean {
  const domain = "(release|launch|change|redesign|experiment|update)";
  const cause = "(caused|because of the|due to the|led to|resulted in|thanks to the)";
  return new RegExp(
    `(\\b${cause}\\b[^.]{0,60}\\b${domain}\\b)|(\\b${domain}\\b[^.]{0,40}\\b${cause}\\b)`,
    "i",
  ).test(text);
}

/**
 * 3.14.21 cross-studio reports: analytics findings become
 * connected DRAFT artifacts (Document / Presentation / Task)
 * via explicit user action. Drafts only — nothing is
 * auto-approved, sent externally, or allowed to change
 * approved product decisions. Every artifact embeds its
 * source lineage in its own content/description.
 */
export const analyticsReportKindSchema = z.enum([
  "OUTCOME_REVIEW",
  "EXPERIMENT_REVIEW",
  "EXECUTIVE_PRESENTATION",
  "INVESTIGATION_TASK",
  "RESEARCH_DRAFT",
]);
export type AnalyticsReportKind = z.infer<typeof analyticsReportKindSchema>;

export const analyticsReportSourceKindSchema = z.enum([
  "OUTCOME_REVIEW",
  "EXPERIMENT",
  "ANALYSIS",
  "ALERT_EVENT",
  "METRIC",
]);
export type AnalyticsReportSourceKind = z.infer<typeof analyticsReportSourceKindSchema>;

export const createAnalyticsReportInputSchema = z
  .object({
    kind: analyticsReportKindSchema,
    sourceEntityId: idSchema,
    title: shortText(200).optional(),
  })
  .strict();
export type CreateAnalyticsReportInput = z.infer<typeof createAnalyticsReportInputSchema>;

export const analyticsReportArtifactDtoSchema = z
  .object({
    kind: analyticsReportKindSchema,
    artifactType: z.enum(["DOCUMENT", "PRESENTATION", "TASK"]),
    artifactId: idSchema,
    title: shortText(200),
    sourceKind: analyticsReportSourceKindSchema,
    sourceEntityId: idSchema,
    lineage: z.array(shortText(500)).max(20),
    status: z.literal("DRAFT"),
  })
  .strict();
export type AnalyticsReportArtifactDto = z.infer<typeof analyticsReportArtifactDtoSchema>;

/**
 * 3.14.22 collaboration & advanced UX: bookmarks, analysis
 * notebook entries, metric inspector, chart explanation, and
 * the product outcome timeline. Comments and review requests
 * reuse the Stage 3.15 collaboration services with additive
 * ANALYSIS/DASHBOARD target types.
 */
export const analyticsBookmarkTargetTypeSchema = z.enum(["ANALYSIS", "DASHBOARD", "METRIC"]);
export type AnalyticsBookmarkTargetType = z.infer<typeof analyticsBookmarkTargetTypeSchema>;

export const createAnalyticsBookmarkInputSchema = z
  .object({
    targetType: analyticsBookmarkTargetTypeSchema,
    targetId: idSchema,
  })
  .strict();
export type CreateAnalyticsBookmarkInput = z.infer<typeof createAnalyticsBookmarkInputSchema>;

export const analyticsBookmarkDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    userId: idSchema,
    targetType: analyticsBookmarkTargetTypeSchema,
    targetId: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type AnalyticsBookmarkDto = z.infer<typeof analyticsBookmarkDtoSchema>;

export const createNotebookEntryInputSchema = z
  .object({
    question: longText,
    metricId: idSchema.optional(),
    analysisId: idSchema.optional(),
    interpretation: longText.optional(),
  })
  .strict();
export type CreateNotebookEntryInput = z.infer<typeof createNotebookEntryInputSchema>;

export const notebookEntryDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    userId: idSchema,
    question: longText,
    metricId: idSchema.nullable(),
    analysisId: idSchema.nullable(),
    resultSummary: longText,
    interpretation: longText.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type NotebookEntryDto = z.infer<typeof notebookEntryDtoSchema>;

export const metricInspectorDtoSchema = z
  .object({
    metric: metricDtoSchema,
    quality: metricQualityReportSchema,
    versions: z.array(metricVersionDtoSchema),
    calculation: z
      .object({
        aggregation: metricAggregationSchema.nullable(),
        timeGrain: metricTimeGrainSchema,
        missingDataBehavior: metricMissingDataSchema,
        numeratorDefinition: longText.nullable(),
        denominatorDefinition: longText.nullable(),
        populationDefinition: longText.nullable(),
      })
      .strict(),
    goals: z
      .object({
        baseline: z.number().finite().nullable(),
        target: z.number().finite().nullable(),
        unit: shortText(64).nullable(),
      })
      .strict(),
  })
  .strict();
export type MetricInspectorDto = z.infer<typeof metricInspectorDtoSchema>;

export const explainChartResultSchema = z
  .object({
    metricId: idSchema,
    explanation: longText,
    evidence: z.array(analyticsEvidenceItemSchema),
    limitations: z.array(shortText(500)).max(20),
    provider: shortText(100),
  })
  .strict();
export type ExplainChartResult = z.infer<typeof explainChartResultSchema>;

export const outcomeTimelineEventKindSchema = z.enum([
  "DECISION",
  "MILESTONE",
  "EXPERIMENT",
  "OUTCOME_REVIEW",
  "METRIC_OBSERVATION",
  "LEARNING",
]);
export type OutcomeTimelineEventKind = z.infer<typeof outcomeTimelineEventKindSchema>;

export const outcomeTimelineEventDtoSchema = z
  .object({
    kind: outcomeTimelineEventKindSchema,
    id: idSchema,
    at: timestampSchema,
    title: shortText(500),
    detail: longText,
  })
  .strict();
export type OutcomeTimelineEventDto = z.infer<typeof outcomeTimelineEventDtoSchema>;

export const analyticsCollabTargetTypeSchema = z.enum(["ANALYSIS", "DASHBOARD"]);
export type AnalyticsCollabTargetType = z.infer<typeof analyticsCollabTargetTypeSchema>;

export const createAnalyticsCommentInputSchema = z
  .object({
    targetType: analyticsCollabTargetTypeSchema,
    targetId: idSchema,
    body: z.string().trim().min(1).max(10000),
    parentId: idSchema.optional(),
  })
  .strict();
export type CreateAnalyticsCommentInput = z.infer<typeof createAnalyticsCommentInputSchema>;

export const requestAnalyticsReviewInputSchema = z
  .object({
    targetType: analyticsCollabTargetTypeSchema,
    targetId: idSchema,
    title: shortText(200),
    summary: longText.optional(),
    reviewerIds: z.array(idSchema).min(1).max(25),
    dueAt: timestampSchema.optional(),
  })
  .strict();
export type RequestAnalyticsReviewInput = z.infer<typeof requestAnalyticsReviewInputSchema>;

export interface MetricQueryTarget {
  aggregation: MetricAggregation;
  missingDataBehavior: MetricMissingData;
  timeGrain: MetricTimeGrain;
}

/**
 * Pure typed query execution (3.14.9 security architecture: no
 * SQL — strict allowlisted spec executed in-process over
 * authorized rows). Segmentation groups by a dimension value
 * (capped at MAX_QUERY_SEGMENTS with an "(other)" lump),
 * filters keep rows whose dimension ∈ values, and period
 * comparison re-runs the preceding equal-length window.
 */
export function executeMetricQuery(
  target: MetricQueryTarget,
  rows: CalcMeasurementShape[],
  spec: MetricQuerySpec,
): MetricQueryResult {
  const grain = spec.groupBy ?? target.timeGrain;
  const fromMs = spec.from ? new Date(spec.from).getTime() : null;
  const toMs = spec.to ? new Date(spec.to).getTime() : null;

  const applyFilters = (list: CalcMeasurementShape[]): CalcMeasurementShape[] => {
    if (!spec.filters?.length) return list;
    return list.filter((r) =>
      spec.filters!.every((f) => f.values.includes(r.dimensions[f.dimension] ?? "")),
    );
  };
  const inWindow = (r: CalcMeasurementShape, lo: number | null, hi: number | null): boolean => {
    const t = new Date(r.periodStart).getTime();
    return (lo === null || t >= lo) && (hi === null || t <= hi);
  };

  const filtered = applyFilters(rows);
  const current = filtered.filter((r) => inWindow(r, fromMs, toMs));
  const compare = Boolean(spec.compareWithPreviousPeriod && fromMs !== null && toMs !== null);
  const prevRows = compare
    ? (() => {
        // Preceding window with the same inclusive period count.
        const count =
          grainPeriodsBetween(
            periodStartOf(new Date(fromMs!), grain),
            periodStartOf(new Date(toMs!), grain),
            grain,
          ) + 1;
        const prevStartMs = addGrainPeriods(
          periodStartOf(new Date(fromMs!), grain),
          grain,
          -count,
        ).getTime();
        return filtered.filter((r) => {
          const t = new Date(r.periodStart).getTime();
          return t >= prevStartMs && t < fromMs!;
        });
      })()
    : [];

  const segmentOf = (r: CalcMeasurementShape): string | null =>
    spec.segmentBy ? (r.dimensions[spec.segmentBy] ?? null) : null;

  const groups = new Map<string, CalcMeasurementShape[]>();
  const labelOf = new Map<string, string | null>();
  for (const r of current) {
    const seg = segmentOf(r);
    const key = seg ?? "";
    labelOf.set(key, seg);
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }

  const sortedKeys = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  const keptKeys = sortedKeys.slice(0, MAX_QUERY_SEGMENTS - 1);
  const lumpedKeys = sortedKeys.slice(MAX_QUERY_SEGMENTS - 1);
  const hasLump = lumpedKeys.length > 0 && spec.segmentBy !== undefined;

  const seriesFor = (list: CalcMeasurementShape[]) =>
    calculateMetricSeries(
      {
        aggregation: target.aggregation,
        missingDataBehavior: target.missingDataBehavior,
        timeGrain: grain,
      },
      list,
    );

  const segments: MetricQuerySegmentResult[] = keptKeys.map((key) => {
    const segRows = groups.get(key)!;
    const seg = labelOf.get(key) ?? null;
    const prevForSeg = compare ? prevRows.filter((r) => segmentOf(r) === seg) : [];
    return {
      segment: seg,
      points: seriesFor(segRows),
      previousPoints: compare ? seriesFor(prevForSeg) : null,
      rowCount: segRows.length,
    };
  });

  if (hasLump) {
    const lumpRows = lumpedKeys.flatMap((k) => groups.get(k)!);
    const lumpSegs = new Set(lumpedKeys.map((k) => labelOf.get(k) ?? null));
    const prevForLump = compare ? prevRows.filter((r) => lumpSegs.has(segmentOf(r))) : [];
    segments.push({
      segment: "(other)",
      points: seriesFor(lumpRows),
      previousPoints: compare ? seriesFor(prevForLump) : null,
      rowCount: lumpRows.length,
    });
  } else if (lumpedKeys.length > 0) {
    // No segmentation but >49 groups cannot happen (single "" group).
  }

  return {
    metricId: spec.metricId,
    aggregation: target.aggregation,
    timeGrain: grain,
    calculationVersion: CALCULATION_ENGINE_VERSION,
    segments,
    rowCount: current.length,
  };
}

/**
 * Pure data-quality evaluation (deterministic for a given dataset
 * and `now`). Score = coverage (60% weight) + freshness (40 when
 * FRESH, 10 when STALE, 0 when EMPTY) − duplicate/invalid penalties,
 * clamped to [0, 100]. Known defects surface in downstream UI
 * instead of silently producing convincing numbers.
 */
export function evaluateMetricDataQuality(input: {
  metricId: string;
  timeGrain: MetricTimeGrain;
  measurements: QualityMeasurementShape[];
  now: string;
  window?: { from: string; to: string };
  staleAfterPeriods?: number;
}): MetricQualityReport {
  const { metricId, timeGrain, measurements, window } = input;
  const now = new Date(input.now);
  const staleAfter = input.staleAfterPeriods ?? 2;
  const checkedAt = now.toISOString();

  const base = {
    metricId,
    checkedAt,
    totalMeasurements: measurements.length,
    expectedPeriods: 0,
    presentPeriods: 0,
    missingPeriodStarts: [] as string[],
    largestGapPeriods: 0,
    duplicateGroups: 0,
    duplicateRows: 0,
    invalidValueCount: 0,
    agePeriods: null as number | null,
    earliestPeriodStart: null as string | null,
    latestPeriodEnd: null as string | null,
  };
  if (measurements.length === 0 && !window) {
    return {
      ...base,
      status: "EMPTY",
      score: 0,
      freshness: "EMPTY",
    };
  }

  const invalidValueCount = measurements.filter((m) => !Number.isFinite(m.value)).length;

  const keyOf = (m: QualityMeasurementShape): string =>
    `${m.periodStart}|${m.periodEnd}|${Object.entries(m.dimensions)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(",")}`;
  const counts = new Map<string, number>();
  for (const m of measurements) counts.set(keyOf(m), (counts.get(keyOf(m)) ?? 0) + 1);
  let duplicateGroups = 0;
  let duplicateRows = 0;
  for (const count of counts.values()) {
    if (count > 1) {
      duplicateGroups += 1;
      duplicateRows += count - 1;
    }
  }

  const present = new Set(
    measurements.map((m) => periodStartOf(new Date(m.periodStart), timeGrain).toISOString()),
  );
  const sorted = [...measurements].sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  const rangeStart = window
    ? periodStartOf(new Date(window.from), timeGrain)
    : periodStartOf(new Date(sorted[0]!.periodStart), timeGrain);
  const rangeEnd = window
    ? periodStartOf(new Date(window.to), timeGrain)
    : periodStartOf(new Date(sorted[sorted.length - 1]!.periodStart), timeGrain);

  const expected: Date[] = [];
  for (
    let cursor = new Date(rangeStart);
    cursor <= rangeEnd;
    cursor = addGrainPeriods(cursor, timeGrain, 1)
  ) {
    expected.push(new Date(cursor));
    if (expected.length > 10_000) break;
  }
  const missingPeriodStarts = expected
    .map((d) => d.toISOString())
    .filter((iso) => !present.has(iso));

  let largestGapPeriods = 0;
  let run = 0;
  for (const iso of expected.map((d) => d.toISOString())) {
    if (present.has(iso)) {
      run = 0;
    } else {
      run += 1;
      largestGapPeriods = Math.max(largestGapPeriods, run);
    }
  }

  const latestPeriodEnd = sorted.length
    ? sorted.reduce((max, m) => (m.periodEnd > max ? m.periodEnd : max), sorted[0]!.periodEnd)
    : null;
  const agePeriods = latestPeriodEnd
    ? Math.max(
        0,
        grainPeriodsBetween(
          periodStartOf(new Date(latestPeriodEnd), timeGrain),
          periodStartOf(now, timeGrain),
          timeGrain,
        ),
      )
    : null;
  const freshness: MetricQualityReport["freshness"] =
    measurements.length === 0
      ? "EMPTY"
      : agePeriods !== null && agePeriods <= staleAfter
        ? "FRESH"
        : "STALE";

  const coverage =
    expected.length > 0 ? (expected.length - missingPeriodStarts.length) / expected.length : 0;
  const rawScore =
    coverage * 60 +
    (freshness === "FRESH" ? 40 : freshness === "STALE" ? 10 : 0) -
    Math.min(20, duplicateRows * 5) -
    Math.min(20, invalidValueCount * 10);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  const status: MetricQualityReport["status"] =
    measurements.length === 0
      ? "EMPTY"
      : missingPeriodStarts.length > 0 ||
          duplicateRows > 0 ||
          invalidValueCount > 0 ||
          freshness === "STALE"
        ? "WARNINGS"
        : "OK";

  return {
    metricId,
    status,
    score,
    totalMeasurements: measurements.length,
    expectedPeriods: expected.length,
    presentPeriods: expected.length - missingPeriodStarts.length,
    missingPeriodStarts,
    largestGapPeriods,
    duplicateGroups,
    duplicateRows,
    invalidValueCount,
    freshness,
    agePeriods,
    earliestPeriodStart: sorted[0]?.periodStart ?? null,
    latestPeriodEnd,
    checkedAt,
  };
}
