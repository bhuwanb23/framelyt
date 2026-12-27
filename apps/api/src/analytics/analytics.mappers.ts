import type {
  AnalysisDto,
  AnalyticsConnectorConfig,
  DashboardDto,
  DashboardWidget,
  DataImportDto,
  DataSourceDto,
  MeasurementDto,
  MetricDto,
  MetricTimeGrain,
  MetricVersionDto,
  SegmentDefinition,
  SegmentDto,
  ExperimentDto,
  ExperimentResultDto,
  ExperimentVariant,
  OutcomeReviewDto,
  LearningDto,
  AlertRuleDto,
  AlertEventDto,
  AnalyticsBookmarkDto,
  NotebookEntryDto,
  AlertOperator,
  DataSourceStatus,
} from "@onesource/shared";

/**
 * Stage 3.14.1/3.14.2: row → DTO mappers. Canonical metric
 * definitions live on METRIC ProductEntity rows; everything else
 * is an analytics side table with loose ids.
 */

export interface MetricEntityRow {
  id: string;
  projectId: string;
  title: string;
  payloadJson: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

interface MetricPayloadShape {
  metricName?: string;
  definition?: string;
  baseline?: number;
  target?: number;
  unit?: string;
  description?: string;
  key?: string;
  category?: string;
  numeratorDefinition?: string;
  denominatorDefinition?: string;
  aggregation?: string;
  timeGrain?: string;
  timezone?: string;
  populationDefinition?: string;
  missingDataBehavior?: string;
  sourceKind?: string;
  dependsOnMetricIds?: string[];
  definitionVersion?: number;
  ownerId?: string | null;
}

export function parseMetricPayload(payloadJson: string): MetricPayloadShape {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    return parsed && typeof parsed === "object" ? (parsed as MetricPayloadShape) : {};
  } catch {
    return {};
  }
}

const TIME_GRAINS = ["HOUR", "DAY", "WEEK", "MONTH", "QUARTER"] as const;
const MISSING_BEHAVIORS = ["EXCLUDE", "ZERO", "CARRY_FORWARD", "NULL"] as const;
const SOURCE_KINDS = ["MANUAL", "IMPORT", "CONNECTOR", "COMPUTED"] as const;
const CATEGORIES = [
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
  "SUM",
  "AVERAGE",
  "MIN",
  "MAX",
  "COUNT",
  "RATIO",
  "LAST",
  "PCT_CHANGE",
] as const;

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | null {
  return value !== undefined && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function toMetricDto(row: MetricEntityRow): MetricDto {
  const p = parseMetricPayload(row.payloadJson);
  return {
    id: row.id,
    projectId: row.projectId,
    key: p.key ?? null,
    name: p.metricName ?? row.title,
    description: p.description ?? null,
    definition: p.definition ?? "",
    category: pick(p.category, CATEGORIES),
    numeratorDefinition: p.numeratorDefinition ?? null,
    denominatorDefinition: p.denominatorDefinition ?? null,
    aggregation: pick(p.aggregation, AGGREGATIONS),
    timeGrain: (pick(p.timeGrain, TIME_GRAINS) ?? "DAY") as MetricTimeGrain,
    timezone: p.timezone ?? null,
    populationDefinition: p.populationDefinition ?? null,
    missingDataBehavior: pick(p.missingDataBehavior, MISSING_BEHAVIORS) ?? "EXCLUDE",
    sourceKind: pick(p.sourceKind, SOURCE_KINDS) ?? "MANUAL",
    unit: p.unit ?? null,
    baseline: typeof p.baseline === "number" ? p.baseline : null,
    target: typeof p.target === "number" ? p.target : null,
    dependsOnMetricIds: Array.isArray(p.dependsOnMetricIds) ? p.dependsOnMetricIds : [],
    ownerId: p.ownerId ?? null,
    definitionVersion: typeof p.definitionVersion === "number" ? p.definitionVersion : 1,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface MetricVersionRow {
  id: string;
  metricId: string;
  version: number;
  definitionJson: string;
  createdById: string | null;
  createdAt: Date;
}

export function toMetricVersionDto(row: MetricVersionRow): MetricVersionDto {
  let definition: MetricVersionDto["definition"] = {
    definition: "",
    numeratorDefinition: null,
    denominatorDefinition: null,
    aggregation: null,
    timeGrain: null,
    timezone: null,
    populationDefinition: null,
    missingDataBehavior: null,
  };
  try {
    const parsed = JSON.parse(row.definitionJson) as Partial<MetricVersionDto["definition"]>;
    definition = {
      definition: parsed.definition ?? "",
      numeratorDefinition: parsed.numeratorDefinition ?? null,
      denominatorDefinition: parsed.denominatorDefinition ?? null,
      aggregation: pick(parsed.aggregation ?? undefined, AGGREGATIONS),
      timeGrain: pick(parsed.timeGrain ?? undefined, TIME_GRAINS),
      timezone: parsed.timezone ?? null,
      populationDefinition: parsed.populationDefinition ?? null,
      missingDataBehavior: pick(parsed.missingDataBehavior ?? undefined, MISSING_BEHAVIORS),
    };
  } catch {
    // keep defaults
  }
  return {
    id: row.id,
    metricId: row.metricId,
    version: row.version,
    definition,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface MeasurementRow {
  id: string;
  metricId: string;
  projectId: string;
  periodStart: Date;
  periodEnd: Date;
  timeGrain: string;
  value: number;
  numerator: number | null;
  denominator: number | null;
  dimensionsJson: string;
  source: string;
  dataSourceId: string | null;
  createdById: string | null;
  createdAt: Date;
}

export function toMeasurementDto(row: MeasurementRow): MeasurementDto {
  let dimensions: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(row.dimensionsJson);
    if (parsed && typeof parsed === "object") dimensions = parsed as Record<string, string>;
  } catch {
    // keep {}
  }
  return {
    id: row.id,
    metricId: row.metricId,
    projectId: row.projectId,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    timeGrain: (pick(row.timeGrain, TIME_GRAINS) ?? "DAY") as MetricTimeGrain,
    value: row.value,
    numerator: row.numerator,
    denominator: row.denominator,
    dimensions,
    source: (["MANUAL", "IMPORT", "CONNECTOR", "COMPUTED"] as const).includes(
      row.source as MeasurementDto["source"],
    )
      ? (row.source as MeasurementDto["source"])
      : "MANUAL",
    dataSourceId: row.dataSourceId,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface DataSourceRow {
  id: string;
  projectId: string;
  kind: string;
  name: string;
  status: string;
  configJson: string;
  lastSyncAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const DATA_SOURCE_KINDS = [
  "MANUAL",
  "CSV_IMPORT",
  "POSTHOG",
  "MIXPANEL",
  "AMPLITUDE",
  "GA4",
  "CLARITY",
] as const;

export function toDataSourceDto(row: DataSourceRow): DataSourceDto {
  let config: AnalyticsConnectorConfig = {};
  try {
    const parsed: unknown = JSON.parse(row.configJson);
    if (parsed && typeof parsed === "object") config = parsed as AnalyticsConnectorConfig;
  } catch {
    // keep {}
  }
  return {
    id: row.id,
    projectId: row.projectId,
    kind: pick(row.kind, DATA_SOURCE_KINDS) ?? "MANUAL",
    name: row.name,
    status: row.status === "DISABLED" ? "DISABLED" : "ACTIVE",
    config: {
      ...(config.host !== undefined ? { host: config.host } : {}),
      ...(config.projectRef !== undefined ? { projectRef: config.projectRef } : {}),
      ...(config.credentialEnvRef !== undefined
        ? { credentialEnvRef: config.credentialEnvRef }
        : {}),
    },
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface AnalysisRow {
  id: string;
  projectId: string;
  title: string;
  kind: string;
  specJson: string;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const ANALYSIS_KINDS = [
  "QUERY",
  "FUNNEL",
  "RETENTION",
  "ENGAGEMENT",
  "COMPARISON",
  "EXPERIMENT",
  "OUTCOME",
] as const;

export function toAnalysisDto(row: AnalysisRow): AnalysisDto {
  let spec: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(row.specJson);
    if (parsed && typeof parsed === "object") spec = parsed as Record<string, unknown>;
  } catch {
    // keep {}
  }
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    kind: pick(row.kind, ANALYSIS_KINDS) ?? "QUERY",
    spec,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface DataImportRow {
  id: string;
  projectId: string;
  dataSourceId: string | null;
  format: string;
  status: string;
  rowCount: number;
  acceptedCount: number;
  rejectedCount: number;
  contentHash: string | null;
  schemaVersion: number;
  error: string | null;
  createdById: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

export function toDataImportDto(row: DataImportRow): DataImportDto {
  return {
    id: row.id,
    projectId: row.projectId,
    dataSourceId: row.dataSourceId,
    format: row.format === "JSON" || row.format === "MANUAL_SYNC" ? row.format : "CSV",
    status: row.status === "FAILED" || row.status === "PENDING" ? row.status : "COMPLETED",
    rowCount: row.rowCount,
    acceptedCount: row.acceptedCount,
    rejectedCount: row.rejectedCount,
    error: row.error,
    contentHash: row.contentHash,
    schemaVersion: row.schemaVersion ?? 1,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export interface DashboardRow {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  widgetsJson: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export function toDashboardDto(row: DashboardRow): DashboardDto {
  let widgets: DashboardWidget[] = [];
  try {
    const parsed: unknown = JSON.parse(row.widgetsJson);
    if (Array.isArray(parsed)) widgets = parsed as DashboardWidget[];
  } catch {
    // keep []
  }
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    widgets,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface SegmentRow {
  id: string;
  projectId: string;
  key: string;
  name: string;
  definitionJson: string;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toSegmentDto(row: SegmentRow): SegmentDto {
  let definition: SegmentDefinition = { filters: [] };
  try {
    const parsed: unknown = JSON.parse(row.definitionJson);
    if (parsed && typeof parsed === "object") definition = parsed as SegmentDefinition;
  } catch {
    // keep empty definition
  }
  return {
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    name: row.name,
    definition,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface ExperimentRow {
  id: string;
  projectId: string;
  key: string;
  name: string;
  hypothesis: string;
  metricId: string | null;
  status: string;
  variantsJson: string;
  startsAt: Date | null;
  endsAt: Date | null;
  targetPopulation: string | null;
  controlKey: string | null;
  primaryMetricId: string | null;
  guardrailMetricIdsJson: string | null;
  assignmentMethod: string | null;
  plannedSampleSize: number | null;
  successCriteria: string | null;
  decisionEntityId: string | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toExperimentDto(row: ExperimentRow): ExperimentDto {
  let variants: ExperimentVariant[] = [];
  try {
    const parsed: unknown = JSON.parse(row.variantsJson);
    if (Array.isArray(parsed)) variants = parsed as ExperimentVariant[];
  } catch {
    // keep []
  }
  let guardrailMetricIds: string[] = [];
  try {
    const parsed: unknown = row.guardrailMetricIdsJson
      ? JSON.parse(row.guardrailMetricIdsJson)
      : [];
    if (Array.isArray(parsed)) guardrailMetricIds = parsed as string[];
  } catch {
    // keep []
  }
  return {
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    name: row.name,
    hypothesis: row.hypothesis,
    metricId: row.metricId,
    status: row.status as ExperimentDto["status"],
    variants,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    targetPopulation: row.targetPopulation,
    controlKey: row.controlKey,
    primaryMetricId: row.primaryMetricId,
    guardrailMetricIds,
    assignmentMethod: row.assignmentMethod as ExperimentDto["assignmentMethod"],
    plannedSampleSize: row.plannedSampleSize,
    successCriteria: row.successCriteria,
    decisionEntityId: row.decisionEntityId,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface ExperimentResultRow {
  id: string;
  experimentId: string;
  variantKey: string;
  metricId: string | null;
  sampleSize: number;
  numerator: number | null;
  denominator: number | null;
  value: number;
  statsJson: string | null;
  computedAt: Date;
}

export function toExperimentResultDto(row: ExperimentResultRow): ExperimentResultDto {
  let stats: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = row.statsJson ? JSON.parse(row.statsJson) : null;
    if (parsed && typeof parsed === "object") stats = parsed as Record<string, unknown>;
  } catch {
    // keep null
  }
  return {
    id: row.id,
    experimentId: row.experimentId,
    variantKey: row.variantKey,
    metricId: row.metricId,
    sampleSize: row.sampleSize,
    numerator: row.numerator,
    denominator: row.denominator,
    value: row.value,
    stats,
    computedAt: row.computedAt.toISOString(),
  };
}

export interface OutcomeReviewRow {
  id: string;
  projectId: string;
  decisionEntityId: string;
  metricId: string;
  baselineValue: number | null;
  currentValue: number | null;
  deltaPct: number | null;
  verdict: string | null;
  summary: string | null;
  desiredDirection: string | null;
  targetValue: number | null;
  targetDeltaPct: number | null;
  limitationsJson: string | null;
  createdById: string | null;
  createdAt: Date;
}

export function toOutcomeReviewDto(row: OutcomeReviewRow): OutcomeReviewDto {
  let limitations: string[] = [];
  try {
    const parsed: unknown = row.limitationsJson ? JSON.parse(row.limitationsJson) : [];
    if (Array.isArray(parsed)) limitations = parsed as string[];
  } catch {
    // keep []
  }
  return {
    id: row.id,
    projectId: row.projectId,
    decisionEntityId: row.decisionEntityId,
    metricId: row.metricId,
    baselineValue: row.baselineValue,
    currentValue: row.currentValue,
    deltaPct: row.deltaPct,
    verdict: row.verdict as OutcomeReviewDto["verdict"],
    summary: row.summary,
    desiredDirection: row.desiredDirection as OutcomeReviewDto["desiredDirection"],
    targetValue: row.targetValue,
    targetDeltaPct: row.targetDeltaPct,
    limitations,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface LearningRow {
  id: string;
  projectId: string;
  title: string;
  conclusion: string;
  evidenceJson: string;
  decisionEntityId: string | null;
  metricEntityId: string | null;
  nextAction: string | null;
  ownerId: string | null;
  hypothesis: string | null;
  expectedOutcome: string | null;
  observedResult: string | null;
  interpretation: string | null;
  limitations: string | null;
  confidence: string | null;
  reviewerId: string | null;
  reviewDueAt: Date | null;
  outcomeReviewId: string | null;
  experimentId: string | null;
  status: string;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toLearningDto(row: LearningRow): LearningDto {
  let evidenceEntityIds: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.evidenceJson || "[]");
    if (Array.isArray(parsed)) evidenceEntityIds = parsed as string[];
  } catch {
    // keep []
  }
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    conclusion: row.conclusion,
    evidenceEntityIds,
    decisionEntityId: row.decisionEntityId,
    metricEntityId: row.metricEntityId,
    nextAction: row.nextAction,
    ownerId: row.ownerId,
    hypothesis: row.hypothesis,
    expectedOutcome: row.expectedOutcome,
    observedResult: row.observedResult,
    interpretation: row.interpretation,
    limitations: row.limitations,
    confidence: row.confidence as LearningDto["confidence"],
    reviewerId: row.reviewerId,
    reviewDueAt: row.reviewDueAt?.toISOString() ?? null,
    outcomeReviewId: row.outcomeReviewId,
    experimentId: row.experimentId,
    status: row.status as LearningDto["status"],
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface AlertRuleRow {
  id: string;
  projectId: string;
  metricId: string;
  title: string;
  operator: string;
  threshold: number;
  windowDays: number;
  status: string;
  cooldownHours: number;
  lastTriggeredAt: Date | null;
  createdAt: Date;
}

export interface AlertEventRow {
  id: string;
  alertRuleId: string;
  projectId: string;
  metricId: string;
  operator: string;
  threshold: number;
  observedValue: number | null;
  dedupKey: string;
  summary: string;
  triggeredAt: Date;
  acknowledgedAt: Date | null;
  acknowledgedById: string | null;
}

export function toAlertRuleDto(row: AlertRuleRow): AlertRuleDto {
  return {
    id: row.id,
    projectId: row.projectId,
    metricId: row.metricId,
    title: row.title,
    operator: row.operator as AlertOperator,
    threshold: row.threshold,
    windowDays: row.windowDays,
    status: row.status as DataSourceStatus,
    lastTriggeredAt: row.lastTriggeredAt?.toISOString() ?? null,
    cooldownHours: row.cooldownHours,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toAlertEventDto(row: AlertEventRow): AlertEventDto {
  return {
    id: row.id,
    alertRuleId: row.alertRuleId,
    projectId: row.projectId,
    metricId: row.metricId,
    operator: row.operator as AlertOperator,
    threshold: row.threshold,
    observedValue: row.observedValue,
    dedupKey: row.dedupKey,
    summary: row.summary,
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    acknowledgedById: row.acknowledgedById,
    triggeredAt: row.triggeredAt.toISOString(),
  };
}

export interface BookmarkRow {
  id: string;
  projectId: string;
  userId: string;
  targetType: string;
  targetId: string;
  createdAt: Date;
}

export interface NotebookEntryRow {
  id: string;
  projectId: string;
  userId: string;
  question: string;
  metricId: string | null;
  analysisId: string | null;
  resultSummary: string;
  interpretation: string | null;
  createdAt: Date;
}

export function toBookmarkDto(row: BookmarkRow): AnalyticsBookmarkDto {
  return {
    id: row.id,
    projectId: row.projectId,
    userId: row.userId,
    targetType: row.targetType as AnalyticsBookmarkDto["targetType"],
    targetId: row.targetId,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toNotebookEntryDto(row: NotebookEntryRow): NotebookEntryDto {
  return {
    id: row.id,
    projectId: row.projectId,
    userId: row.userId,
    question: row.question,
    metricId: row.metricId,
    analysisId: row.analysisId,
    resultSummary: row.resultSummary,
    interpretation: row.interpretation,
    createdAt: row.createdAt.toISOString(),
  };
}
