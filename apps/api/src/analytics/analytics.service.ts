import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  type CreateDataSourceInput,
  type CreateMetricInput,
  type DataSourceDto,
  type MeasurementDto,
  type MeasurementListQuery,
  type MetricDto,
  type MetricTimeGrain,
  type MetricVersionDto,
  type RecordMeasurementInput,
  type UpdateMetricInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  parseMetricPayload,
  toDataSourceDto,
  toMeasurementDto,
  toMetricDto,
  toMetricVersionDto,
  type DataSourceRow,
  type MeasurementRow,
  type MetricEntityRow,
  type MetricVersionRow,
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
    await this.writeAudit(userId, "metric.created", row.id, project.workspaceId, {
      dataSource: true,
      kind: input.kind,
    });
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

function metricToDto(row: MetricEntityRow): MetricDto {
  return toMetricDto(row);
}
