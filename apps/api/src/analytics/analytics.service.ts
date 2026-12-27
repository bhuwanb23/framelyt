import { createHash } from "node:crypto";
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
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
  constructor(private readonly authz: AuthorizationService) {}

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
        ...(query.from ? { periodStart: { gte: new Date(query.from) } } : {}),
        ...(query.to ? { periodStart: { lte: new Date(query.to) } } : {}),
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
        ...(query.from ? { periodStart: { gte: new Date(query.from) } } : {}),
        ...(query.to ? { periodStart: { lte: new Date(query.to) } } : {}),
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
    };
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
      row.kind !== "COMPARISON"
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
