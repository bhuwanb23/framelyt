import { createHash, randomUUID } from "node:crypto";
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Optional,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  CALCULATION_ENGINE_VERSION,
  IMPORT_SCHEMA_VERSION,
  calculateMetricSeries,
  executeFunnel,
  executeMetricQuery,
  executeRetention,
  executeFeatureAdoption,
  executeSegmentComparison,
  validateFunnelAnalysisSpec,
  validateRetentionAnalysisSpec,
  validateFeatureAdoptionAnalysisSpec,
  validateSegmentComparisonAnalysisSpec,
  canTransitionExperiment,
  evaluateProportionExperiment,
  validateEvaluateExperimentAnalysisSpec,
  answerNumbersGrounded,
  containsCausalClaim,
  classifyOutcome,
  evaluateAlertRule as evaluateAlertRulePure,
  validateOutcomeAnalysisSpec,
  validateMetricQuerySpec,
  calculateMetricValue,
  evaluateMetricDataQuality,
  evaluateMetricDefinitionCompleteness,
  findMetricDependencyCycle,
  parseEntityPayload,
  parseMeasurementCsv,
  parseMeasurementJson,
  addGrainPeriods,
  grainPeriodsBetween,
  periodStartOf,
  type AnalysisDto,
  type AnalyticsConnectorConfig,
  type ConnectionValidationDto,
  type CreateAnalysisInput,
  type CreateDashboardInput,
  type DashboardDto,
  type DashboardWidget,
  type UpdateDashboardInput,
  type FunnelQueryInput,
  type FunnelResult,
  type RetentionQueryInput,
  type RetentionResult,
  type FeatureAdoptionQueryInput,
  type FeatureAdoptionResult,
  type CreateSegmentInput,
  type SegmentDto,
  type SegmentComparisonQueryInput,
  type SegmentComparisonResult,
  type CreateAnalyticsExperimentInput,
  type ExperimentDto,
  type ExperimentResultDto,
  type TransitionExperimentInput,
  type CreateExperimentResultInput,
  type EvaluateExperimentInput,
  type ExperimentEvaluation,
  type AnalyticsAgentAnswer,
  type AnalyticsAgentAskInput,
  type AnalyticsEvidenceItem,
  type ExecuteAnalyticsToolInput,
  type CreateOutcomeReviewInput,
  type OutcomeReviewDto,
  type CreateLearningInput,
  type LearningDto,
  type CreateAlertRuleInput,
  type AlertRuleDto,
  type AlertEventDto,
  type AlertEvaluationResult,
  type CreateAnalyticsReportInput,
  type AnalyticsReportArtifactDto,
  type CreateAnalyticsBookmarkInput,
  type AnalyticsBookmarkDto,
  type CreateNotebookEntryInput,
  type NotebookEntryDto,
  type MetricInspectorDto,
  type ExplainChartResult,
  type OutcomeTimelineEventDto,
  type CommentDto,
  type ReviewRequestDto,
  type MetricExportQuery,
  type MetricQueryResult,
  type MetricQuerySpec,
  type CreateDataSourceInput,
  type CreateMetricInput,
  type DataImportDto,
  type DataSourceDto,
  type DatasetDescriptor,
  type ImportMeasurementsInput,
  type MeasurementDto,
  type MeasurementImportResult,
  type MeasurementListQuery,
  type MetricDefinitionReport,
  type MetricCalculationResult,
  type MetricDto,
  type MetricQualityQuery,
  type MetricSeriesQuery,
  type MetricSeriesResult,
  type MetricQualityReport,
  type MetricTimeGrain,
  type MetricVersionDto,
  type RecordMeasurementInput,
  type SyncMeasurementsInput,
  type SyncResultDto,
  type UpdateMetricInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { AiGatewayService } from "../ai/ai.service.js";
import { DocumentsService } from "../documents/documents.service.js";
import { PresentationsService } from "../presentations/presentations.service.js";
import { TasksService } from "../tasks/tasks.service.js";
import { CommentsService } from "../collaboration/comments.service.js";
import { ReviewsService } from "../collaboration/reviews.service.js";
import {
  ConnectorHttpError,
  ConnectorNotConfiguredError,
  getConnectorAdapter,
  type AnalyticsConnectorAdapter,
} from "./analytics-connector.js";
import {
  parseMetricPayload,
  toAnalysisDto,
  toDashboardDto,
  toDataImportDto,
  toDataSourceDto,
  toMeasurementDto,
  toMetricDto,
  toMetricVersionDto,
  toSegmentDto,
  toExperimentDto,
  toExperimentResultDto,
  toOutcomeReviewDto,
  toLearningDto,
  toAlertRuleDto,
  toAlertEventDto,
  toBookmarkDto,
  toNotebookEntryDto,
  type BookmarkRow,
  type NotebookEntryRow,
  type AlertRuleRow,
  type AlertEventRow,
  type AnalysisRow,
  type DashboardRow,
  type DataImportRow,
  type DataSourceRow,
  type MeasurementRow,
  type MetricEntityRow,
  type MetricVersionRow,
  type SegmentRow,
  type ExperimentRow,
  type ExperimentResultRow,
  type OutcomeReviewRow,
  type LearningRow,
} from "./analytics.mappers.js";

/**
 * Stage 3.14.1/3.14.2: analytics foundation service. Canonical
 * metric definitions are METRIC ProductEntity rows (payload
 * extended additively); definition-bearing changes create a new
 * AnalyticsMetricVersion row and bump definitionVersion so
 * history is never rewritten. Measurements and data sources are
 * side tables. Query/calculation/intelligence services land in
 * later waves (3.14.8+).
 */

const MAX_METRIC_PAYLOAD_BYTES = 256 * 1024;
const METRIC_CONFLICT = "Metric was modified by someone else. Reload and retry.";

const DEFINITION_FIELDS = [
  "definition",
  "numeratorDefinition",
  "denominatorDefinition",
  "aggregation",
  "timeGrain",
  "timezone",
  "populationDefinition",
  "missingDataBehavior",
] as const;

function setOrDelete(record: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) record[key] = value;
}

function assertPayloadSize(payload: unknown): void {
  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > MAX_METRIC_PAYLOAD_BYTES) {
    throw new PayloadTooLargeException("Metric definition is too large.");
  }
}

/** Period end default: start + one grain (UTC arithmetic). */
export function defaultPeriodEnd(start: Date, grain: MetricTimeGrain): Date {
  const end = new Date(start);
  switch (grain) {
    case "HOUR":
      end.setUTCHours(end.getUTCHours() + 1);
      break;
    case "DAY":
      end.setUTCDate(end.getUTCDate() + 1);
      break;
    case "WEEK":
      end.setUTCDate(end.getUTCDate() + 7);
      break;
    case "MONTH":
      end.setUTCMonth(end.getUTCMonth() + 1);
      break;
    case "QUARTER":
      end.setUTCMonth(end.getUTCMonth() + 3);
      break;
  }
  return end;
}

@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(PresentationsService) private readonly presentations: PresentationsService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(CommentsService) private readonly comments: CommentsService,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
    @Optional() @Inject(AiGatewayService) private readonly ai?: AiGatewayService,
  ) {}

  private async writeAudit(
    actorId: string,
    action: string,
    entityId: string,
    workspaceId: string,
    metadata: Record<string, unknown>,
    entity = "metric",
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        action,
        entity,
        entityId,
        workspaceId,
        actorId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  private async loadMetricRow(projectId: string, metricId: string): Promise<MetricEntityRow> {
    const row = await prisma.productEntity.findFirst({
      where: { id: metricId, projectId, type: "METRIC" },
    });
    if (!row) throw new NotFoundException("Metric not found in this project.");
    return row as unknown as MetricEntityRow;
  }

  private async assertKeyAvailable(
    projectId: string,
    key: string,
    excludeId?: string,
  ): Promise<void> {
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "METRIC" },
      select: { id: true, payloadJson: true },
    });
    const clash = rows.some(
      (r) => r.id !== excludeId && parseMetricPayload(r.payloadJson).key === key,
    );
    if (clash) {
      throw new ConflictException(`A metric with key "${key}" already exists in this project.`);
    }
  }

  /** Project metric dependency graph from payloads (3.14.4). */
  private async dependencyGraph(
    projectId: string,
  ): Promise<Array<{ id: string; dependsOnMetricIds: string[] }>> {
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "METRIC" },
      select: { id: true, payloadJson: true },
    });
    return rows.map((r) => ({
      id: r.id,
      dependsOnMetricIds: parseMetricPayload(r.payloadJson).dependsOnMetricIds ?? [],
    }));
  }

  /**
   * 3.14.4: reject unknown/self dependencies and cycles. When
   * `tentativeMetricId` is set, its outgoing edges are replaced
   * by `deps` for the cycle check (update path).
   */
  private async assertDependenciesValid(
    projectId: string,
    deps: string[],
    tentativeMetricId?: string,
  ): Promise<void> {
    const graph = await this.dependencyGraph(projectId);
    const known = new Set(graph.map((g) => g.id));
    if (tentativeMetricId && deps.includes(tentativeMetricId)) {
      throw new BadRequestException("A metric cannot depend on itself.");
    }
    const unknown = deps.filter((d) => !known.has(d));
    if (unknown.length > 0) {
      throw new BadRequestException(`Unknown metric dependencies: ${unknown.join(", ")}.`);
    }
    if (tentativeMetricId) {
      const tentative = graph.map((g) =>
        g.id === tentativeMetricId ? { id: g.id, dependsOnMetricIds: deps } : g,
      );
      const cycle = findMetricDependencyCycle(tentative);
      if (cycle) {
        throw new BadRequestException(`Metric dependency cycle detected: ${cycle.join(" → ")}.`);
      }
    }
  }

  private definitionSnapshot(payload: Record<string, unknown>): Record<string, unknown> {
    const snapshot: Record<string, unknown> = {};
    for (const field of DEFINITION_FIELDS) {
      snapshot[field] = payload[field] ?? null;
    }
    return snapshot;
  }

  async createMetric(
    userId: string,
    projectId: string,
    input: CreateMetricInput,
  ): Promise<MetricDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create metrics");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before creating metrics.");
    }
    await this.assertKeyAvailable(projectId, input.key);
    if (input.dependsOnMetricIds && input.dependsOnMetricIds.length > 0) {
      await this.assertDependenciesValid(projectId, input.dependsOnMetricIds);
    }

    const payload: Record<string, unknown> = {
      metricName: input.name,
      definition: input.definition,
      key: input.key,
      timeGrain: input.timeGrain,
      missingDataBehavior: input.missingDataBehavior,
      sourceKind: input.sourceKind,
      definitionVersion: 1,
    };
    setOrDelete(payload, "description", input.description);
    setOrDelete(payload, "category", input.category);
    setOrDelete(payload, "numeratorDefinition", input.numeratorDefinition);
    setOrDelete(payload, "denominatorDefinition", input.denominatorDefinition);
    setOrDelete(payload, "aggregation", input.aggregation);
    setOrDelete(payload, "timezone", input.timezone);
    setOrDelete(payload, "populationDefinition", input.populationDefinition);
    setOrDelete(payload, "unit", input.unit);
    setOrDelete(payload, "baseline", input.baseline);
    setOrDelete(payload, "target", input.target);
    setOrDelete(payload, "dependsOnMetricIds", input.dependsOnMetricIds);
    setOrDelete(payload, "ownerId", input.ownerId);
    assertPayloadSize(payload);

    const parsed = parseEntityPayload("METRIC", payload);
    const row = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId,
        type: "METRIC",
        title: input.name,
        status: "ACTIVE",
        payloadJson: JSON.stringify(parsed),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    const typed = row as unknown as MetricEntityRow;
    await prisma.analyticsMetricVersion.create({
      data: {
        metricId: typed.id,
        version: 1,
        definitionJson: JSON.stringify(this.definitionSnapshot(payload)),
        createdById: userId,
      },
    });
    await this.writeAudit(userId, "metric.created", typed.id, project.workspaceId, {
      key: input.key,
      definitionVersion: 1,
    });
    return toMetricDto(typed);
  }

  async listMetrics(userId: string, projectId: string): Promise<MetricDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "METRIC" },
      orderBy: { createdAt: "asc" },
    });
    return (rows as unknown as MetricEntityRow[]).map(toMetricDto);
  }

  async getMetric(userId: string, projectId: string, metricId: string): Promise<MetricDto> {
    await this.authz.assertProjectAccess(userId, projectId);
    return toMetricDto(await this.loadMetricRow(projectId, metricId));
  }

  async updateMetric(
    userId: string,
    projectId: string,
    metricId: string,
    input: UpdateMetricInput,
  ): Promise<MetricDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "update metrics");
    const row = await this.loadMetricRow(projectId, metricId);
    if (row.version !== input.expectedVersion) {
      throw new ConflictException(METRIC_CONFLICT);
    }

    const current = parseMetricPayload(row.payloadJson) as Record<string, unknown>;
    const next: Record<string, unknown> = { ...current };
    const assign = (key: string, value: unknown) => {
      if (value === undefined) return;
      if (value === null) delete next[key];
      else next[key] = value;
    };
    assign("metricName", input.name);
    assign("description", input.description);
    assign("category", input.category);
    assign("unit", input.unit);
    assign("baseline", input.baseline);
    assign("target", input.target);
    assign("dependsOnMetricIds", input.dependsOnMetricIds);
    // Ownership is not definition-bearing (no version bump).
    assign("ownerId", input.ownerId);
    // Definition-bearing fields.
    assign("definition", input.definition);
    assign("numeratorDefinition", input.numeratorDefinition);
    assign("denominatorDefinition", input.denominatorDefinition);
    assign("aggregation", input.aggregation);
    assign("timeGrain", input.timeGrain);
    assign("timezone", input.timezone);
    assign("populationDefinition", input.populationDefinition);
    assign("missingDataBehavior", input.missingDataBehavior);
    assign("sourceKind", input.sourceKind);

    const before = JSON.stringify(this.definitionSnapshot(current));
    const after = JSON.stringify(this.definitionSnapshot(next));
    const definitionChanged = before !== after;

    if (definitionChanged) {
      const currentVersion =
        typeof current.definitionVersion === "number" ? current.definitionVersion : 1;
      next.definitionVersion = currentVersion + 1;
    }
    assertPayloadSize(next);
    const nextDeps = Array.isArray(next.dependsOnMetricIds)
      ? (next.dependsOnMetricIds as string[])
      : [];
    await this.assertDependenciesValid(projectId, nextDeps, metricId);

    const parsed = parseEntityPayload("METRIC", next);
    const updated = await prisma.productEntity.updateMany({
      where: { id: metricId, projectId, version: input.expectedVersion },
      data: {
        title: typeof next.metricName === "string" ? next.metricName : row.title,
        payloadJson: JSON.stringify(parsed),
        updatedBy: userId,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) throw new ConflictException(METRIC_CONFLICT);

    const fresh = await this.loadMetricRow(projectId, metricId);
    if (definitionChanged) {
      const definitionVersion =
        typeof next.definitionVersion === "number" ? next.definitionVersion : 1;
      await prisma.analyticsMetricVersion.create({
        data: {
          metricId,
          version: definitionVersion,
          definitionJson: JSON.stringify(this.definitionSnapshot(next)),
          createdById: userId,
        },
      });
    }
    await this.writeAudit(userId, "metric.updated", metricId, project.workspaceId, {
      definitionChanged,
      definitionVersion: typeof next.definitionVersion === "number" ? next.definitionVersion : 1,
      version: fresh.version,
    });
    return toMetricDto(fresh);
  }

  async listMetricVersions(
    userId: string,
    projectId: string,
    metricId: string,
  ): Promise<MetricVersionDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    await this.loadMetricRow(projectId, metricId);
    const rows = await prisma.analyticsMetricVersion.findMany({
      where: { metricId },
      orderBy: { version: "asc" },
    });
    return (rows as unknown as MetricVersionRow[]).map(toMetricVersionDto);
  }

  /** 3.14.4: completeness + dependency health for one metric. */
  async getDefinitionReport(
    userId: string,
    projectId: string,
    metricId: string,
  ): Promise<MetricDefinitionReport> {
    await this.authz.assertProjectAccess(userId, projectId);
    const dto = toMetricDto(await this.loadMetricRow(projectId, metricId));
    const graph = await this.dependencyGraph(projectId);
    const known = new Set(graph.map((g) => g.id));
    const completeness = evaluateMetricDefinitionCompleteness({
      definition: dto.definition,
      category: dto.category,
      numeratorDefinition: dto.numeratorDefinition,
      denominatorDefinition: dto.denominatorDefinition,
      aggregation: dto.aggregation,
      timezone: dto.timezone,
      populationDefinition: dto.populationDefinition,
      unit: dto.unit,
    });
    const cycle = findMetricDependencyCycle(graph);
    return {
      metricId,
      score: completeness.score,
      complete: completeness.complete,
      missing: completeness.missing,
      warnings: completeness.warnings,
      unknownDependencyIds: dto.dependsOnMetricIds.filter((d) => !known.has(d)),
      dependencyCycle: cycle && cycle.includes(metricId) ? cycle : null,
    };
  }

  async recordMeasurement(
    userId: string,
    projectId: string,
    metricId: string,
    input: RecordMeasurementInput,
  ): Promise<MeasurementDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "record measurements");
    const metric = await this.loadMetricRow(projectId, metricId);

    const periodStart = new Date(input.periodStart);
    const periodEnd = input.periodEnd
      ? new Date(input.periodEnd)
      : defaultPeriodEnd(periodStart, toMetricDto(metric).timeGrain);
    if (periodEnd <= periodStart) {
      throw new BadRequestException("periodEnd must be after periodStart.");
    }

    const row = await prisma.metricMeasurement.create({
      data: {
        metricId,
        projectId,
        periodStart,
        periodEnd,
        timeGrain: toMetricDto(metric).timeGrain,
        value: input.value,
        numerator: input.numerator ?? null,
        denominator: input.denominator ?? null,
        dimensionsJson: JSON.stringify(input.dimensions),
        source: "MANUAL",
        createdById: userId,
      },
    });
    await this.writeAudit(userId, "measurement.imported", row.id, project.workspaceId, {
      metricId,
      source: "MANUAL",
      value: input.value,
    });
    return toMeasurementDto(row as unknown as MeasurementRow);
  }

  async listMeasurements(
    userId: string,
    projectId: string,
    metricId: string,
    query: MeasurementListQuery,
  ): Promise<MeasurementDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    await this.loadMetricRow(projectId, metricId);
    const rows = await prisma.metricMeasurement.findMany({
      where: {
        metricId,
        periodStart: {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.to ? { lte: new Date(query.to) } : {}),
        },
      },
      orderBy: { periodStart: "asc" },
      take: query.limit,
    });
    return (rows as unknown as MeasurementRow[]).map(toMeasurementDto);
  }

  /**
   * 3.14.5: CSV/JSON import pipeline — pure parse/validate with
   * per-row rejections, content-hash provenance, optional dry
   * run. Malformed rows never partially corrupt existing data:
   * accepted rows insert atomically via createMany after the
   * whole file validates row-by-row.
   */
  /** 3.14.7: data-quality report over the metric's measurements. */
  async getMetricQuality(
    userId: string,
    projectId: string,
    metricId: string,
    query: MetricQualityQuery,
  ): Promise<MetricQualityReport> {
    await this.authz.assertProjectAccess(userId, projectId);
    const dto = toMetricDto(await this.loadMetricRow(projectId, metricId));
    const rows = await prisma.metricMeasurement.findMany({
      where: { metricId },
      orderBy: { periodStart: "asc" },
      take: 5000,
    });
    const measurements = (rows as unknown as MeasurementRow[]).map((r) => {
      const mapped = toMeasurementDto(r);
      return {
        periodStart: mapped.periodStart,
        periodEnd: mapped.periodEnd,
        value: mapped.value,
        dimensions: mapped.dimensions,
      };
    });
    return evaluateMetricDataQuality({
      metricId,
      timeGrain: dto.timeGrain,
      measurements,
      now: new Date().toISOString(),
      ...(query.from && query.to ? { window: { from: query.from, to: query.to } } : {}),
    });
  }

  private async fetchCalcRows(
    metricId: string,
    query: MetricSeriesQuery,
  ): Promise<
    Array<{
      periodStart: string;
      periodEnd: string;
      value: number;
      numerator: number | null;
      denominator: number | null;
      dimensions: Record<string, string>;
    }>
  > {
    const rows = await prisma.metricMeasurement.findMany({
      where: {
        metricId,
        periodStart: {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.to ? { lte: new Date(query.to) } : {}),
        },
      },
      orderBy: { periodStart: "asc" },
      take: 10_000,
    });
    return (rows as unknown as MeasurementRow[]).map((r) => {
      const mapped = toMeasurementDto(r);
      return {
        periodStart: mapped.periodStart,
        periodEnd: mapped.periodEnd,
        value: mapped.value,
        numerator: mapped.numerator,
        denominator: mapped.denominator,
        dimensions: mapped.dimensions,
      };
    });
  }

  /** 3.14.8: deterministic single-value calculation over a window. */
  async calculateMetric(
    userId: string,
    projectId: string,
    metricId: string,
    query: MetricSeriesQuery,
  ): Promise<MetricCalculationResult> {
    await this.authz.assertProjectAccess(userId, projectId);
    const dto = toMetricDto(await this.loadMetricRow(projectId, metricId));
    const rows = await this.fetchCalcRows(metricId, query);
    const calc = calculateMetricValue(
      {
        aggregation: dto.aggregation ?? "SUM",
        missingDataBehavior: dto.missingDataBehavior,
      },
      rows,
    );
    return { metricId, ...calc };
  }

  /** 3.14.8: deterministic per-period series for a metric. */
  async getMetricSeries(
    userId: string,
    projectId: string,
    metricId: string,
    query: MetricSeriesQuery,
  ): Promise<MetricSeriesResult> {
    await this.authz.assertProjectAccess(userId, projectId);
    const dto = toMetricDto(await this.loadMetricRow(projectId, metricId));
    const rows = await this.fetchCalcRows(metricId, query);
    const options = {
      aggregation: dto.aggregation ?? "SUM",
      missingDataBehavior: dto.missingDataBehavior,
      timeGrain: dto.timeGrain,
    };
    const points = calculateMetricSeries(options, rows);
    const excludedCount = rows.filter((r) => !Number.isFinite(r.value)).length;
    return {
      metricId,
      aggregation: options.aggregation,
      timeGrain: dto.timeGrain,
      calculationVersion: CALCULATION_ENGINE_VERSION,
      points,
      rowCount: rows.length - excludedCount,
      excludedCount,
    };
  }

  async importMeasurements(
    userId: string,
    projectId: string,
    metricId: string,
    input: ImportMeasurementsInput,
  ): Promise<MeasurementImportResult> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "import measurements");
    const metric = await this.loadMetricRow(projectId, metricId);
    const dto = toMetricDto(metric);

    if (input.dataSourceId) {
      const source = await prisma.analyticsDataSource.findFirst({
        where: { id: input.dataSourceId, projectId },
        select: { id: true },
      });
      if (!source) throw new BadRequestException("Unknown data source for this project.");
    }

    const parsed =
      input.format === "CSV"
        ? parseMeasurementCsv(input.content)
        : parseMeasurementJson(input.content);
    const contentHash = createHash("sha256").update(input.content, "utf8").digest("hex");

    // 3.14.23: idempotent import — an identical completed non-dry-run
    // import for this metric is replayed without writing duplicate
    // measurements (interrupted-import safe retry).
    if (!input.dryRun) {
      const prior = await prisma.analyticsDataImport.findFirst({
        where: {
          projectId,
          metricId,
          contentHash,
          status: "COMPLETED",
          dryRun: false,
        },
        orderBy: { createdAt: "desc" },
      });
      if (prior) {
        let rejections: MeasurementImportResult["rejections"] = [];
        try {
          const parsedRejections: unknown = prior.validationJson
            ? JSON.parse(prior.validationJson)
            : [];
          if (Array.isArray(parsedRejections)) {
            rejections = parsedRejections as MeasurementImportResult["rejections"];
          }
        } catch {
          rejections = [];
        }
        await this.writeAudit(
          userId,
          "measurement.import_deduplicated",
          prior.id,
          project.workspaceId,
          {
            metricId,
            contentHash,
          },
        );
        return {
          importId: prior.id,
          format: prior.format as MeasurementImportResult["format"],
          status: prior.status as MeasurementImportResult["status"],
          rowCount: prior.rowCount,
          acceptedCount: prior.acceptedCount,
          rejectedCount: prior.rejectedCount,
          rejections,
          contentHash,
          schemaVersion: prior.schemaVersion,
          dryRun: false,
          deduplicated: true,
        };
      }
    }

    const importRow = await prisma.analyticsDataImport.create({
      data: {
        projectId,
        metricId,
        dataSourceId: input.dataSourceId ?? null,
        format: input.format,
        status: "COMPLETED",
        rowCount: parsed.rowCount,
        acceptedCount: parsed.accepted.length,
        rejectedCount: parsed.rejected.length,
        contentHash,
        schemaVersion: IMPORT_SCHEMA_VERSION,
        dryRun: input.dryRun,
        validationJson: JSON.stringify(parsed.rejected.slice(0, 100)),
        createdById: userId,
        completedAt: new Date(),
      },
    });

    if (!input.dryRun && parsed.accepted.length > 0) {
      await prisma.metricMeasurement.createMany({
        data: parsed.accepted.map((row) => {
          const periodStart = new Date(row.periodStart);
          return {
            metricId,
            projectId,
            periodStart,
            periodEnd: row.periodEnd
              ? new Date(row.periodEnd)
              : defaultPeriodEnd(periodStart, dto.timeGrain),
            timeGrain: dto.timeGrain,
            value: row.value,
            numerator: row.numerator ?? null,
            denominator: row.denominator ?? null,
            dimensionsJson: JSON.stringify(row.dimensions),
            source: "IMPORT",
            dataSourceId: input.dataSourceId ?? null,
            createdById: userId,
          };
        }),
      });
    }

    await this.writeAudit(userId, "measurement.imported", importRow.id, project.workspaceId, {
      metricId,
      format: input.format,
      accepted: parsed.accepted.length,
      rejected: parsed.rejected.length,
      dryRun: input.dryRun,
      contentHash,
    });

    return {
      importId: importRow.id,
      format: input.format,
      status: "COMPLETED",
      rowCount: parsed.rowCount,
      acceptedCount: parsed.accepted.length,
      rejectedCount: parsed.rejected.length,
      rejections: parsed.rejected.slice(0, 100),
      contentHash,
      schemaVersion: IMPORT_SCHEMA_VERSION,
      dryRun: input.dryRun,
      deduplicated: false,
    };
  }

  /** 3.14.23: authorized CSV export of a metric's measurements.
   * Member role required (data egress); row-capped like the
   * calculation reads. Every export is audited. */
  async exportMetricCsv(
    userId: string,
    projectId: string,
    metricId: string,
    query: MetricExportQuery,
  ): Promise<string> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "export metric data");
    await this.loadMetricRow(projectId, metricId);
    const rows = await this.fetchCalcRows(metricId, query);
    const escape = (value: string): string => `"${value.replace(/"/g, '""')}"`;
    const lines = [
      "periodStart,periodEnd,value,numerator,denominator,dimensions",
      ...rows.map((r) =>
        [
          r.periodStart,
          r.periodEnd,
          String(r.value),
          r.numerator === null ? "" : String(r.numerator),
          r.denominator === null ? "" : String(r.denominator),
          escape(JSON.stringify(r.dimensions)),
        ].join(","),
      ),
    ];
    await this.writeAudit(userId, "metric.exported", metricId, project.workspaceId, {
      format: query.format,
      rowCount: rows.length,
    });
    return `${lines.join("\n")}\n`;
  }

  async listImports(
    userId: string,
    projectId: string,
    metricId?: string,
  ): Promise<DataImportDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsDataImport.findMany({
      where: { projectId, ...(metricId ? { metricId } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return (rows as unknown as DataImportRow[]).map(toDataImportDto);
  }

  private async loadDataSourceRow(projectId: string, sourceId: string): Promise<DataSourceRow> {
    const row = await prisma.analyticsDataSource.findFirst({
      where: { id: sourceId, projectId },
    });
    if (!row) throw new NotFoundException("Data source not found in this project.");
    return row as unknown as DataSourceRow;
  }

  private parseSourceConfig(row: DataSourceRow): AnalyticsConnectorConfig {
    try {
      const parsed: unknown = JSON.parse(row.configJson);
      return parsed && typeof parsed === "object" ? (parsed as AnalyticsConnectorConfig) : {};
    } catch {
      return {};
    }
  }

  private adapterFor(row: DataSourceRow): AnalyticsConnectorAdapter {
    const adapter = getConnectorAdapter(row.kind as Parameters<typeof getConnectorAdapter>[0]);
    if (!adapter) {
      throw new ConflictException(
        `Data sources of kind ${row.kind} are not live connectors; use CSV/JSON import instead.`,
      );
    }
    return adapter;
  }

  private mapConnectorError(err: unknown): never {
    if (err instanceof ConnectorNotConfiguredError) {
      if (err.status === "RATE_LIMITED") throw new HttpException(err.message, 429);
      throw new ConflictException(`Connector is ${err.status}: ${err.message}`);
    }
    if (err instanceof ConnectorHttpError) {
      if (err.httpStatus === 429) throw new HttpException(err.message, 429);
      if (err.httpStatus === 401 || err.httpStatus === 403) {
        throw new ConflictException(`Connector is UNAUTHORIZED: ${err.message}`);
      }
      throw new BadGatewayException(err.message);
    }
    throw err;
  }

  /** 3.14.6: credential/connection health check (env-resolved, never stored). */
  async validateDataSource(
    userId: string,
    projectId: string,
    sourceId: string,
  ): Promise<ConnectionValidationDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "validate data source connections");
    const row = await this.loadDataSourceRow(projectId, sourceId);
    const adapter = getConnectorAdapter(row.kind as Parameters<typeof getConnectorAdapter>[0]);
    if (!adapter) {
      return {
        dataSourceId: row.id,
        kind: row.kind as ConnectionValidationDto["kind"],
        status: "UNCONFIGURED",
        message: `Data sources of kind ${row.kind} are not live connectors.`,
        checkedAt: new Date().toISOString(),
      };
    }
    const check = await adapter.validateConnection(this.parseSourceConfig(row), process.env);
    return {
      dataSourceId: row.id,
      kind: row.kind as ConnectionValidationDto["kind"],
      status: check.status,
      message: check.message,
      checkedAt: new Date().toISOString(),
    };
  }

  /** 3.14.6: dataset discovery for a healthy connector. */
  async listDatasets(
    userId: string,
    projectId: string,
    sourceId: string,
  ): Promise<DatasetDescriptor[]> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "discover connector datasets");
    const row = await this.loadDataSourceRow(projectId, sourceId);
    const adapter = this.adapterFor(row);
    try {
      return await adapter.discoverDatasets(this.parseSourceConfig(row), process.env);
    } catch (err) {
      return this.mapConnectorError(err);
    }
  }

  /**
   * 3.14.6: sync a connector time window into measurements with
   * source CONNECTOR + dataSourceId provenance. Repeat syncs of
   * the same window skip already-stored periods (idempotent).
   */
  async syncMeasurements(
    userId: string,
    projectId: string,
    metricId: string,
    input: SyncMeasurementsInput,
  ): Promise<SyncResultDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "sync connector data");
    const metric = await this.loadMetricRow(projectId, metricId);
    const dto = toMetricDto(metric);
    const source = await this.loadDataSourceRow(projectId, input.dataSourceId);
    const adapter = this.adapterFor(source);
    const config = this.parseSourceConfig(source);

    const check = await adapter.validateConnection(config, process.env);
    if (check.status === "RATE_LIMITED") {
      throw new HttpException(check.message ?? "Connector rate limited.", 429);
    }
    if (check.status !== "HEALTHY") {
      throw new ConflictException(`Connector is ${check.status}: ${check.message ?? ""}`);
    }

    let fetched;
    try {
      fetched = await adapter.fetchRows(config, process.env, {
        datasetId: input.datasetId,
        from: new Date(input.from).toISOString(),
        to: new Date(input.to).toISOString(),
        timeGrain: dto.timeGrain,
      });
    } catch (err) {
      return this.mapConnectorError(err);
    }

    const from = new Date(input.from);
    const to = new Date(input.to);
    const existing = await prisma.metricMeasurement.findMany({
      where: { metricId, periodStart: { gte: from, lte: to } },
      select: { periodStart: true, dimensionsJson: true },
    });
    const existingKeys = new Set(
      existing.map((e) => `${e.periodStart.toISOString()}|${e.dimensionsJson}`),
    );

    const fresh = fetched.rows.filter(
      (r) => !existingKeys.has(`${r.periodStart}|${JSON.stringify(r.dimensions)}`),
    );
    const skippedExisting = fetched.rows.length - fresh.length;

    if (fresh.length > 0) {
      await prisma.metricMeasurement.createMany({
        data: fresh.map((r) => {
          const periodStart = new Date(r.periodStart);
          return {
            metricId,
            projectId,
            periodStart,
            periodEnd: defaultPeriodEnd(periodStart, dto.timeGrain),
            timeGrain: dto.timeGrain,
            value: r.value,
            dimensionsJson: JSON.stringify(r.dimensions),
            source: "CONNECTOR",
            dataSourceId: source.id,
            createdById: userId,
          };
        }),
      });
    }

    const importRow = await prisma.analyticsDataImport.create({
      data: {
        projectId,
        metricId,
        dataSourceId: source.id,
        format: "MANUAL_SYNC",
        status: "COMPLETED",
        rowCount: fetched.rows.length + fetched.skippedCount,
        acceptedCount: fresh.length,
        rejectedCount: skippedExisting + fetched.skippedCount,
        createdById: userId,
        completedAt: new Date(),
      },
    });

    const lastSyncAt = new Date();
    await prisma.analyticsDataSource.update({
      where: { id: source.id },
      data: { lastSyncAt },
    });

    await this.writeAudit(userId, "measurement.imported", importRow.id, project.workspaceId, {
      metricId,
      dataSourceId: source.id,
      connector: source.kind,
      fetched: fetched.rows.length,
      inserted: fresh.length,
      skipped: skippedExisting + fetched.skippedCount,
    });

    return {
      importId: importRow.id,
      dataSourceId: source.id,
      fetchedCount: fetched.rows.length + fetched.skippedCount,
      insertedCount: fresh.length,
      skippedCount: skippedExisting + fetched.skippedCount,
      cursor: fetched.cursor,
      lastSyncAt: lastSyncAt.toISOString(),
    };
  }

  /**
   * 3.14.9: execute a typed query spec in-process over authorized
   * rows (no SQL surface). Comparison windows fetch the preceding
   * equal-length window so previous-period series can be built.
   */
  private async executeQuerySpec(
    projectId: string,
    spec: MetricQuerySpec,
  ): Promise<MetricQueryResult> {
    const dto = toMetricDto(await this.loadMetricRow(projectId, spec.metricId));
    let fetchFrom = spec.from;
    if (spec.compareWithPreviousPeriod && spec.from && spec.to) {
      const grain = spec.groupBy ?? dto.timeGrain;
      const count =
        grainPeriodsBetween(
          periodStartOf(new Date(spec.from), grain),
          periodStartOf(new Date(spec.to), grain),
          grain,
        ) + 1;
      fetchFrom = addGrainPeriods(
        periodStartOf(new Date(spec.from), grain),
        grain,
        -count,
      ).toISOString();
    }
    const rows = await this.fetchCalcRows(spec.metricId, { from: fetchFrom, to: spec.to });
    return executeMetricQuery(
      {
        aggregation: dto.aggregation ?? "SUM",
        missingDataBehavior: dto.missingDataBehavior,
        timeGrain: dto.timeGrain,
      },
      rows,
      spec,
    );
  }

  /** 3.14.9: ad-hoc typed metric query (analytics.query_metric). */
  async queryMetric(
    userId: string,
    projectId: string,
    spec: MetricQuerySpec,
  ): Promise<MetricQueryResult> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const result = await this.executeQuerySpec(projectId, spec);
    await this.writeAudit(userId, "analysis.completed", spec.metricId, project.workspaceId, {
      segments: result.segments.length,
      rowCount: result.rowCount,
    });
    return result;
  }

  /** 3.14.9: save an analysis; QUERY specs are validated against the typed allowlist. */
  async createAnalysis(
    userId: string,
    projectId: string,
    input: CreateAnalysisInput,
  ): Promise<AnalysisDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create analyses");
    if (input.kind === "QUERY") {
      const validated = validateMetricQuerySpec(input.spec);
      if (!validated.success) {
        throw new BadRequestException(`Invalid query spec: ${validated.issues.join("; ")}`);
      }
      const metric = await prisma.productEntity.findFirst({
        where: { id: validated.data.metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException("Query spec references an unknown metric in this project.");
      }
    }
    if (input.kind === "FUNNEL") {
      const validatedFunnel = validateFunnelAnalysisSpec(input.spec);
      if (!validatedFunnel.success) {
        throw new BadRequestException(`Invalid funnel spec: ${validatedFunnel.issues.join("; ")}`);
      }
      const metric = await prisma.productEntity.findFirst({
        where: { id: validatedFunnel.data.metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException("Funnel spec references an unknown metric in this project.");
      }
    }
    if (input.kind === "RETENTION") {
      const validatedRetention = validateRetentionAnalysisSpec(input.spec);
      if (!validatedRetention.success) {
        throw new BadRequestException(
          `Invalid retention spec: ${validatedRetention.issues.join("; ")}`,
        );
      }
      const metric = await prisma.productEntity.findFirst({
        where: { id: validatedRetention.data.metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException(
          "Retention spec references an unknown metric in this project.",
        );
      }
    }
    if (input.kind === "ENGAGEMENT") {
      const validatedAdoption = validateFeatureAdoptionAnalysisSpec(input.spec);
      if (!validatedAdoption.success) {
        throw new BadRequestException(
          `Invalid adoption spec: ${validatedAdoption.issues.join("; ")}`,
        );
      }
      const metric = await prisma.productEntity.findFirst({
        where: { id: validatedAdoption.data.metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException(
          "Adoption spec references an unknown metric in this project.",
        );
      }
    }
    if (input.kind === "COMPARISON") {
      const validatedComparison = validateSegmentComparisonAnalysisSpec(input.spec);
      if (!validatedComparison.success) {
        throw new BadRequestException(
          `Invalid comparison spec: ${validatedComparison.issues.join("; ")}`,
        );
      }
      const metric = await prisma.productEntity.findFirst({
        where: { id: validatedComparison.data.metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException(
          "Comparison spec references an unknown metric in this project.",
        );
      }
      if (validatedComparison.data.segmentId) {
        const segment = await prisma.analyticsSegment.findFirst({
          where: { id: validatedComparison.data.segmentId, projectId },
          select: { id: true },
        });
        if (!segment) {
          throw new BadRequestException("Comparison spec references an unknown segment.");
        }
      }
    }
    if (input.kind === "EXPERIMENT") {
      const validatedEval = validateEvaluateExperimentAnalysisSpec(input.spec);
      if (!validatedEval.success) {
        throw new BadRequestException(
          `Invalid experiment evaluation spec: ${validatedEval.issues.join("; ")}`,
        );
      }
      const experiment = await prisma.analyticsExperiment.findFirst({
        where: { id: validatedEval.data.experimentId, projectId },
        select: { id: true },
      });
      if (!experiment) {
        throw new BadRequestException("Evaluation spec references an unknown experiment.");
      }
    }
    if (input.kind === "OUTCOME") {
      const validatedOutcome = validateOutcomeAnalysisSpec(input.spec);
      if (!validatedOutcome.success) {
        throw new BadRequestException(
          `Invalid outcome spec: ${validatedOutcome.issues.join("; ")}`,
        );
      }
      const decision = await prisma.productEntity.findFirst({
        where: { id: validatedOutcome.data.decisionEntityId, projectId, type: "DECISION" },
        select: { id: true },
      });
      if (!decision) {
        throw new BadRequestException("Outcome spec references an unknown decision.");
      }
      const metric = await prisma.productEntity.findFirst({
        where: { id: validatedOutcome.data.metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException("Outcome spec references an unknown metric.");
      }
    }
    const row = await prisma.analyticsAnalysis.create({
      data: {
        projectId,
        title: input.title,
        kind: input.kind,
        specJson: JSON.stringify(input.spec),
        createdById: userId,
      },
    });
    await this.writeAudit(
      userId,
      "analysis.completed",
      row.id,
      project.workspaceId,
      { saved: true, kind: input.kind },
      "analysis",
    );
    return toAnalysisDto(row as unknown as AnalysisRow);
  }

  async listAnalyses(userId: string, projectId: string): Promise<AnalysisDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsAnalysis.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return (rows as unknown as AnalysisRow[]).map(toAnalysisDto);
  }

  /**
   * 3.14.11: execute an ordered funnel over a metric's event
   * measurements (dimensions carry event + subject; measurement
   * value is the event weight).
   */
  private async executeFunnelForProject(
    projectId: string,
    metricId: string,
    spec: FunnelQueryInput,
  ): Promise<FunnelResult> {
    await this.loadMetricRow(projectId, metricId);
    const rows = await this.fetchCalcRows(metricId, { from: spec.from, to: spec.to });
    const events = rows.flatMap((r) => {
      const event = r.dimensions[spec.eventDimension];
      const subjectId = r.dimensions[spec.subjectDimension];
      if (!event || !subjectId) return [];
      return [{ timestamp: r.periodStart, event, subjectId, weight: r.value }];
    });
    return executeFunnel(events, spec);
  }

  /** 3.14.11: ad-hoc funnel run. */
  async runFunnel(
    userId: string,
    projectId: string,
    metricId: string,
    input: FunnelQueryInput,
  ): Promise<FunnelResult> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const result = await this.executeFunnelForProject(projectId, metricId, input);
    await this.writeAudit(userId, "analysis.completed", metricId, project.workspaceId, {
      funnel: true,
      entered: result.enteredCount,
      converted: result.convertedCount,
    });
    return result;
  }

  /** 3.14.12: execute retention/cohorts over a metric's activity rows. */
  private async executeRetentionForProject(
    projectId: string,
    metricId: string,
    spec: RetentionQueryInput,
  ): Promise<RetentionResult> {
    const row = await this.loadMetricRow(projectId, metricId);
    const grain = spec.grain ?? toMetricDto(row).timeGrain;
    const rows = await this.fetchCalcRows(metricId, { from: spec.from, to: spec.to });
    const activity = rows.flatMap((r) => {
      const subjectId = r.dimensions[spec.subjectDimension];
      if (!subjectId) return [];
      return [
        {
          timestamp: r.periodStart,
          event: r.dimensions[spec.eventDimension] ?? "",
          subjectId,
        },
      ];
    });
    return executeRetention(activity, { ...spec, grain });
  }

  /** 3.14.12: ad-hoc retention run. */
  async runRetention(
    userId: string,
    projectId: string,
    metricId: string,
    input: RetentionQueryInput,
  ): Promise<RetentionResult> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const result = await this.executeRetentionForProject(projectId, metricId, input);
    await this.writeAudit(userId, "analysis.completed", metricId, project.workspaceId, {
      retention: true,
      mode: result.mode,
      subjects: result.subjectCount,
      cohorts: result.cohortCount,
    });
    return result;
  }

  /** 3.14.13: execute feature adoption over a metric's event rows. */
  private async executeAdoptionForProject(
    projectId: string,
    metricId: string,
    spec: FeatureAdoptionQueryInput,
  ): Promise<FeatureAdoptionResult> {
    const row = await this.loadMetricRow(projectId, metricId);
    const grain = spec.grain ?? toMetricDto(row).timeGrain;
    const rows = await this.fetchCalcRows(metricId, { from: spec.from, to: spec.to });
    const events = rows.flatMap((r) => {
      const subjectId = r.dimensions[spec.subjectDimension];
      if (!subjectId) return [];
      return [
        {
          timestamp: r.periodStart,
          event: r.dimensions[spec.eventDimension] ?? "",
          subjectId,
          feature: r.dimensions[spec.featureDimension] ?? "",
        },
      ];
    });
    return executeFeatureAdoption(events, { ...spec, grain });
  }

  /** 3.14.13: ad-hoc adoption run. */
  async runAdoption(
    userId: string,
    projectId: string,
    metricId: string,
    input: FeatureAdoptionQueryInput,
  ): Promise<FeatureAdoptionResult> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const result = await this.executeAdoptionForProject(projectId, metricId, input);
    await this.writeAudit(userId, "analysis.completed", metricId, project.workspaceId, {
      adoption: true,
      eligible: result.eligibleCount,
      features: result.features.length,
    });
    return result;
  }

  /** 3.14.14: saved segments CRUD. */
  async createSegment(
    userId: string,
    projectId: string,
    input: CreateSegmentInput,
  ): Promise<SegmentDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create segments");
    const existing = await prisma.analyticsSegment.findFirst({
      where: { projectId, key: input.key },
      select: { id: true },
    });
    if (existing) throw new ConflictException("A segment with this key already exists.");
    const row = await prisma.analyticsSegment.create({
      data: {
        projectId,
        key: input.key,
        name: input.name,
        definitionJson: JSON.stringify(input.definition),
        createdById: userId,
      },
    });
    await this.writeAudit(
      userId,
      "segment.created",
      row.id,
      project.workspaceId,
      { key: input.key },
      "segment",
    );
    return toSegmentDto(row as unknown as SegmentRow);
  }

  async listSegments(userId: string, projectId: string): Promise<SegmentDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsSegment.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });
    return (rows as unknown as SegmentRow[]).map(toSegmentDto);
  }

  /** 3.14.14: execute segment comparison over a metric's rows. */
  private async executeSegmentComparisonForProject(
    projectId: string,
    metricId: string,
    spec: SegmentComparisonQueryInput,
  ): Promise<SegmentComparisonResult> {
    const row = await this.loadMetricRow(projectId, metricId);
    const dto = toMetricDto(row);
    const fetchFrom = spec.population === "NEW_VS_RETURNING" ? undefined : spec.from;
    let rows = await this.fetchCalcRows(metricId, { from: fetchFrom, to: spec.to });
    if (spec.segmentId) {
      const segment = await prisma.analyticsSegment.findFirst({
        where: { id: spec.segmentId, projectId },
      });
      if (!segment) throw new NotFoundException("Segment not found in this project.");
      let filters: Array<{ dimension: string; values: string[] }> = [];
      try {
        const parsed: unknown = JSON.parse(segment.definitionJson);
        if (parsed && typeof parsed === "object" && "filters" in parsed) {
          filters = (parsed as { filters: typeof filters }).filters ?? [];
        }
      } catch {
        filters = [];
      }
      if (filters.length) {
        rows = rows.filter((r) =>
          filters.every((f) => f.values.includes(r.dimensions[f.dimension] ?? "")),
        );
      }
    }
    return executeSegmentComparison(
      {
        aggregation: dto.aggregation ?? "SUM",
        missingDataBehavior: dto.missingDataBehavior ?? "EXCLUDE",
        timeGrain: dto.timeGrain,
      },
      rows,
      spec,
    );
  }

  /** 3.14.14: ad-hoc segment comparison run. */
  async runSegmentComparison(
    userId: string,
    projectId: string,
    metricId: string,
    input: SegmentComparisonQueryInput,
  ): Promise<SegmentComparisonResult> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const result = await this.executeSegmentComparisonForProject(projectId, metricId, input);
    await this.writeAudit(userId, "analysis.completed", metricId, project.workspaceId, {
      segmentation: true,
      population: result.population,
      groups: result.groups.length,
      suppressed: result.groups.filter((g) => g.suppressed).length,
    });
    return result;
  }

  /** 3.14.15: experiments — planning CRUD, guarded lifecycle
   * transitions (optimistic on expected status), variant
   * result import. No generic update: the predefined plan is
   * frozen once created. */
  private async assertMetricsExist(
    projectId: string,
    metricIds: Array<string | undefined>,
  ): Promise<void> {
    for (const metricId of metricIds) {
      if (!metricId) continue;
      const metric = await prisma.productEntity.findFirst({
        where: { id: metricId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) {
        throw new BadRequestException("Experiment references an unknown metric in this project.");
      }
    }
  }

  async createExperiment(
    userId: string,
    projectId: string,
    input: CreateAnalyticsExperimentInput,
  ): Promise<ExperimentDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create experiments");
    const existing = await prisma.analyticsExperiment.findFirst({
      where: { projectId, key: input.key },
      select: { id: true },
    });
    if (existing) throw new ConflictException("An experiment with this key already exists.");
    await this.assertMetricsExist(projectId, [
      input.metricId,
      input.primaryMetricId,
      ...(input.guardrailMetricIds ?? []),
    ]);
    const row = await prisma.analyticsExperiment.create({
      data: {
        projectId,
        key: input.key,
        name: input.name,
        hypothesis: input.hypothesis,
        metricId: input.metricId ?? null,
        variantsJson: JSON.stringify(input.variants),
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        targetPopulation: input.targetPopulation ?? null,
        controlKey: input.controlKey ?? null,
        primaryMetricId: input.primaryMetricId ?? null,
        guardrailMetricIdsJson: JSON.stringify(input.guardrailMetricIds ?? []),
        assignmentMethod: input.assignmentMethod ?? null,
        plannedSampleSize: input.plannedSampleSize ?? null,
        successCriteria: input.successCriteria ?? null,
        decisionEntityId: input.decisionEntityId ?? null,
        createdById: userId,
      },
    });
    await this.writeAudit(
      userId,
      "experiment.created",
      row.id,
      project.workspaceId,
      { key: input.key, variants: input.variants.length },
      "experiment",
    );
    return toExperimentDto(row as unknown as ExperimentRow);
  }

  async listExperiments(userId: string, projectId: string): Promise<ExperimentDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsExperiment.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });
    return (rows as unknown as ExperimentRow[]).map(toExperimentDto);
  }

  private async loadExperimentRow(projectId: string, experimentId: string): Promise<ExperimentRow> {
    const row = await prisma.analyticsExperiment.findFirst({
      where: { id: experimentId, projectId },
    });
    if (!row) throw new NotFoundException("Experiment not found in this project.");
    return row as unknown as ExperimentRow;
  }

  async getExperiment(
    userId: string,
    projectId: string,
    experimentId: string,
  ): Promise<ExperimentDto> {
    await this.authz.assertProjectAccess(userId, projectId);
    return toExperimentDto(await this.loadExperimentRow(projectId, experimentId));
  }

  async transitionExperiment(
    userId: string,
    projectId: string,
    experimentId: string,
    input: TransitionExperimentInput,
  ): Promise<ExperimentDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "transition experiments");
    const current = await this.loadExperimentRow(projectId, experimentId);
    const from = current.status as ExperimentDto["status"];
    if (!canTransitionExperiment(from, input.toStatus)) {
      throw new ConflictException(
        `Experiment cannot transition from ${from} to ${input.toStatus}.`,
      );
    }
    const updated = await prisma.analyticsExperiment.updateMany({
      where: { id: experimentId, projectId, status: input.expectedStatus },
      data: { status: input.toStatus },
    });
    if (updated.count === 0) {
      throw new ConflictException("Experiment status changed concurrently; reload and retry.");
    }
    await this.writeAudit(
      userId,
      "experiment.transitioned",
      experimentId,
      project.workspaceId,
      { from, to: input.toStatus },
      "experiment",
    );
    return toExperimentDto(await this.loadExperimentRow(projectId, experimentId));
  }

  async createExperimentResult(
    userId: string,
    projectId: string,
    experimentId: string,
    input: CreateExperimentResultInput,
  ): Promise<ExperimentResultDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "record experiment results");
    const experiment = await this.loadExperimentRow(projectId, experimentId);
    const dto = toExperimentDto(experiment);
    if (!dto.variants.some((v) => v.key === input.variantKey)) {
      throw new BadRequestException("Result variantKey is not one of the experiment variants.");
    }
    await this.assertMetricsExist(projectId, [input.metricId]);
    const row = await prisma.analyticsExperimentResult.create({
      data: {
        experimentId,
        variantKey: input.variantKey,
        metricId: input.metricId ?? null,
        sampleSize: input.sampleSize,
        numerator: input.numerator ?? null,
        denominator: input.denominator ?? null,
        value: input.value,
      },
    });
    await this.writeAudit(
      userId,
      "experiment.result_recorded",
      experimentId,
      project.workspaceId,
      { variantKey: input.variantKey, sampleSize: input.sampleSize },
      "experiment",
    );
    return toExperimentResultDto(row as unknown as ExperimentResultRow);
  }

  async listExperimentResults(
    userId: string,
    projectId: string,
    experimentId: string,
  ): Promise<ExperimentResultDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    await this.loadExperimentRow(projectId, experimentId);
    const rows = await prisma.analyticsExperimentResult.findMany({
      where: { experimentId },
      orderBy: { computedAt: "asc" },
    });
    return (rows as unknown as ExperimentResultRow[]).map(toExperimentResultDto);
  }

  /** 3.14.16: compute a proportions evaluation from the latest
   * recorded result per variant (counts, never percentages). */
  private async computeExperimentEvaluation(
    projectId: string,
    experimentId: string,
    input: EvaluateExperimentInput,
  ): Promise<{ evaluation: ExperimentEvaluation; treatment: ExperimentResultDto }> {
    const experiment = toExperimentDto(await this.loadExperimentRow(projectId, experimentId));
    const rows = await prisma.analyticsExperimentResult.findMany({
      where: { experimentId },
      orderBy: { computedAt: "asc" },
    });
    const results = (rows as unknown as ExperimentResultRow[]).map(toExperimentResultDto);
    const latestByVariant = new Map<string, ExperimentResultDto>();
    for (const r of results) latestByVariant.set(r.variantKey, r);

    const controlKey =
      experiment.controlKey ??
      experiment.variants.find((v) => v.key !== input.treatmentVariantKey)?.key;
    const treatmentKey =
      input.treatmentVariantKey ?? experiment.variants.find((v) => v.key !== controlKey)?.key;
    if (!controlKey || !treatmentKey || controlKey === treatmentKey) {
      throw new BadRequestException("Experiment needs distinct control and treatment variants.");
    }
    const controlResult = latestByVariant.get(controlKey);
    const treatmentResult = latestByVariant.get(treatmentKey);
    if (!controlResult || !treatmentResult) {
      throw new BadRequestException(
        "Evaluation needs recorded results for both the control and treatment variants.",
      );
    }
    const countsOf = (r: ExperimentResultDto): { successes: number; n: number } => {
      const n = r.denominator ?? r.sampleSize;
      const successes = r.numerator ?? Math.round(r.value * n);
      return { successes, n };
    };
    const evaluation = evaluateProportionExperiment({
      control: countsOf(controlResult),
      treatment: countsOf(treatmentResult),
      controlVariantKey: controlKey,
      treatmentVariantKey: treatmentKey,
      alpha: input.alpha,
      minimumPracticalEffectAbs: input.minimumPracticalEffectAbs,
      priorLooks: input.priorLooks,
      randomizationConfirmed: input.randomizationConfirmed,
    });
    return { evaluation, treatment: treatmentResult };
  }

  /** 3.14.16: evaluate and persist the evaluation stats on a
   * new treatment-variant result row (history preserved). */
  async evaluateExperiment(
    userId: string,
    projectId: string,
    experimentId: string,
    input: EvaluateExperimentInput,
  ): Promise<ExperimentEvaluation> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "evaluate experiments");
    const { evaluation, treatment } = await this.computeExperimentEvaluation(
      projectId,
      experimentId,
      input,
    );
    await prisma.analyticsExperimentResult.create({
      data: {
        experimentId,
        variantKey: evaluation.treatmentVariantKey,
        metricId: treatment.metricId,
        sampleSize: treatment.sampleSize,
        numerator: treatment.numerator,
        denominator: treatment.denominator,
        value: evaluation.treatmentRate,
        statsJson: JSON.stringify(evaluation),
      },
    });
    await this.writeAudit(
      userId,
      "experiment.evaluated",
      experimentId,
      project.workspaceId,
      { verdict: evaluation.verdict, treatment: evaluation.treatmentVariantKey },
      "experiment",
    );
    return evaluation;
  }

  /**
   * 3.14.17 AI analytics agent. Tools execute through the same
   * permission-checked service methods as the HTTP routes;
   * answers are composed from tool evidence only. Any LLM
   * phrasing must pass numeric grounding + causal-claim
   * verification or it is discarded for the templated answer.
   */
  private agentArg(args: Record<string, unknown>, name: string): string {
    const v = args[name];
    if (typeof v !== "string" || !v) {
      throw new BadRequestException(`Analytics tool argument "${name}" is required.`);
    }
    return v;
  }

  private async resolveAgentMetric(
    userId: string,
    projectId: string,
    args: Record<string, unknown>,
  ): Promise<MetricDto> {
    const metrics = await this.listMetrics(userId, projectId);
    const byId = typeof args.metricId === "string" ? args.metricId : undefined;
    const byKey = typeof args.key === "string" ? args.key : undefined;
    const found = metrics.find((m) => m.id === byId) ?? metrics.find((m) => m.key === byKey);
    if (!found) throw new BadRequestException("Analytics tool references an unknown metric.");
    return found;
  }

  async executeAnalyticsTool(
    userId: string,
    projectId: string,
    input: ExecuteAnalyticsToolInput,
  ): Promise<unknown> {
    await this.authz.assertProjectAccess(userId, projectId);
    const args = input.arguments ?? {};
    switch (input.tool) {
      case "analytics.list_metrics": {
        const metrics = await this.listMetrics(userId, projectId);
        return { metrics: metrics.map((m) => ({ id: m.id, key: m.key, name: m.name })) };
      }
      case "analytics.get_metric": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        return this.getMetric(userId, projectId, metric.id);
      }
      case "analytics.query_metric":
      case "analytics.compare_periods": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        const from = typeof args.from === "string" ? args.from : undefined;
        const to = typeof args.to === "string" ? args.to : undefined;
        if (input.tool === "analytics.compare_periods" && (!from || !to)) {
          throw new BadRequestException("compare_periods requires from and to.");
        }
        return this.queryMetric(userId, projectId, {
          metricId: metric.id,
          from,
          to,
          ...(typeof args.segmentBy === "string" ? { segmentBy: args.segmentBy } : {}),
          compareWithPreviousPeriod: input.tool === "analytics.compare_periods",
        });
      }
      case "analytics.analyze_funnel": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        const steps = Array.isArray(args.steps)
          ? (args.steps as { key: string; event: string }[])
          : [];
        return this.runFunnel(userId, projectId, metric.id, {
          steps,
          countingMode: "UNIQUE_SUBJECT",
          conversionWindowDays: 30,
          subjectDimension: "subject",
          eventDimension: "event",
        });
      }
      case "analytics.analyze_retention": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        return this.runRetention(userId, projectId, metric.id, {
          mode: args.mode === "ROLLING" ? "ROLLING" : "CLASSIC",
          subjectDimension: "subject",
          eventDimension: "event",
          maxPeriods: 12,
        });
      }
      case "analytics.compare_segments": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        return this.runSegmentComparison(userId, projectId, metric.id, {
          segmentBy: typeof args.segmentBy === "string" ? args.segmentBy : "plan",
          population: "DIMENSION",
          subjectDimension: "subject",
          minGroupSize: typeof args.minGroupSize === "number" ? args.minGroupSize : 10,
          compareWithPreviousPeriod: false,
        });
      }
      case "analytics.evaluate_experiment": {
        const { evaluation } = await this.computeExperimentEvaluation(
          projectId,
          this.agentArg(args, "experimentId"),
          {},
        );
        return evaluation;
      }
      case "analytics.inspect_data_quality": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        return this.getMetricQuality(userId, projectId, metric.id, {});
      }
      case "analytics.generate_chart": {
        const metric = await this.resolveAgentMetric(userId, projectId, args);
        return this.getMetricSeries(userId, projectId, metric.id, {
          from: typeof args.from === "string" ? args.from : undefined,
          to: typeof args.to === "string" ? args.to : undefined,
        });
      }
      case "analytics.create_report_draft": {
        return {
          draft: {
            title: this.agentArg(args, "title"),
            summary: typeof args.summary === "string" ? args.summary : "",
            status: "DRAFT",
          },
        };
      }
    }
  }

  private evidenceNumbers(values: Array<number | null | undefined>): number[] {
    return values
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
      .slice(0, 64);
  }

  async askAnalyticsAgent(
    userId: string,
    projectId: string,
    input: AnalyticsAgentAskInput,
  ): Promise<AnalyticsAgentAnswer> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const question = input.question;
    const q = question.toLowerCase();
    const metrics = await this.listMetrics(userId, projectId);
    const evidence: AnalyticsEvidenceItem[] = [];
    const limitations: string[] = [
      "This analysis identifies correlations and hypotheses; it does not establish that a release or change caused an observed movement.",
    ];

    const target =
      metrics.find((m) => m.id === input.metricId) ??
      metrics.find(
        (m) =>
          (m.key !== null && q.includes(m.key.toLowerCase())) || q.includes(m.name.toLowerCase()),
      ) ??
      metrics[0];

    const push = async (
      tool: AnalyticsEvidenceItem["tool"],
      metricId: string | null,
      run: () => Promise<{ summary: string; numbers: number[] }>,
    ): Promise<void> => {
      try {
        const { summary, numbers } = await run();
        evidence.push({ tool, metricId, summary: summary.slice(0, 500), numbers });
      } catch (err) {
        evidence.push({
          tool,
          metricId,
          summary: `${tool} could not run: ${err instanceof Error ? err.message : "unknown error"}`,
          numbers: [],
        });
      }
    };

    if (!target) {
      const answer: AnalyticsAgentAnswer = {
        answer: "This project has no metrics yet, so there is no measurement evidence to analyze.",
        evidence,
        toolsUsed: [],
        grounded: true,
        provider: "template",
        limitations,
      };
      await this.writeAudit(userId, "analytics.agent_asked", projectId, project.workspaceId, {
        tools: 0,
      });
      return answer;
    }

    const querySummary = async (): Promise<{ summary: string; numbers: number[] }> => {
      const result = await this.queryMetric(userId, projectId, {
        metricId: target.id,
        from: input.from,
        to: input.to,
        compareWithPreviousPeriod: Boolean(input.from && input.to),
      });
      const points = result.segments.flatMap((s) => s.points);
      const values = points.map((p) => p.value);
      const first = values.find((v) => v !== null) ?? null;
      const last = [...values].reverse().find((v) => v !== null) ?? null;
      return {
        summary: `${target.name}: ${result.rowCount} rows; first value ${first ?? "—"}, latest value ${last ?? "—"}.`,
        numbers: this.evidenceNumbers([...values, result.rowCount]),
      };
    };

    const segmentDim =
      ["plan", "region", "device", "channel", "country", "platform", "type"].find((d) =>
        q.includes(d),
      ) ?? "plan";

    if (/retention|cohort/.test(q)) {
      await push("analytics.analyze_retention", target.id, async () => {
        const r = await this.runRetention(userId, projectId, target.id, {
          mode: "CLASSIC",
          subjectDimension: "subject",
          eventDimension: "event",
          maxPeriods: 12,
        });
        const rates = r.cohorts.flatMap((c) => c.cells.map((cell) => cell.rate));
        return {
          summary: `${target.name} retention: ${r.subjectCount} subjects in ${r.cohortCount} cohorts; period rates include ${
            rates
              .filter((v) => v !== null)
              .slice(0, 3)
              .join(", ") || "—"
          }.`,
          numbers: this.evidenceNumbers([...rates, r.subjectCount, r.cohortCount]),
        };
      });
    } else if (/adoption|adopt/.test(q)) {
      await push("analytics.query_metric", target.id, async () => {
        const r = await this.runAdoption(userId, projectId, target.id, {
          featureDimension: "feature",
          subjectDimension: "subject",
          eventDimension: "event",
          lowAdoptionThreshold: 0.1,
        });
        const rates = r.features.flatMap((f) =>
          f.adoptionRate === null ? [] : [f.adoptionRate, f.adoptionRate * 100],
        );
        return {
          summary: `${target.name} adoption over ${r.eligibleCount} eligible subjects: ${r.features.map((f) => `${f.feature} ${f.adoptionRate ?? "—"}`).join(", ") || "no features"}.`,
          numbers: this.evidenceNumbers([...rates, r.eligibleCount]),
        };
      });
    } else if (/funnel|conversion/.test(q)) {
      const steps = question
        .split(/→|->|\bthen\b/i)
        .map((s) => s.trim().replace(/^(from|to)\s+/i, ""))
        .filter(Boolean)
        .map((event, i) => ({ key: `step_${i + 1}`, event }));
      if (steps.length >= 2) {
        await push("analytics.analyze_funnel", target.id, async () => {
          const r = await this.runFunnel(userId, projectId, target.id, {
            steps,
            countingMode: "UNIQUE_SUBJECT",
            conversionWindowDays: 30,
            subjectDimension: "subject",
            eventDimension: "event",
          });
          return {
            summary: `${target.name} funnel: entered ${r.enteredCount}, converted ${r.convertedCount}, overall conversion ${r.overallConversion ?? "—"}.`,
            numbers: this.evidenceNumbers([
              r.enteredCount,
              r.convertedCount,
              r.overallConversion,
              ...r.steps.map((s) => s.count),
            ]),
          };
        });
      } else {
        await push("analytics.query_metric", target.id, querySummary);
      }
    } else if (/experiment|treatment|control/.test(q)) {
      await push("analytics.evaluate_experiment", target.id, async () => {
        const experiments = await this.listExperiments(userId, projectId);
        const exp = experiments[0];
        if (!exp) throw new BadRequestException("No experiments recorded in this project.");
        const { evaluation } = await this.computeExperimentEvaluation(projectId, exp.id, {});
        return {
          summary: `Experiment ${exp.name}: verdict ${evaluation.verdict}, difference ${evaluation.absDifference} (CI ${evaluation.ciLower} to ${evaluation.ciUpper}), p=${evaluation.pValue}.`,
          numbers: this.evidenceNumbers([
            evaluation.absDifference,
            evaluation.ciLower,
            evaluation.ciUpper,
            evaluation.pValue,
            evaluation.controlRate,
            evaluation.treatmentRate,
          ]),
        };
      });
    } else if (/segment|breakdown|by (plan|region|device|channel)/.test(q)) {
      await push("analytics.compare_segments", target.id, async () => {
        const r = await this.runSegmentComparison(userId, projectId, target.id, {
          segmentBy: segmentDim,
          population: "DIMENSION",
          subjectDimension: "subject",
          minGroupSize: 10,
          compareWithPreviousPeriod: Boolean(input.from && input.to),
          from: input.from,
          to: input.to,
        });
        return {
          summary: `${target.name} by ${segmentDim}: ${r.groups.map((g) => `${g.segment}=${g.suppressed ? "suppressed" : g.value}`).join(", ") || "no groups"}.`,
          numbers: this.evidenceNumbers(r.groups.map((g) => g.value)),
        };
      });
    } else {
      await push("analytics.query_metric", target.id, querySummary);
      if (/chart|trend|over time/.test(q)) {
        await push("analytics.generate_chart", target.id, async () => {
          const s = await this.getMetricSeries(userId, projectId, target.id, {
            from: input.from,
            to: input.to,
          });
          const values = s.points.map((p) => p.value);
          return {
            summary: `${target.name} series: ${s.points.length} points, latest ${values[values.length - 1] ?? "—"}.`,
            numbers: this.evidenceNumbers([...values, s.rowCount]),
          };
        });
      }
    }

    await push("analytics.inspect_data_quality", target.id, async () => {
      const report = await this.getMetricQuality(userId, projectId, target.id, {
        from: input.from,
        to: input.to,
      });
      const coveragePct =
        report.expectedPeriods > 0
          ? Math.round((report.presentPeriods / report.expectedPeriods) * 1000) / 10
          : 0;
      return {
        summary: `${target.name} data quality: score ${report.score}, coverage ${coveragePct}%, freshness ${report.freshness}, missing periods ${report.missingPeriodStarts.length}.`,
        numbers: this.evidenceNumbers([
          report.score,
          coveragePct,
          report.missingPeriodStarts.length,
          report.duplicateRows,
          report.invalidValueCount,
        ]),
      };
    });

    const toolsUsed = evidence.map((e) => e.tool);
    const evidenceNumbers = evidence.flatMap((e) => e.numbers);
    const templated = evidence.map((e) => e.summary).join(" ");
    let answer = templated;
    let provider = "template";
    let grounded = true;

    if (this.ai && this.ai.activeInfo().provider !== "test") {
      try {
        const generated = await this.ai.generate({
          messages: [
            {
              role: "system",
              content:
                "You are a product analytics assistant. Use ONLY the evidence JSON provided. Every number you state must appear in the evidence. Never claim a release or change caused a movement; say figures coincided with it. Be concise.",
            },
            {
              role: "user",
              content: `Question: ${question}\nEvidence: ${JSON.stringify(evidence)}`,
            },
          ],
          maxTokens: 600,
        });
        if (
          generated.text.trim() &&
          answerNumbersGrounded(generated.text, evidenceNumbers) &&
          !containsCausalClaim(generated.text)
        ) {
          answer = generated.text;
          provider = `${generated.provider}:${generated.model}`;
        } else {
          limitations.push(
            "AI phrasing was discarded because it could not be verified against tool evidence; the evidence summary is shown instead.",
          );
        }
      } catch {
        limitations.push("AI phrasing was unavailable; the evidence summary is shown instead.");
      }
    }

    await this.writeAudit(userId, "analytics.agent_asked", target.id, project.workspaceId, {
      tools: toolsUsed.length,
      grounded,
      provider,
    });
    return { answer, evidence, toolsUsed, grounded, provider, limitations };
  }

  /**
   * 3.14.18 decision-to-outcome: compute baseline/current from
   * the calculation engine, classify against explicit targets,
   * and template a summary that never overstates causality.
   */
  private async computeOutcome(
    userId: string,
    projectId: string,
    input: CreateOutcomeReviewInput,
  ): Promise<Omit<OutcomeReviewDto, "id" | "createdById" | "createdAt">> {
    const decision = await prisma.productEntity.findFirst({
      where: { id: input.decisionEntityId, projectId, type: "DECISION" },
      select: { id: true },
    });
    if (!decision) {
      throw new BadRequestException(
        "Outcome review references an unknown decision in this project.",
      );
    }
    const metricRow = await this.loadMetricRow(projectId, input.metricId);
    const dto = toMetricDto(metricRow);
    const calcOptions = {
      aggregation: dto.aggregation ?? "SUM",
      missingDataBehavior: dto.missingDataBehavior,
    };
    const baselineRows = await this.fetchCalcRows(input.metricId, {
      from: input.baselinePeriodStart,
      to: input.baselinePeriodEnd,
    });
    const currentRows = await this.fetchCalcRows(input.metricId, {
      from: input.currentPeriodStart,
      to: input.currentPeriodEnd,
    });
    const baselineValue = calculateMetricValue(calcOptions, baselineRows).value;
    const currentValue = calculateMetricValue(calcOptions, currentRows).value;
    const deltaPct =
      baselineValue === null || baselineValue === 0 || currentValue === null
        ? null
        : Math.round(((currentValue - baselineValue) / Math.abs(baselineValue)) * 100 * 1e10) /
          1e10;
    const verdict = classifyOutcome({
      baselineValue,
      currentValue,
      hasCurrentData: currentRows.length > 0,
      desiredDirection: input.desiredDirection,
      targetValue: input.targetValue ?? null,
      targetDeltaPct: input.targetDeltaPct ?? null,
    });
    const limitations: string[] = [
      "Improvement after a decision does not prove the decision caused it; confounding factors (seasonality, releases, acquisition mix) are not controlled here.",
    ];
    try {
      const quality = await this.getMetricQuality(userId, projectId, input.metricId, {
        from: input.currentPeriodStart,
        to: input.currentPeriodEnd,
      });
      if (quality.score < 80) {
        limitations.push(
          `Current-window data quality score is ${quality.score}; treat the comparison with caution.`,
        );
      }
    } catch {
      // Quality is advisory; classification already computed.
    }
    const summary = `Outcome for decision ${input.decisionEntityId} on ${dto.name}: baseline ${baselineValue ?? "—"} (baseline window), current ${currentValue ?? "—"} (current window), delta ${deltaPct ?? "—"}%. Classification: ${verdict}.`;
    return {
      projectId,
      decisionEntityId: input.decisionEntityId,
      metricId: input.metricId,
      baselineValue,
      currentValue,
      deltaPct,
      verdict,
      summary,
      desiredDirection: input.desiredDirection,
      targetValue: input.targetValue ?? null,
      targetDeltaPct: input.targetDeltaPct ?? null,
      limitations,
    };
  }

  async createOutcomeReview(
    userId: string,
    projectId: string,
    input: CreateOutcomeReviewInput,
  ): Promise<OutcomeReviewDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create outcome reviews");
    const computed = await this.computeOutcome(userId, projectId, input);
    const row = await prisma.analyticsOutcomeReview.create({
      data: {
        projectId,
        decisionEntityId: computed.decisionEntityId,
        metricId: computed.metricId,
        baselineValue: computed.baselineValue,
        currentValue: computed.currentValue,
        deltaPct: computed.deltaPct,
        verdict: computed.verdict,
        summary: computed.summary,
        desiredDirection: computed.desiredDirection,
        targetValue: computed.targetValue,
        targetDeltaPct: computed.targetDeltaPct,
        limitationsJson: JSON.stringify(computed.limitations),
        createdById: userId,
      },
    });
    await this.writeAudit(
      userId,
      "outcome_review.created",
      row.id,
      project.workspaceId,
      { verdict: computed.verdict, decisionEntityId: computed.decisionEntityId },
      "outcome_review",
    );
    return toOutcomeReviewDto(row as unknown as OutcomeReviewRow);
  }

  async listOutcomeReviews(userId: string, projectId: string): Promise<OutcomeReviewDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsOutcomeReview.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
    return (rows as unknown as OutcomeReviewRow[]).map(toOutcomeReviewDto);
  }

  /**
   * 3.14.19 product learnings: repository with DRAFT→ACTIVE
   * approval (optimistic status-checked transitions), linked
   * evidence/decisions/metrics/outcomes/experiments validated
   * in-project, and due-review listing. Approval never
   * overwrites the linked evidence or decision rows.
   */
  private async loadLearningRow(projectId: string, learningId: string): Promise<LearningRow> {
    const row = await prisma.productLearning.findFirst({
      where: { id: learningId, projectId },
    });
    if (!row) throw new NotFoundException("Learning not found in this project.");
    return row as unknown as LearningRow;
  }

  async createLearning(
    userId: string,
    projectId: string,
    input: CreateLearningInput,
  ): Promise<LearningDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create learnings");
    if (input.decisionEntityId) {
      const decision = await prisma.productEntity.findFirst({
        where: { id: input.decisionEntityId, projectId, type: "DECISION" },
        select: { id: true },
      });
      if (!decision) throw new BadRequestException("Learning references an unknown decision.");
    }
    if (input.metricEntityId) {
      const metric = await prisma.productEntity.findFirst({
        where: { id: input.metricEntityId, projectId, type: "METRIC" },
        select: { id: true },
      });
      if (!metric) throw new BadRequestException("Learning references an unknown metric.");
    }
    for (const evidenceId of input.evidenceEntityIds ?? []) {
      const evidence = await prisma.productEntity.findFirst({
        where: { id: evidenceId, projectId },
        select: { id: true },
      });
      if (!evidence) throw new BadRequestException("Learning references unknown evidence.");
    }
    if (input.outcomeReviewId) {
      const review = await prisma.analyticsOutcomeReview.findFirst({
        where: { id: input.outcomeReviewId, projectId },
        select: { id: true },
      });
      if (!review) throw new BadRequestException("Learning references an unknown outcome review.");
    }
    if (input.experimentId) {
      const experiment = await prisma.analyticsExperiment.findFirst({
        where: { id: input.experimentId, projectId },
        select: { id: true },
      });
      if (!experiment) throw new BadRequestException("Learning references an unknown experiment.");
    }
    const row = await prisma.productLearning.create({
      data: {
        projectId,
        title: input.title,
        conclusion: input.conclusion,
        evidenceJson: JSON.stringify(input.evidenceEntityIds ?? []),
        decisionEntityId: input.decisionEntityId ?? null,
        metricEntityId: input.metricEntityId ?? null,
        nextAction: input.nextAction ?? null,
        ownerId: input.ownerId ?? null,
        hypothesis: input.hypothesis ?? null,
        expectedOutcome: input.expectedOutcome ?? null,
        observedResult: input.observedResult ?? null,
        interpretation: input.interpretation ?? null,
        limitations: input.limitations ?? null,
        confidence: input.confidence ?? null,
        reviewerId: input.reviewerId ?? null,
        reviewDueAt: input.reviewDueAt ? new Date(input.reviewDueAt) : null,
        outcomeReviewId: input.outcomeReviewId ?? null,
        experimentId: input.experimentId ?? null,
        status: "DRAFT",
        createdById: userId,
      },
    });
    await this.writeAudit(
      userId,
      "learning.created",
      row.id,
      project.workspaceId,
      { decisionEntityId: input.decisionEntityId ?? null },
      "learning",
    );
    return toLearningDto(row as unknown as LearningRow);
  }

  async listLearnings(userId: string, projectId: string): Promise<LearningDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productLearning.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
    return (rows as unknown as LearningRow[]).map(toLearningDto);
  }

  async listDueLearningReviews(userId: string, projectId: string): Promise<LearningDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productLearning.findMany({
      where: {
        projectId,
        status: { not: "ARCHIVED" },
        reviewDueAt: { not: null, lte: new Date() },
      },
      orderBy: { reviewDueAt: "asc" },
    });
    return (rows as unknown as LearningRow[]).map(toLearningDto);
  }

  private async transitionLearning(
    userId: string,
    projectId: string,
    learningId: string,
    toStatus: "ACTIVE" | "ARCHIVED",
    allowedFrom: string[],
  ): Promise<LearningDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "review learnings");
    const current = await this.loadLearningRow(projectId, learningId);
    if (!allowedFrom.includes(current.status)) {
      throw new ConflictException(
        `Learning in status ${current.status} cannot move to ${toStatus}.`,
      );
    }
    const updated = await prisma.productLearning.updateMany({
      where: { id: learningId, projectId, status: current.status },
      data: { status: toStatus },
    });
    if (updated.count === 0) {
      throw new ConflictException("Learning changed concurrently; reload and retry.");
    }
    await this.writeAudit(
      userId,
      toStatus === "ACTIVE" ? "learning.approved" : "learning.archived",
      learningId,
      project.workspaceId,
      { from: current.status, to: toStatus },
      "learning",
    );
    return toLearningDto(await this.loadLearningRow(projectId, learningId));
  }

  async approveLearning(
    userId: string,
    projectId: string,
    learningId: string,
  ): Promise<LearningDto> {
    return this.transitionLearning(userId, projectId, learningId, "ACTIVE", ["DRAFT"]);
  }

  async archiveLearning(
    userId: string,
    projectId: string,
    learningId: string,
  ): Promise<LearningDto> {
    return this.transitionLearning(userId, projectId, learningId, "ARCHIVED", ["DRAFT", "ACTIVE"]);
  }

  /** 3.14.20: alert rule CRUD + deterministic evaluation + event history. */
  async createAlertRule(
    userId: string,
    projectId: string,
    input: CreateAlertRuleInput,
  ): Promise<AlertRuleDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create alert rules");
    await this.loadMetricRow(projectId, input.metricId);
    const row = await prisma.analyticsAlertRule.create({
      data: {
        projectId,
        metricId: input.metricId,
        title: input.title,
        operator: input.operator,
        threshold: input.threshold,
        windowDays: input.windowDays,
        cooldownHours: input.cooldownHours ?? 24,
        status: "ACTIVE",
      },
    });
    await this.writeAudit(
      userId,
      "alert_rule.created",
      row.id,
      project.workspaceId,
      {
        metricId: input.metricId,
        operator: input.operator,
      },
      "alert_rule",
    );
    return toAlertRuleDto(row as unknown as AlertRuleRow);
  }

  async listAlertRules(userId: string, projectId: string): Promise<AlertRuleDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsAlertRule.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
    return (rows as unknown as AlertRuleRow[]).map(toAlertRuleDto);
  }

  private async loadAlertRuleRow(projectId: string, alertRuleId: string) {
    const row = await prisma.analyticsAlertRule.findFirst({
      where: { id: alertRuleId, projectId },
    });
    if (!row) throw new NotFoundException("Alert rule not found in this project.");
    return row;
  }

  async evaluateAlertRule(
    userId: string,
    projectId: string,
    alertRuleId: string,
  ): Promise<AlertEvaluationResult> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "evaluate alert rules");
    const rule = await this.loadAlertRuleRow(projectId, alertRuleId);
    const ruleDto = toAlertRuleDto(rule as unknown as AlertRuleRow);
    if (ruleDto.status !== "ACTIVE") {
      return {
        alertRuleId,
        triggered: false,
        deduped: false,
        observedValue: null,
        summary: `${ruleDto.title}: rule is ${ruleDto.status}; evaluation skipped.`,
        event: null,
      };
    }
    const dto = toMetricDto(await this.loadMetricRow(projectId, ruleDto.metricId));
    const rows = await this.fetchCalcRows(ruleDto.metricId, {});
    const points = calculateMetricSeries(
      {
        aggregation: dto.aggregation ?? "SUM",
        missingDataBehavior: dto.missingDataBehavior,
        timeGrain: dto.timeGrain,
      },
      rows,
    ).map((p) => ({ periodStart: p.periodStart, value: p.value }));
    const quality = await this.getMetricQuality(userId, projectId, ruleDto.metricId, {});
    const outcome = evaluateAlertRulePure({
      rule: {
        id: ruleDto.id,
        operator: ruleDto.operator,
        threshold: ruleDto.threshold,
        windowDays: ruleDto.windowDays,
        title: ruleDto.title,
      },
      points,
      missingPeriodCount: quality.missingPeriodStarts.length,
      freshness: quality.freshness,
      agePeriods: quality.agePeriods,
    });
    if (!outcome.triggered) {
      return {
        alertRuleId,
        triggered: false,
        deduped: false,
        observedValue: outcome.observedValue,
        summary: outcome.summary,
        event: null,
      };
    }
    const existing = await prisma.analyticsAlertEvent.findFirst({
      where: { projectId, dedupKey: outcome.dedupKey },
      orderBy: { triggeredAt: "desc" },
    });
    if (existing) {
      return {
        alertRuleId,
        triggered: true,
        deduped: true,
        observedValue: outcome.observedValue,
        summary: outcome.summary,
        event: toAlertEventDto(existing as unknown as AlertEventRow),
      };
    }
    if (ruleDto.lastTriggeredAt) {
      const elapsedHours = (Date.now() - new Date(ruleDto.lastTriggeredAt).getTime()) / 3_600_000;
      if (elapsedHours < ruleDto.cooldownHours) {
        return {
          alertRuleId,
          triggered: true,
          deduped: true,
          observedValue: outcome.observedValue,
          summary: `${outcome.summary} (suppressed during ${ruleDto.cooldownHours}h cooldown)`,
          event: null,
        };
      }
    }
    const event = await prisma.analyticsAlertEvent.create({
      data: {
        alertRuleId: ruleDto.id,
        projectId,
        metricId: ruleDto.metricId,
        operator: ruleDto.operator,
        threshold: ruleDto.threshold,
        observedValue: outcome.observedValue,
        dedupKey: outcome.dedupKey,
        summary: outcome.summary,
      },
    });
    await prisma.analyticsAlertRule.updateMany({
      where: { id: alertRuleId, projectId },
      data: { lastTriggeredAt: new Date() },
    });
    await this.writeAudit(
      userId,
      "alert.triggered",
      event.id,
      project.workspaceId,
      {
        alertRuleId,
        dedupKey: outcome.dedupKey,
      },
      "alert_rule",
    );
    return {
      alertRuleId,
      triggered: true,
      deduped: false,
      observedValue: outcome.observedValue,
      summary: outcome.summary,
      event: toAlertEventDto(event as unknown as AlertEventRow),
    };
  }

  async listAlertEvents(
    userId: string,
    projectId: string,
    alertRuleId?: string,
  ): Promise<AlertEventDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsAlertEvent.findMany({
      where: { projectId, ...(alertRuleId ? { alertRuleId } : {}) },
      orderBy: { triggeredAt: "desc" },
      take: 200,
    });
    return (rows as unknown as AlertEventRow[]).map(toAlertEventDto);
  }

  async acknowledgeAlertEvent(
    userId: string,
    projectId: string,
    eventId: string,
  ): Promise<AlertEventDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "acknowledge alert events");
    const current = await prisma.analyticsAlertEvent.findFirst({
      where: { id: eventId, projectId },
    });
    if (!current) throw new NotFoundException("Alert event not found in this project.");
    const updated = await prisma.analyticsAlertEvent.updateMany({
      where: { id: eventId, projectId, acknowledgedAt: null },
      data: { acknowledgedAt: new Date(), acknowledgedById: userId },
    });
    if (updated.count === 0) {
      throw new ConflictException("Alert event already acknowledged.");
    }
    await this.writeAudit(
      userId,
      "alert.acknowledged",
      eventId,
      project.workspaceId,
      {
        alertRuleId: current.alertRuleId,
      },
      "alert_rule",
    );
    const row = await prisma.analyticsAlertEvent.findFirst({
      where: { id: eventId, projectId },
    });
    return toAlertEventDto(row as unknown as AlertEventRow);
  }

  /**
   * 3.14.21: turn an analytics finding into a connected DRAFT
   * artifact. Explicit user action only — drafts are never
   * auto-approved, sent externally, or allowed to mutate
   * approved decisions. Source lineage is embedded in the
   * artifact content/description and the audit event.
   */
  private reportDocContent(heading: string, lines: string[]): string {
    const blocks: Array<Record<string, unknown>> = [
      {
        type: "heading",
        attrs: { id: randomUUID(), level: 1 },
        content: [{ type: "text", text: heading }],
      },
      ...lines.map((line) => ({
        type: "paragraph",
        attrs: { id: randomUUID() },
        content: [{ type: "text", text: line }],
      })),
    ];
    return JSON.stringify({ type: "doc", content: blocks });
  }

  async createAnalyticsReport(
    userId: string,
    projectId: string,
    input: CreateAnalyticsReportInput,
  ): Promise<AnalyticsReportArtifactDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "draft analytics reports");
    const stamp = new Date().toISOString();
    const lineageNote = `Drafted ${stamp} from analytics source (approval required before use).`;

    switch (input.kind) {
      case "OUTCOME_REVIEW": {
        const review = await prisma.analyticsOutcomeReview.findFirst({
          where: { id: input.sourceEntityId, projectId },
        });
        if (!review) throw new NotFoundException("Outcome review not found in this project.");
        const dto = toOutcomeReviewDto(review as unknown as OutcomeReviewRow);
        const metric = toMetricDto(await this.loadMetricRow(projectId, dto.metricId));
        const title = input.title ?? `Outcome review — ${metric.name}`;
        const lineage = [
          `outcome_review:${dto.id}`,
          `decision:${dto.decisionEntityId}`,
          `metric:${dto.metricId}`,
        ];
        const doc = await this.documents.createDocument(userId, projectId, {
          title,
          documentType: "EXECUTIVE_SUMMARY",
          content: this.reportDocContent(title, [
            `Verdict: ${dto.verdict ?? "INCONCLUSIVE"}`,
            dto.summary ?? "No summary recorded.",
            `Baseline value: ${dto.baselineValue ?? "—"}; current value: ${dto.currentValue ?? "—"}; delta: ${dto.deltaPct ?? "—"}%.`,
            ...dto.limitations.map((l) => `Limitation: ${l}`),
            `Source lineage — ${lineage.join("; ")}.`,
            lineageNote,
          ]),
        });
        await this.writeAudit(
          userId,
          "analytics_report.drafted",
          doc.id,
          project.workspaceId,
          {
            kind: input.kind,
            sourceEntityId: input.sourceEntityId,
            artifactType: "DOCUMENT",
          },
          "analysis",
        );
        return {
          kind: input.kind,
          artifactType: "DOCUMENT",
          artifactId: doc.artifactId,
          title,
          sourceKind: "OUTCOME_REVIEW",
          sourceEntityId: input.sourceEntityId,
          lineage,
          status: "DRAFT",
        };
      }
      case "EXPERIMENT_REVIEW": {
        const experiment = await prisma.analyticsExperiment.findFirst({
          where: { id: input.sourceEntityId, projectId },
        });
        if (!experiment) throw new NotFoundException("Experiment not found in this project.");
        const dto = toExperimentDto(experiment as unknown as ExperimentRow);
        const latest = await prisma.analyticsExperimentResult.findFirst({
          where: { experimentId: dto.id },
          orderBy: { computedAt: "desc" },
        });
        let statsLine = "No evaluation recorded yet — run experiment evaluation first.";
        if (latest?.statsJson) {
          try {
            const stats = JSON.parse(latest.statsJson) as { verdict?: string; summary?: string };
            statsLine = `Latest evaluation (${latest.variantKey}): ${stats.verdict ?? "—"} — ${stats.summary ?? ""}`;
          } catch {
            statsLine = "Latest evaluation recorded (unreadable stats payload).";
          }
        }
        const title = input.title ?? `Experiment review — ${dto.name}`;
        const lineage = [`experiment:${dto.id}`, `experiment_key:${dto.key}`];
        if (dto.primaryMetricId) lineage.push(`metric:${dto.primaryMetricId}`);
        if (dto.decisionEntityId) lineage.push(`decision:${dto.decisionEntityId}`);
        const doc = await this.documents.createDocument(userId, projectId, {
          title,
          documentType: "CUSTOM",
          content: this.reportDocContent(title, [
            `Status: ${dto.status}`,
            `Hypothesis: ${dto.hypothesis}`,
            `Success criteria: ${dto.successCriteria ?? "—"}`,
            statsLine,
            `Source lineage — ${lineage.join("; ")}.`,
            lineageNote,
          ]),
        });
        await this.writeAudit(
          userId,
          "analytics_report.drafted",
          doc.id,
          project.workspaceId,
          {
            kind: input.kind,
            sourceEntityId: input.sourceEntityId,
            artifactType: "DOCUMENT",
          },
          "analysis",
        );
        return {
          kind: input.kind,
          artifactType: "DOCUMENT",
          artifactId: doc.artifactId,
          title,
          sourceKind: "EXPERIMENT",
          sourceEntityId: input.sourceEntityId,
          lineage,
          status: "DRAFT",
        };
      }
      case "EXECUTIVE_PRESENTATION": {
        const analysis = await prisma.analyticsAnalysis.findFirst({
          where: { id: input.sourceEntityId, projectId },
        });
        let metricName = "Product analytics";
        let lineage: string[];
        let sourceKind: AnalyticsReportArtifactDto["sourceKind"];
        if (analysis) {
          sourceKind = "ANALYSIS";
          lineage = [`analysis:${analysis.id}`, `analysis_kind:${analysis.kind}`];
          metricName = analysis.title;
        } else {
          const metric = toMetricDto(await this.loadMetricRow(projectId, input.sourceEntityId));
          sourceKind = "METRIC";
          metricName = metric.name;
          lineage = [`metric:${metric.id}`];
        }
        const title = input.title ?? `Executive summary — ${metricName}`;
        const deck = await this.presentations.createPresentation(userId, projectId, {
          title,
          description: `Executive presentation drafted from ${metricName}. Source lineage — ${lineage.join("; ")}. ${lineageNote}`,
        });
        await this.writeAudit(
          userId,
          "analytics_report.drafted",
          deck.id,
          project.workspaceId,
          {
            kind: input.kind,
            sourceEntityId: input.sourceEntityId,
            artifactType: "PRESENTATION",
          },
          "analysis",
        );
        return {
          kind: input.kind,
          artifactType: "PRESENTATION",
          artifactId: deck.id,
          title,
          sourceKind,
          sourceEntityId: input.sourceEntityId,
          lineage,
          status: "DRAFT",
        };
      }
      case "INVESTIGATION_TASK": {
        const event = await prisma.analyticsAlertEvent.findFirst({
          where: { id: input.sourceEntityId, projectId },
        });
        if (!event) throw new NotFoundException("Alert event not found in this project.");
        const dto = toAlertEventDto(event as unknown as AlertEventRow);
        const title = (input.title ?? `Investigate alert: ${dto.summary}`).slice(0, 500);
        const lineage = [
          `alert_event:${dto.id}`,
          `alert_rule:${dto.alertRuleId}`,
          `metric:${dto.metricId}`,
        ];
        const task = await this.tasks.createTask(userId, projectId, {
          title,
          description: `${dto.summary}\nObserved: ${dto.observedValue ?? "—"} vs threshold ${dto.threshold} (${dto.operator}).\nSource lineage — ${lineage.join("; ")}.\n${lineageNote}`,
          kind: "TASK",
          type: "TECHNICAL_INVESTIGATION",
          priority: "MEDIUM",
          sourceLinks: [{ kind: "MANUAL", id: dto.id, label: dto.summary.slice(0, 500) }],
          acceptanceCriteria: [
            "Review the alert event and its metric context.",
            "Record the investigation conclusion on the linked alert event.",
          ],
        });
        await this.writeAudit(
          userId,
          "analytics_report.drafted",
          task.id,
          project.workspaceId,
          {
            kind: input.kind,
            sourceEntityId: input.sourceEntityId,
            artifactType: "TASK",
          },
          "analysis",
        );
        return {
          kind: input.kind,
          artifactType: "TASK",
          artifactId: task.id,
          title,
          sourceKind: "ALERT_EVENT",
          sourceEntityId: input.sourceEntityId,
          lineage,
          status: "DRAFT",
        };
      }
      case "RESEARCH_DRAFT": {
        const analysis = await prisma.analyticsAnalysis.findFirst({
          where: { id: input.sourceEntityId, projectId },
        });
        if (!analysis) throw new NotFoundException("Analysis not found in this project.");
        const title = input.title ?? `Research investigation — ${analysis.title}`;
        const lineage = [`analysis:${analysis.id}`, `analysis_kind:${analysis.kind}`];
        const doc = await this.documents.createDocument(userId, projectId, {
          title,
          documentType: "RESEARCH_REPORT",
          content: this.reportDocContent(title, [
            "Investigation questions:",
            `What drives changes behind "${analysis.title}"?`,
            "Which segments or cohorts explain the movement?",
            "What decision or release coincides with the observed shift?",
            `Source lineage — ${lineage.join("; ")}.`,
            lineageNote,
          ]),
        });
        await this.writeAudit(
          userId,
          "analytics_report.drafted",
          doc.id,
          project.workspaceId,
          {
            kind: input.kind,
            sourceEntityId: input.sourceEntityId,
            artifactType: "DOCUMENT",
          },
          "analysis",
        );
        return {
          kind: input.kind,
          artifactType: "DOCUMENT",
          artifactId: doc.artifactId,
          title,
          sourceKind: "ANALYSIS",
          sourceEntityId: input.sourceEntityId,
          lineage,
          status: "DRAFT",
        };
      }
    }
  }

  /** 3.14.22: collaboration over analyses/dashboards via the
   * Stage 3.15 unified comment/review services (ANALYSIS and
   * DASHBOARD targets), project-checked before delegation. */
  private async assertCollabTarget(
    projectId: string,
    targetType: string,
    targetId: string,
  ): Promise<void> {
    if (targetType === "ANALYSIS") {
      const row = await prisma.analyticsAnalysis.findFirst({
        where: { id: targetId, projectId },
        select: { id: true },
      });
      if (!row) throw new NotFoundException("Analysis not found in this project.");
      return;
    }
    if (targetType === "DASHBOARD") {
      const row = await prisma.analyticsDashboard.findFirst({
        where: { id: targetId, projectId },
        select: { id: true },
      });
      if (!row) throw new NotFoundException("Dashboard not found in this project.");
      return;
    }
    throw new BadRequestException("Analytics collaboration targets are ANALYSIS or DASHBOARD.");
  }

  async createAnalyticsComment(
    userId: string,
    projectId: string,
    input: {
      targetType: "ANALYSIS" | "DASHBOARD";
      targetId: string;
      body: string;
      parentId?: string;
    },
  ): Promise<CommentDto> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    await this.assertCollabTarget(projectId, input.targetType, input.targetId);
    return this.comments.createComment(userId, project.workspaceId, {
      targetType: input.targetType,
      targetId: input.targetId,
      body: input.body,
      sourceRefs: [],
      ...(input.parentId ? { parentId: input.parentId } : {}),
    });
  }

  async listAnalyticsComments(
    userId: string,
    projectId: string,
    targetType: "ANALYSIS" | "DASHBOARD",
    targetId: string,
  ): Promise<CommentDto[]> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    await this.assertCollabTarget(projectId, targetType, targetId);
    return this.comments.listComments(userId, project.workspaceId, targetType, targetId);
  }

  async requestAnalyticsReview(
    userId: string,
    projectId: string,
    input: {
      targetType: "ANALYSIS" | "DASHBOARD";
      targetId: string;
      title: string;
      summary?: string;
      reviewerIds: string[];
      dueAt?: string;
    },
  ): Promise<ReviewRequestDto> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    await this.assertCollabTarget(projectId, input.targetType, input.targetId);
    return this.reviews.createReview(userId, project.workspaceId, {
      targetType: input.targetType,
      targetId: input.targetId,
      title: input.title,
      reviewerIds: input.reviewerIds,
      ...(input.summary ? { summary: input.summary } : {}),
      ...(input.dueAt ? { dueAt: input.dueAt } : {}),
    });
  }

  /** 3.14.22: per-user bookmarks (idempotent create). */
  async createAnalyticsBookmark(
    userId: string,
    projectId: string,
    input: CreateAnalyticsBookmarkInput,
  ): Promise<AnalyticsBookmarkDto> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    if (input.targetType === "METRIC") {
      await this.loadMetricRow(projectId, input.targetId);
    } else {
      await this.assertCollabTarget(projectId, input.targetType, input.targetId);
    }
    const existing = await prisma.analyticsBookmark.findFirst({
      where: { userId, targetType: input.targetType, targetId: input.targetId, projectId },
    });
    if (existing) return toBookmarkDto(existing as unknown as BookmarkRow);
    const row = await prisma.analyticsBookmark.create({
      data: { projectId, userId, targetType: input.targetType, targetId: input.targetId },
    });
    await this.writeAudit(
      userId,
      "analytics_bookmark.created",
      row.id,
      project.workspaceId,
      {
        targetType: input.targetType,
        targetId: input.targetId,
      },
      "analysis",
    );
    return toBookmarkDto(row as unknown as BookmarkRow);
  }

  async listAnalyticsBookmarks(userId: string, projectId: string): Promise<AnalyticsBookmarkDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsBookmark.findMany({
      where: { projectId, userId },
      orderBy: { createdAt: "desc" },
    });
    return (rows as unknown as BookmarkRow[]).map(toBookmarkDto);
  }

  async deleteAnalyticsBookmark(
    userId: string,
    projectId: string,
    targetType: string,
    targetId: string,
  ): Promise<{ deleted: boolean }> {
    await this.authz.assertProjectAccess(userId, projectId);
    const deleted = await prisma.analyticsBookmark.deleteMany({
      where: { projectId, userId, targetType, targetId },
    });
    if (deleted.count === 0) throw new NotFoundException("Bookmark not found.");
    return { deleted: true };
  }

  /** 3.14.22: Analysis Notebook — persist question → query → result → interpretation. */
  async createNotebookEntry(
    userId: string,
    projectId: string,
    input: CreateNotebookEntryInput,
  ): Promise<NotebookEntryDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "write notebook entries");
    let resultSummary = "No query attached.";
    if (input.analysisId) {
      const analysis = await prisma.analyticsAnalysis.findFirst({
        where: { id: input.analysisId, projectId },
      });
      if (!analysis) throw new NotFoundException("Analysis not found in this project.");
      const ran = await this.runAnalysis(userId, projectId, input.analysisId);
      const tagged = ran as unknown as Record<string, unknown>;
      const points = Array.isArray(tagged.points)
        ? (tagged.points as Array<Record<string, unknown>>)
        : null;
      const latest = points?.length ? points[points.length - 1]?.value : undefined;
      resultSummary = `Ran saved ${analysis.kind} analysis "${analysis.title}": ${
        typeof tagged.verdict === "string"
          ? `verdict ${tagged.verdict}`
          : latest !== undefined
            ? `latest value ${String(latest)} across ${points?.length ?? 0} points`
            : "completed"
      }.`;
    } else if (input.metricId) {
      await this.loadMetricRow(projectId, input.metricId);
      const series = await this.getMetricSeries(userId, projectId, input.metricId, {});
      const usable = series.points.filter((p) => p.value !== null);
      const last = usable[usable.length - 1];
      resultSummary = last
        ? `Latest ${series.timeGrain} value for metric ${input.metricId}: ${last.value} at ${last.periodStart}.`
        : `Metric ${input.metricId} has no data points yet.`;
    }
    const row = await prisma.analyticsNotebookEntry.create({
      data: {
        projectId,
        userId,
        question: input.question,
        metricId: input.metricId ?? null,
        analysisId: input.analysisId ?? null,
        resultSummary,
        interpretation: input.interpretation ?? null,
      },
    });
    await this.writeAudit(
      userId,
      "notebook_entry.created",
      row.id,
      project.workspaceId,
      {
        metricId: input.metricId ?? null,
        analysisId: input.analysisId ?? null,
      },
      "analysis",
    );
    return toNotebookEntryDto(row as unknown as NotebookEntryRow);
  }

  async listNotebookEntries(userId: string, projectId: string): Promise<NotebookEntryDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsNotebookEntry.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return (rows as unknown as NotebookEntryRow[]).map(toNotebookEntryDto);
  }

  /** 3.14.22: Metric Inspector — definition, calculation, source,
   * freshness, goals, and version history in one view. */
  async getMetricInspector(
    userId: string,
    projectId: string,
    metricId: string,
  ): Promise<MetricInspectorDto> {
    await this.authz.assertProjectAccess(userId, projectId);
    const metric = toMetricDto(await this.loadMetricRow(projectId, metricId));
    const [quality, versions] = await Promise.all([
      this.getMetricQuality(userId, projectId, metricId, {}),
      this.listMetricVersions(userId, projectId, metricId),
    ]);
    return {
      metric,
      quality,
      versions,
      calculation: {
        aggregation: metric.aggregation,
        timeGrain: metric.timeGrain,
        missingDataBehavior: metric.missingDataBehavior,
        numeratorDefinition: metric.numeratorDefinition,
        denominatorDefinition: metric.denominatorDefinition,
        populationDefinition: metric.populationDefinition,
      },
      goals: { baseline: metric.baseline, target: metric.target, unit: metric.unit },
    };
  }

  /** 3.14.22: Explain This Chart — explanation grounded in the
   * actual series numbers (templated under the test provider;
   * verified LLM path otherwise), causal language guarded. */
  async explainMetricChart(
    userId: string,
    projectId: string,
    metricId: string,
  ): Promise<ExplainChartResult> {
    await this.authz.assertProjectAccess(userId, projectId);
    const metric = toMetricDto(await this.loadMetricRow(projectId, metricId));
    const series = await this.getMetricSeries(userId, projectId, metricId, {});
    const quality = await this.getMetricQuality(userId, projectId, metricId, {});
    const usable = series.points.filter((p) => p.value !== null && Number.isFinite(p.value));
    const limitations = [
      "This explanation describes the observed series; correlation over time does not by itself establish causation.",
      `Data quality status: ${quality.status} (score ${quality.score}).`,
    ];
    if (usable.length === 0) {
      return {
        metricId,
        explanation: `${metric.name} has no data points to explain yet.`,
        evidence: [],
        limitations,
        provider: "template",
      };
    }
    const first = usable[0]!;
    const last = usable[usable.length - 1]!;
    const values = usable.map((p) => p.value!);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const changePct =
      first.value !== 0 ? ((last.value! - first.value!) / Math.abs(first.value!)) * 100 : 0;
    const evidence: ExplainChartResult["evidence"] = [
      {
        tool: "analytics.generate_chart",
        metricId,
        summary: `${usable.length} ${series.timeGrain} points from ${first.periodStart} to ${last.periodStart}.`,
        numbers: [first.value!, last.value!, min, max, Number(changePct.toFixed(2))],
      },
      {
        tool: "analytics.inspect_data_quality",
        metricId,
        summary: `Quality ${quality.status}, score ${quality.score}, freshness ${quality.freshness}.`,
        numbers: [quality.score, quality.presentPeriods, quality.expectedPeriods],
      },
    ];
    const evidenceNumbers = evidence.flatMap((e) => e.numbers);
    const templated = `${metric.name} moved from ${first.value} (${first.periodStart}) to ${last.value} (${last.periodStart}), a change of ${Number(changePct.toFixed(2))}%. The series ranged between ${min} and ${max} across ${usable.length} periods.`;
    let explanation = templated;
    let provider = "template";
    if (this.ai && this.ai.activeInfo().provider !== "test") {
      try {
        const generated = await this.ai.generate({
          messages: [
            {
              role: "system",
              content:
                "You explain an analytics chart using ONLY the numbers provided. Never claim causation from timing alone. Keep it to two sentences.",
            },
            {
              role: "user",
              content: `Metric: ${metric.name}. Series evidence: ${templated} Quality: ${quality.status} score ${quality.score}.`,
            },
          ],
          maxTokens: 300,
        });
        if (
          generated.text &&
          answerNumbersGrounded(generated.text, evidenceNumbers) &&
          !containsCausalClaim(generated.text)
        ) {
          explanation = generated.text;
          provider = generated.provider;
        } else {
          limitations.push(
            "LLM explanation failed grounding checks and was replaced with a templated summary.",
          );
        }
      } catch {
        limitations.push("LLM explanation unavailable; templated summary used.");
      }
    }
    return { metricId, explanation, evidence, limitations, provider };
  }

  /** 3.14.22: Product Outcome Timeline — decisions, milestones
   * (release markers), experiments, outcome reviews, approved
   * learnings, and latest metric observations on one view. */
  async getOutcomeTimeline(userId: string, projectId: string): Promise<OutcomeTimelineEventDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const events: OutcomeTimelineEventDto[] = [];
    const [decisions, milestones, experiments, reviews, learnings, metrics] = await Promise.all([
      prisma.productEntity.findMany({
        where: { projectId, type: "DECISION" },
        select: { id: true, title: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.productEntity.findMany({
        where: { projectId, type: "MILESTONE" },
        select: { id: true, title: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.analyticsExperiment.findMany({
        where: { projectId },
        select: { id: true, name: true, status: true, hypothesis: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.analyticsOutcomeReview.findMany({
        where: { projectId },
        select: { id: true, verdict: true, deltaPct: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.productLearning.findMany({
        where: { projectId, status: "ACTIVE" },
        select: { id: true, title: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.productEntity.findMany({
        where: { projectId, type: "METRIC" },
        select: { id: true, title: true },
        take: 50,
      }),
    ]);
    for (const d of decisions) {
      events.push({
        kind: "DECISION",
        id: d.id,
        at: d.createdAt.toISOString(),
        title: d.title,
        detail: `Decision recorded (status ${d.status}).`,
      });
    }
    for (const m of milestones) {
      events.push({
        kind: "MILESTONE",
        id: m.id,
        at: m.createdAt.toISOString(),
        title: m.title,
        detail: `Milestone/release marker (status ${m.status}).`,
      });
    }
    for (const e of experiments) {
      events.push({
        kind: "EXPERIMENT",
        id: e.id,
        at: e.createdAt.toISOString(),
        title: e.name,
        detail: `Experiment ${e.status}: ${e.hypothesis}`,
      });
    }
    for (const r of reviews) {
      events.push({
        kind: "OUTCOME_REVIEW",
        id: r.id,
        at: r.createdAt.toISOString(),
        title: `Outcome review — ${r.verdict ?? "INCONCLUSIVE"}`,
        detail: `Delta ${r.deltaPct ?? "—"}%.`,
      });
    }
    for (const l of learnings) {
      events.push({
        kind: "LEARNING",
        id: l.id,
        at: l.createdAt.toISOString(),
        title: l.title,
        detail: "Approved product learning.",
      });
    }
    if (metrics.length) {
      const latest = await prisma.metricMeasurement.findMany({
        where: { metricId: { in: metrics.map((m) => m.id) } },
        select: { metricId: true, periodStart: true, value: true },
        orderBy: { periodStart: "desc" },
        take: 500,
      });
      const seen = new Set<string>();
      for (const row of latest) {
        if (seen.has(row.metricId)) continue;
        seen.add(row.metricId);
        const metric = metrics.find((m) => m.id === row.metricId);
        events.push({
          kind: "METRIC_OBSERVATION",
          id: row.metricId,
          at: row.periodStart.toISOString(),
          title: metric?.title ?? "Metric",
          detail: `Latest observed value ${row.value}.`,
        });
      }
    }
    events.sort((a, b) => b.at.localeCompare(a.at));
    return events.slice(0, 200);
  }

  /** 3.14.9/3.14.11: run a saved QUERY or FUNNEL analysis (RETENTION lands in 3.14.12). */
  async runAnalysis(
    userId: string,
    projectId: string,
    analysisId: string,
  ): Promise<
    | MetricQueryResult
    | FunnelResult
    | RetentionResult
    | FeatureAdoptionResult
    | SegmentComparisonResult
    | ExperimentEvaluation
    | OutcomeReviewDto
  > {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const row = await prisma.analyticsAnalysis.findFirst({
      where: { id: analysisId, projectId },
    });
    if (!row) throw new NotFoundException("Analysis not found in this project.");
    if (
      row.kind !== "QUERY" &&
      row.kind !== "FUNNEL" &&
      row.kind !== "RETENTION" &&
      row.kind !== "ENGAGEMENT" &&
      row.kind !== "COMPARISON" &&
      row.kind !== "EXPERIMENT" &&
      row.kind !== "OUTCOME"
    ) {
      throw new ConflictException(`Analysis kind ${row.kind} is not executable yet.`);
    }
    let specJson: unknown;
    try {
      specJson = JSON.parse(row.specJson);
    } catch {
      throw new BadRequestException("Saved analysis spec is corrupted.");
    }
    if (row.kind === "FUNNEL") {
      const validatedFunnel = validateFunnelAnalysisSpec(specJson);
      if (!validatedFunnel.success) {
        throw new BadRequestException(`Invalid funnel spec: ${validatedFunnel.issues.join("; ")}`);
      }
      const { metricId, ...funnelSpec } = validatedFunnel.data;
      const result = await this.executeFunnelForProject(projectId, metricId, funnelSpec);
      await this.writeAudit(
        userId,
        "analysis.completed",
        row.id,
        project.workspaceId,
        { funnel: true, entered: result.enteredCount, converted: result.convertedCount },
        "analysis",
      );
      return result;
    }
    if (row.kind === "RETENTION") {
      const validatedRetention = validateRetentionAnalysisSpec(specJson);
      if (!validatedRetention.success) {
        throw new BadRequestException(
          `Invalid retention spec: ${validatedRetention.issues.join("; ")}`,
        );
      }
      const { metricId, ...retentionSpec } = validatedRetention.data;
      const result = await this.executeRetentionForProject(projectId, metricId, retentionSpec);
      await this.writeAudit(
        userId,
        "analysis.completed",
        row.id,
        project.workspaceId,
        { retention: true, mode: result.mode, subjects: result.subjectCount },
        "analysis",
      );
      return result;
    }
    if (row.kind === "ENGAGEMENT") {
      const validatedAdoption = validateFeatureAdoptionAnalysisSpec(specJson);
      if (!validatedAdoption.success) {
        throw new BadRequestException(
          `Invalid adoption spec: ${validatedAdoption.issues.join("; ")}`,
        );
      }
      const { metricId, ...adoptionSpec } = validatedAdoption.data;
      const result = await this.executeAdoptionForProject(projectId, metricId, adoptionSpec);
      await this.writeAudit(
        userId,
        "analysis.completed",
        row.id,
        project.workspaceId,
        { adoption: true, eligible: result.eligibleCount },
        "analysis",
      );
      return result;
    }
    if (row.kind === "COMPARISON") {
      const validatedComparison = validateSegmentComparisonAnalysisSpec(specJson);
      if (!validatedComparison.success) {
        throw new BadRequestException(
          `Invalid comparison spec: ${validatedComparison.issues.join("; ")}`,
        );
      }
      const { metricId, ...comparisonSpec } = validatedComparison.data;
      const result = await this.executeSegmentComparisonForProject(
        projectId,
        metricId,
        comparisonSpec,
      );
      await this.writeAudit(
        userId,
        "analysis.completed",
        row.id,
        project.workspaceId,
        { segmentation: true, population: result.population, groups: result.groups.length },
        "analysis",
      );
      return result;
    }
    if (row.kind === "EXPERIMENT") {
      const validatedEval = validateEvaluateExperimentAnalysisSpec(specJson);
      if (!validatedEval.success) {
        throw new BadRequestException(
          `Invalid experiment evaluation spec: ${validatedEval.issues.join("; ")}`,
        );
      }
      const { experimentId, ...evalInput } = validatedEval.data;
      const { evaluation } = await this.computeExperimentEvaluation(
        projectId,
        experimentId,
        evalInput,
      );
      await this.writeAudit(
        userId,
        "analysis.completed",
        row.id,
        project.workspaceId,
        { experimentEvaluation: true, verdict: evaluation.verdict },
        "analysis",
      );
      return evaluation;
    }
    if (row.kind === "OUTCOME") {
      const validatedOutcome = validateOutcomeAnalysisSpec(specJson);
      if (!validatedOutcome.success) {
        throw new BadRequestException(
          `Invalid outcome spec: ${validatedOutcome.issues.join("; ")}`,
        );
      }
      const computed = await this.computeOutcome(userId, projectId, validatedOutcome.data);
      await this.writeAudit(
        userId,
        "analysis.completed",
        row.id,
        project.workspaceId,
        { outcome: true, verdict: computed.verdict },
        "analysis",
      );
      return {
        ...computed,
        id: row.id,
        createdById: userId,
        createdAt: new Date().toISOString(),
      };
    }
    const validated = validateMetricQuerySpec(specJson);
    if (!validated.success) {
      throw new BadRequestException(`Invalid query spec: ${validated.issues.join("; ")}`);
    }
    const result = await this.executeQuerySpec(projectId, validated.data);
    await this.writeAudit(
      userId,
      "analysis.completed",
      row.id,
      project.workspaceId,
      { segments: result.segments.length, rowCount: result.rowCount },
      "analysis",
    );
    return result;
  }

  /** 3.14.10: every widget metricId must resolve in-project. */
  private async assertWidgetsValid(projectId: string, widgets: DashboardWidget[]): Promise<void> {
    const metricIds = [...new Set(widgets.map((w) => w.metricId))];
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "METRIC", id: { in: metricIds } },
      select: { id: true },
    });
    const known = new Set(rows.map((r) => r.id));
    const unknown = metricIds.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new BadRequestException(`Widgets reference unknown metrics: ${unknown.join(", ")}.`);
    }
  }

  async createDashboard(
    userId: string,
    projectId: string,
    input: CreateDashboardInput,
  ): Promise<DashboardDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create dashboards");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating dashboards.",
      );
    }
    await this.assertWidgetsValid(projectId, input.widgets);
    const row = await prisma.analyticsDashboard.create({
      data: {
        projectId,
        title: input.title,
        description: input.description ?? null,
        widgetsJson: JSON.stringify(input.widgets),
        createdById: userId,
      },
    });
    await this.writeAudit(
      userId,
      "dashboard.created",
      row.id,
      project.workspaceId,
      { widgets: input.widgets.length },
      "analytics_dashboard",
    );
    return toDashboardDto(row as unknown as DashboardRow);
  }

  async listDashboards(userId: string, projectId: string): Promise<DashboardDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsDashboard.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });
    return (rows as unknown as DashboardRow[]).map(toDashboardDto);
  }

  async updateDashboard(
    userId: string,
    projectId: string,
    dashboardId: string,
    input: UpdateDashboardInput,
  ): Promise<DashboardDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "update dashboards");
    const existing = await prisma.analyticsDashboard.findFirst({
      where: { id: dashboardId, projectId },
    });
    if (!existing) throw new NotFoundException("Dashboard not found in this project.");
    if (existing.version !== input.expectedVersion) {
      throw new ConflictException("Dashboard was modified by someone else. Reload and retry.");
    }
    if (input.widgets) await this.assertWidgetsValid(projectId, input.widgets);
    const updated = await prisma.analyticsDashboard.updateMany({
      where: { id: dashboardId, projectId, version: input.expectedVersion },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.widgets !== undefined ? { widgetsJson: JSON.stringify(input.widgets) } : {}),
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ConflictException("Dashboard was modified by someone else. Reload and retry.");
    }
    const fresh = await prisma.analyticsDashboard.findFirst({
      where: { id: dashboardId, projectId },
    });
    await this.writeAudit(
      userId,
      "dashboard.updated",
      dashboardId,
      project.workspaceId,
      { version: fresh?.version },
      "analytics_dashboard",
    );
    return toDashboardDto(fresh as unknown as DashboardRow);
  }

  async createDataSource(
    userId: string,
    projectId: string,
    input: CreateDataSourceInput,
  ): Promise<DataSourceDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create data sources");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating data sources.",
      );
    }
    const row = await prisma.analyticsDataSource.create({
      data: {
        projectId,
        kind: input.kind,
        name: input.name,
        configJson: JSON.stringify(input.config ?? {}),
      },
    });
    await this.writeAudit(
      userId,
      "datasource.created",
      row.id,
      project.workspaceId,
      { kind: input.kind },
      "analytics_data_source",
    );
    return toDataSourceDto(row as unknown as DataSourceRow);
  }

  async listDataSources(userId: string, projectId: string): Promise<DataSourceDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.analyticsDataSource.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });
    return (rows as unknown as DataSourceRow[]).map(toDataSourceDto);
  }
}
