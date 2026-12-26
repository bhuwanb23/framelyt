import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import {
  metricAggregationSchema,
  metricCategorySchema,
  metricMissingDataSchema,
  metricSourceKindSchema,
  metricTimeGrainSchema,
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
  })
  .strict();
export type CreateMetricInput = z.infer<typeof createMetricInputSchema>;

export const updateMetricInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    name: shortText(200).optional(),
    description: longText.optional(),
    definition: longText.optional(),
    category: metricCategorySchema.optional(),
    numeratorDefinition: longText.optional(),
    denominatorDefinition: longText.optional(),
    aggregation: metricAggregationSchema.optional(),
    timeGrain: metricTimeGrainSchema.optional(),
    timezone: shortText(64).optional(),
    populationDefinition: longText.optional(),
    missingDataBehavior: metricMissingDataSchema.optional(),
    sourceKind: metricSourceKindSchema.optional(),
    unit: shortText(64).optional(),
    baseline: z.number().finite().nullable().optional(),
    target: z.number().finite().nullable().optional(),
    dependsOnMetricIds: z.array(idSchema).max(20).optional(),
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

export const experimentStatusSchema = z.enum(["DRAFT", "RUNNING", "COMPLETED", "ARCHIVED"]);
export type ExperimentStatus = z.infer<typeof experimentStatusSchema>;

export const createExperimentInputSchema = z
  .object({
    key: metricKeySchema,
    name: shortText(200),
    hypothesis: longText,
    metricId: idSchema.optional(),
    variants: z.array(experimentVariantSchema).min(2).max(10),
    startsAt: timestampSchema.optional(),
    endsAt: timestampSchema.optional(),
  })
  .strict();
export type CreateExperimentInput = z.infer<typeof createExperimentInputSchema>;

export const experimentDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    key: metricKeySchema,
    name: shortText(200),
    hypothesis: longText,
    metricId: idSchema.nullable(),
    status: experimentStatusSchema,
    variants: z.array(experimentVariantSchema),
    startsAt: timestampSchema.nullable(),
    endsAt: timestampSchema.nullable(),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type ExperimentDto = z.infer<typeof experimentDtoSchema>;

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

export const outcomeVerdictSchema = z.enum(["SUCCEEDED", "FAILED", "INCONCLUSIVE", "MIXED"]);
export type OutcomeVerdict = z.infer<typeof outcomeVerdictSchema>;

export const createOutcomeReviewInputSchema = z
  .object({
    decisionEntityId: idSchema,
    metricId: idSchema,
    baselinePeriodStart: timestampSchema,
    baselinePeriodEnd: timestampSchema,
    currentPeriodStart: timestampSchema,
    currentPeriodEnd: timestampSchema,
    successCriteria: longText.optional(),
  })
  .strict();
export type CreateOutcomeReviewInput = z.infer<typeof createOutcomeReviewInputSchema>;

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
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
  })
  .strict();
export type OutcomeReviewDto = z.infer<typeof outcomeReviewDtoSchema>;

// ── Product learnings ──────────────────────────────────────────

export const createLearningInputSchema = z
  .object({
    title: shortText(200),
    conclusion: longText,
    evidenceEntityIds: z.array(idSchema).max(20).optional(),
    decisionEntityId: idSchema.optional(),
    metricEntityId: idSchema.optional(),
    nextAction: longText.optional(),
    ownerId: idSchema.optional(),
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
    status: z.enum(["ACTIVE", "ARCHIVED"]),
    createdById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type LearningDto = z.infer<typeof learningDtoSchema>;

// ── Alert rules ────────────────────────────────────────────────

export const alertOperatorSchema = z.enum(["GT", "LT", "GTE", "LTE", "PCT_CHANGE"]);
export type AlertOperator = z.infer<typeof alertOperatorSchema>;

export const createAlertRuleInputSchema = z
  .object({
    metricId: idSchema,
    title: shortText(200),
    operator: alertOperatorSchema,
    threshold: z.number().finite(),
    windowDays: z.number().int().min(1).max(366),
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
    createdAt: timestampSchema,
  })
  .strict();
export type AlertRuleDto = z.infer<typeof alertRuleDtoSchema>;
