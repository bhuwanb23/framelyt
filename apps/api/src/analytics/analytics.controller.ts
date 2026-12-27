import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  createAnalysisInputSchema,
  createDashboardInputSchema,
  createDataSourceInputSchema,
  funnelQueryInputSchema,
  retentionQueryInputSchema,
  featureAdoptionQueryInputSchema,
  createSegmentInputSchema,
  segmentComparisonQueryInputSchema,
  createAnalyticsExperimentInputSchema,
  transitionExperimentInputSchema,
  createExperimentResultInputSchema,
  evaluateExperimentInputSchema,
  executeAnalyticsToolInputSchema,
  analyticsAgentAskInputSchema,
  createOutcomeReviewInputSchema,
  createLearningInputSchema,
  createAlertRuleInputSchema,
  createAnalyticsReportInputSchema,
  createAnalyticsCommentInputSchema,
  requestAnalyticsReviewInputSchema,
  createAnalyticsBookmarkInputSchema,
  createNotebookEntryInputSchema,
  metricExportQuerySchema,
  updateDashboardInputSchema,
  createMetricInputSchema,
  importMeasurementsInputSchema,
  measurementListQuerySchema,
  metricQualityQuerySchema,
  metricQuerySpecSchema,
  metricSeriesQuerySchema,
  recordMeasurementInputSchema,
  syncMeasurementsInputSchema,
  updateMetricInputSchema,
  type AnalysisDto,
  type ConnectionValidationDto,
  type CreateAnalysisInput,
  type CreateDashboardInput,
  type CreateDataSourceInput,
  type DashboardDto,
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
  type ExecuteAnalyticsToolInput,
  type AnalyticsAgentAskInput,
  type AnalyticsAgentAnswer,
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
  type CreateAnalyticsCommentInput,
  type RequestAnalyticsReviewInput,
  type CreateAnalyticsBookmarkInput,
  type AnalyticsBookmarkDto,
  type CreateNotebookEntryInput,
  type NotebookEntryDto,
  type MetricInspectorDto,
  type ExplainChartResult,
  type OutcomeTimelineEventDto,
  type CommentDto,
  type ReviewRequestDto,
  type AnalyticsCollabTargetType,
  type MetricExportQuery,
  type UpdateDashboardInput,
  type CreateMetricInput,
  type DataImportDto,
  type DataSourceDto,
  type DatasetDescriptor,
  type ImportMeasurementsInput,
  type MeasurementDto,
  type MeasurementImportResult,
  type MetricDefinitionReport,
  type MetricCalculationResult,
  type MetricQualityQuery,
  type MetricQualityReport,
  type MetricQueryResult,
  type MetricQuerySpec,
  type MetricSeriesQuery,
  type MetricSeriesResult,
  type SyncMeasurementsInput,
  type SyncResultDto,
  type MeasurementListQuery,
  type MetricDto,
  type MetricVersionDto,
  type RecordMeasurementInput,
  type UpdateMetricInput,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { AnalyticsService } from "./analytics.service.js";

/**
 * Stage 3.14.1/3.14.2: Product Analytics foundation endpoints —
 * versioned metric definitions, manual measurements, and data
 * sources. Import/connector/query/dashboard endpoints land in
 * Waves 3.14.5–3.14.10 on the same controller pattern.
 */
@ApiTags("analytics")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class AnalyticsController {
  constructor(
    @Inject(AnalyticsService)
    private readonly analytics: AnalyticsService,
  ) {}

  @Post("projects/:id/metrics")
  @ApiOperation({ summary: "Create a metric definition (3.14.2)" })
  createMetric(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createMetricInputSchema)) body: CreateMetricInput,
  ): Promise<MetricDto> {
    return this.analytics.createMetric(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/metrics")
  @ApiOperation({ summary: "List project metrics (3.14.2)" })
  listMetrics(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<MetricDto[]> {
    return this.analytics.listMetrics(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/metrics/:metricId")
  @ApiOperation({ summary: "Get one metric definition (3.14.2)" })
  getMetric(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
  ): Promise<MetricDto> {
    return this.analytics.getMetric(req.user?.id ?? "", projectId, metricId);
  }

  @Patch("projects/:id/metrics/:metricId")
  @ApiOperation({ summary: "Update a metric; definition changes create a new version (3.14.2)" })
  updateMetric(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(updateMetricInputSchema)) body: UpdateMetricInput,
  ): Promise<MetricDto> {
    return this.analytics.updateMetric(req.user?.id ?? "", projectId, metricId, body);
  }

  @Get("projects/:id/metrics/:metricId/versions")
  @ApiOperation({ summary: "List metric definition versions (3.14.2)" })
  listMetricVersions(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
  ): Promise<MetricVersionDto[]> {
    return this.analytics.listMetricVersions(req.user?.id ?? "", projectId, metricId);
  }

  @Get("projects/:id/metrics/:metricId/definition-report")
  @ApiOperation({ summary: "Definition completeness + dependency report (3.14.4)" })
  getDefinitionReport(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
  ): Promise<MetricDefinitionReport> {
    return this.analytics.getDefinitionReport(req.user?.id ?? "", projectId, metricId);
  }

  @Post("projects/:id/metrics/:metricId/measurements")
  @ApiOperation({ summary: "Record a manual measurement (3.14.2)" })
  recordMeasurement(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(recordMeasurementInputSchema)) body: RecordMeasurementInput,
  ): Promise<MeasurementDto> {
    return this.analytics.recordMeasurement(req.user?.id ?? "", projectId, metricId, body);
  }

  @Get("projects/:id/metrics/:metricId/measurements")
  @ApiOperation({ summary: "List measurements for a metric (3.14.2)" })
  listMeasurements(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Query(new ZodValidationPipe(measurementListQuerySchema)) query: MeasurementListQuery,
  ): Promise<MeasurementDto[]> {
    return this.analytics.listMeasurements(req.user?.id ?? "", projectId, metricId, query);
  }

  @Post("projects/:id/metrics/:metricId/calculate")
  @ApiOperation({ summary: "Deterministic single-value calculation (3.14.8)" })
  calculateMetric(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(metricSeriesQuerySchema)) body: MetricSeriesQuery,
  ): Promise<MetricCalculationResult> {
    return this.analytics.calculateMetric(req.user?.id ?? "", projectId, metricId, body ?? {});
  }

  @Get("projects/:id/metrics/:metricId/series")
  @ApiOperation({ summary: "Deterministic per-period series (3.14.8)" })
  getMetricSeries(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Query(new ZodValidationPipe(metricSeriesQuerySchema)) query: MetricSeriesQuery,
  ): Promise<MetricSeriesResult> {
    return this.analytics.getMetricSeries(req.user?.id ?? "", projectId, metricId, query ?? {});
  }

  @Get("projects/:id/metrics/:metricId/quality")
  @ApiOperation({ summary: "Data-quality report for a metric (3.14.7)" })
  getMetricQuality(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Query(new ZodValidationPipe(metricQualityQuerySchema)) query: MetricQualityQuery,
  ): Promise<MetricQualityReport> {
    return this.analytics.getMetricQuality(req.user?.id ?? "", projectId, metricId, query);
  }

  @Post("projects/:id/metrics/:metricId/import")
  @ApiOperation({ summary: "Import CSV/JSON measurements with validation report (3.14.5)" })
  importMeasurements(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(importMeasurementsInputSchema)) body: ImportMeasurementsInput,
  ): Promise<MeasurementImportResult> {
    return this.analytics.importMeasurements(req.user?.id ?? "", projectId, metricId, body);
  }

  @Get("projects/:id/analytics/imports")
  @ApiOperation({ summary: "List import provenance records (3.14.5)" })
  listImports(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query("metricId") metricId?: string,
  ): Promise<DataImportDto[]> {
    return this.analytics.listImports(req.user?.id ?? "", projectId, metricId);
  }

  @Post("projects/:id/analytics/dashboards")
  @ApiOperation({ summary: "Create a dashboard (3.14.10)" })
  createDashboard(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createDashboardInputSchema)) body: CreateDashboardInput,
  ): Promise<DashboardDto> {
    return this.analytics.createDashboard(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/dashboards")
  @ApiOperation({ summary: "List dashboards (3.14.10)" })
  listDashboards(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<DashboardDto[]> {
    return this.analytics.listDashboards(req.user?.id ?? "", projectId);
  }

  @Patch("projects/:id/analytics/dashboards/:dashboardId")
  @ApiOperation({ summary: "Update a dashboard, version-checked (3.14.10)" })
  updateDashboard(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("dashboardId") dashboardId: string,
    @Body(new ZodValidationPipe(updateDashboardInputSchema)) body: UpdateDashboardInput,
  ): Promise<DashboardDto> {
    return this.analytics.updateDashboard(req.user?.id ?? "", projectId, dashboardId, body);
  }

  @Post("projects/:id/metrics/query")
  @ApiOperation({ summary: "Ad-hoc typed metric query (3.14.9)" })
  queryMetric(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(metricQuerySpecSchema)) body: MetricQuerySpec,
  ): Promise<MetricQueryResult> {
    return this.analytics.queryMetric(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/analytics/analyses")
  @ApiOperation({ summary: "Save an analysis (3.14.9)" })
  createAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createAnalysisInputSchema)) body: CreateAnalysisInput,
  ): Promise<AnalysisDto> {
    return this.analytics.createAnalysis(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/analyses")
  @ApiOperation({ summary: "List saved analyses (3.14.9)" })
  listAnalyses(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<AnalysisDto[]> {
    return this.analytics.listAnalyses(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/analytics/analyses/:analysisId/run")
  @ApiOperation({ summary: "Run a saved QUERY/FUNNEL/RETENTION/ENGAGEMENT analysis (3.14.9–13)" })
  runAnalysis(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("analysisId") analysisId: string,
  ): Promise<
    | MetricQueryResult
    | FunnelResult
    | RetentionResult
    | FeatureAdoptionResult
    | SegmentComparisonResult
    | ExperimentEvaluation
    | OutcomeReviewDto
  > {
    return this.analytics.runAnalysis(req.user?.id ?? "", projectId, analysisId);
  }

  @Post("projects/:id/analytics/outcomes")
  @ApiOperation({ summary: "Create a decision-to-outcome review (3.14.18)" })
  createOutcomeReview(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createOutcomeReviewInputSchema)) body: CreateOutcomeReviewInput,
  ): Promise<OutcomeReviewDto> {
    return this.analytics.createOutcomeReview(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/outcomes")
  @ApiOperation({ summary: "List outcome reviews (3.14.18)" })
  listOutcomeReviews(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<OutcomeReviewDto[]> {
    return this.analytics.listOutcomeReviews(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/analytics/learnings")
  @ApiOperation({ summary: "Create a product learning (DRAFT) (3.14.19)" })
  createLearning(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createLearningInputSchema)) body: CreateLearningInput,
  ): Promise<LearningDto> {
    return this.analytics.createLearning(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/learnings")
  @ApiOperation({ summary: "List product learnings (3.14.19)" })
  listLearnings(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<LearningDto[]> {
    return this.analytics.listLearnings(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/analytics/learnings/due")
  @ApiOperation({ summary: "List learnings due for review (3.14.19)" })
  listDueLearningReviews(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<LearningDto[]> {
    return this.analytics.listDueLearningReviews(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/analytics/learnings/:learningId/approve")
  @ApiOperation({ summary: "Approve a DRAFT learning (3.14.19)" })
  approveLearning(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("learningId") learningId: string,
  ): Promise<LearningDto> {
    return this.analytics.approveLearning(req.user?.id ?? "", projectId, learningId);
  }

  @Post("projects/:id/analytics/learnings/:learningId/archive")
  @ApiOperation({ summary: "Archive a learning (3.14.19)" })
  archiveLearning(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("learningId") learningId: string,
  ): Promise<LearningDto> {
    return this.analytics.archiveLearning(req.user?.id ?? "", projectId, learningId);
  }

  @Post("projects/:id/analytics/alert-rules")
  @ApiOperation({ summary: "Create an alert rule (3.14.20)" })
  createAlertRule(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createAlertRuleInputSchema)) body: CreateAlertRuleInput,
  ): Promise<AlertRuleDto> {
    return this.analytics.createAlertRule(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/alert-rules")
  @ApiOperation({ summary: "List alert rules (3.14.20)" })
  listAlertRules(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<AlertRuleDto[]> {
    return this.analytics.listAlertRules(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/analytics/alert-rules/:alertRuleId/evaluate")
  @ApiOperation({ summary: "Evaluate an alert rule deterministically (3.14.20)" })
  evaluateAlertRule(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("alertRuleId") alertRuleId: string,
  ): Promise<AlertEvaluationResult> {
    return this.analytics.evaluateAlertRule(req.user?.id ?? "", projectId, alertRuleId);
  }

  @Get("projects/:id/analytics/alert-rules/:alertRuleId/events")
  @ApiOperation({ summary: "List alert events for a rule (3.14.20)" })
  listAlertRuleEvents(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("alertRuleId") alertRuleId: string,
  ): Promise<AlertEventDto[]> {
    return this.analytics.listAlertEvents(req.user?.id ?? "", projectId, alertRuleId);
  }

  @Get("projects/:id/analytics/alert-events")
  @ApiOperation({ summary: "List alert events in the project (3.14.20)" })
  listAlertEvents(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<AlertEventDto[]> {
    return this.analytics.listAlertEvents(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/analytics/alert-events/:eventId/acknowledge")
  @ApiOperation({ summary: "Acknowledge an alert event (3.14.20)" })
  acknowledgeAlertEvent(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("eventId") eventId: string,
  ): Promise<AlertEventDto> {
    return this.analytics.acknowledgeAlertEvent(req.user?.id ?? "", projectId, eventId);
  }

  @Post("projects/:id/analytics/reports")
  @ApiOperation({
    summary: "Draft a cross-studio report artifact from an analytics source (3.14.21)",
  })
  createAnalyticsReport(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createAnalyticsReportInputSchema)) body: CreateAnalyticsReportInput,
  ): Promise<AnalyticsReportArtifactDto> {
    return this.analytics.createAnalyticsReport(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/analytics/comments")
  @ApiOperation({ summary: "Comment on an analysis or dashboard (3.14.22)" })
  createAnalyticsComment(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createAnalyticsCommentInputSchema))
    body: CreateAnalyticsCommentInput,
  ): Promise<CommentDto> {
    return this.analytics.createAnalyticsComment(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/comments")
  @ApiOperation({ summary: "List comments on an analysis or dashboard (3.14.22)" })
  listAnalyticsComments(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query("targetType") targetType: AnalyticsCollabTargetType,
    @Query("targetId") targetId: string,
  ): Promise<CommentDto[]> {
    return this.analytics.listAnalyticsComments(
      req.user?.id ?? "",
      projectId,
      targetType,
      targetId,
    );
  }

  @Post("projects/:id/analytics/review-requests")
  @ApiOperation({ summary: "Request a review of an analysis or dashboard (3.14.22)" })
  requestAnalyticsReview(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(requestAnalyticsReviewInputSchema))
    body: RequestAnalyticsReviewInput,
  ): Promise<ReviewRequestDto> {
    return this.analytics.requestAnalyticsReview(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/analytics/bookmarks")
  @ApiOperation({ summary: "Bookmark an analysis, dashboard, or metric (3.14.22)" })
  createAnalyticsBookmark(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createAnalyticsBookmarkInputSchema))
    body: CreateAnalyticsBookmarkInput,
  ): Promise<AnalyticsBookmarkDto> {
    return this.analytics.createAnalyticsBookmark(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/bookmarks")
  @ApiOperation({ summary: "List my analytics bookmarks (3.14.22)" })
  listAnalyticsBookmarks(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<AnalyticsBookmarkDto[]> {
    return this.analytics.listAnalyticsBookmarks(req.user?.id ?? "", projectId);
  }

  @Delete("projects/:id/analytics/bookmarks")
  @ApiOperation({ summary: "Remove a bookmark (3.14.22)" })
  deleteAnalyticsBookmark(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Query("targetType") targetType: string,
    @Query("targetId") targetId: string,
  ): Promise<{ deleted: boolean }> {
    return this.analytics.deleteAnalyticsBookmark(
      req.user?.id ?? "",
      projectId,
      targetType,
      targetId,
    );
  }

  @Post("projects/:id/analytics/notebook")
  @ApiOperation({ summary: "Add an Analysis Notebook entry (3.14.22)" })
  createNotebookEntry(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createNotebookEntryInputSchema)) body: CreateNotebookEntryInput,
  ): Promise<NotebookEntryDto> {
    return this.analytics.createNotebookEntry(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/notebook")
  @ApiOperation({ summary: "List Analysis Notebook entries (3.14.22)" })
  listNotebookEntries(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<NotebookEntryDto[]> {
    return this.analytics.listNotebookEntries(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/metrics/:metricId/inspector")
  @ApiOperation({
    summary: "Metric Inspector: definition, calculation, freshness, goals, versions (3.14.22)",
  })
  getMetricInspector(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
  ): Promise<MetricInspectorDto> {
    return this.analytics.getMetricInspector(req.user?.id ?? "", projectId, metricId);
  }

  @Post("projects/:id/metrics/:metricId/explain")
  @ApiOperation({ summary: "Explain This Chart from actual series data (3.14.22)" })
  explainMetricChart(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
  ): Promise<ExplainChartResult> {
    return this.analytics.explainMetricChart(req.user?.id ?? "", projectId, metricId);
  }

  @Get("projects/:id/metrics/:metricId/export")
  @ApiOperation({ summary: "Export a metric's measurements as CSV (member-gated) (3.14.23)" })
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="metric-export.csv"')
  exportMetricCsv(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Query(new ZodValidationPipe(metricExportQuerySchema)) query: MetricExportQuery,
  ): Promise<string> {
    return this.analytics.exportMetricCsv(req.user?.id ?? "", projectId, metricId, query);
  }

  @Get("projects/:id/analytics/timeline")
  @ApiOperation({ summary: "Product Outcome Timeline (3.14.22)" })
  getOutcomeTimeline(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<OutcomeTimelineEventDto[]> {
    return this.analytics.getOutcomeTimeline(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/metrics/:metricId/segments/compare")
  @ApiOperation({ summary: "Run segment comparison over a metric's measurements (3.14.14)" })
  runSegmentComparison(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(segmentComparisonQueryInputSchema))
    body: SegmentComparisonQueryInput,
  ): Promise<SegmentComparisonResult> {
    return this.analytics.runSegmentComparison(req.user?.id ?? "", projectId, metricId, body);
  }

  @Post("projects/:id/analytics/segments")
  @ApiOperation({ summary: "Create a saved segment (3.14.14)" })
  createSegment(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createSegmentInputSchema)) body: CreateSegmentInput,
  ): Promise<SegmentDto> {
    return this.analytics.createSegment(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/segments")
  @ApiOperation({ summary: "List saved segments (3.14.14)" })
  listSegments(@Req() req: AuthedRequest, @Param("id") projectId: string): Promise<SegmentDto[]> {
    return this.analytics.listSegments(req.user?.id ?? "", projectId);
  }

  @Post("projects/:id/analytics/experiments")
  @ApiOperation({ summary: "Create an experiment (3.14.15)" })
  createExperiment(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createAnalyticsExperimentInputSchema))
    body: CreateAnalyticsExperimentInput,
  ): Promise<ExperimentDto> {
    return this.analytics.createExperiment(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/experiments")
  @ApiOperation({ summary: "List experiments (3.14.15)" })
  listExperiments(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<ExperimentDto[]> {
    return this.analytics.listExperiments(req.user?.id ?? "", projectId);
  }

  @Get("projects/:id/analytics/experiments/:experimentId")
  @ApiOperation({ summary: "Get an experiment (3.14.15)" })
  getExperiment(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("experimentId") experimentId: string,
  ): Promise<ExperimentDto> {
    return this.analytics.getExperiment(req.user?.id ?? "", projectId, experimentId);
  }

  @Post("projects/:id/analytics/experiments/:experimentId/transition")
  @ApiOperation({ summary: "Transition experiment lifecycle status (3.14.15)" })
  transitionExperiment(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("experimentId") experimentId: string,
    @Body(new ZodValidationPipe(transitionExperimentInputSchema)) body: TransitionExperimentInput,
  ): Promise<ExperimentDto> {
    return this.analytics.transitionExperiment(req.user?.id ?? "", projectId, experimentId, body);
  }

  @Post("projects/:id/analytics/experiments/:experimentId/results")
  @ApiOperation({ summary: "Record a variant result (3.14.15)" })
  createExperimentResult(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("experimentId") experimentId: string,
    @Body(new ZodValidationPipe(createExperimentResultInputSchema))
    body: CreateExperimentResultInput,
  ): Promise<ExperimentResultDto> {
    return this.analytics.createExperimentResult(req.user?.id ?? "", projectId, experimentId, body);
  }

  @Get("projects/:id/analytics/experiments/:experimentId/results")
  @ApiOperation({ summary: "List experiment results (3.14.15)" })
  listExperimentResults(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("experimentId") experimentId: string,
  ): Promise<ExperimentResultDto[]> {
    return this.analytics.listExperimentResults(req.user?.id ?? "", projectId, experimentId);
  }

  @Post("projects/:id/analytics/experiments/:experimentId/evaluate")
  @ApiOperation({ summary: "Evaluate experiment proportions with uncertainty (3.14.16)" })
  evaluateExperiment(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("experimentId") experimentId: string,
    @Body(new ZodValidationPipe(evaluateExperimentInputSchema)) body: EvaluateExperimentInput,
  ): Promise<ExperimentEvaluation> {
    return this.analytics.evaluateExperiment(req.user?.id ?? "", projectId, experimentId, body);
  }

  @Post("projects/:id/analytics/agent/tools/execute")
  @ApiOperation({ summary: "Execute one analytics agent tool (3.14.17)" })
  executeAnalyticsTool(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(executeAnalyticsToolInputSchema)) body: ExecuteAnalyticsToolInput,
  ): Promise<unknown> {
    return this.analytics.executeAnalyticsTool(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/analytics/agent/ask")
  @ApiOperation({ summary: "Ask the AI analytics agent (evidence-grounded) (3.14.17)" })
  askAnalyticsAgent(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(analyticsAgentAskInputSchema)) body: AnalyticsAgentAskInput,
  ): Promise<AnalyticsAgentAnswer> {
    return this.analytics.askAnalyticsAgent(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:id/metrics/:metricId/adoption")
  @ApiOperation({ summary: "Run feature adoption & engagement over event measurements (3.14.13)" })
  runAdoption(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(featureAdoptionQueryInputSchema)) body: FeatureAdoptionQueryInput,
  ): Promise<FeatureAdoptionResult> {
    return this.analytics.runAdoption(req.user?.id ?? "", projectId, metricId, body);
  }

  @Post("projects/:id/metrics/:metricId/retention")
  @ApiOperation({ summary: "Run cohort retention over activity measurements (3.14.12)" })
  runRetention(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(retentionQueryInputSchema)) body: RetentionQueryInput,
  ): Promise<RetentionResult> {
    return this.analytics.runRetention(req.user?.id ?? "", projectId, metricId, body);
  }

  @Post("projects/:id/metrics/:metricId/funnel")
  @ApiOperation({ summary: "Run an ordered funnel over event measurements (3.14.11)" })
  runFunnel(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(funnelQueryInputSchema)) body: FunnelQueryInput,
  ): Promise<FunnelResult> {
    return this.analytics.runFunnel(req.user?.id ?? "", projectId, metricId, body);
  }

  @Post("projects/:id/analytics/data-sources/:sourceId/validate")
  @ApiOperation({ summary: "Validate a connector connection (3.14.6)" })
  validateDataSource(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("sourceId") sourceId: string,
  ): Promise<ConnectionValidationDto> {
    return this.analytics.validateDataSource(req.user?.id ?? "", projectId, sourceId);
  }

  @Get("projects/:id/analytics/data-sources/:sourceId/datasets")
  @ApiOperation({ summary: "Discover connector datasets (3.14.6)" })
  listDatasets(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("sourceId") sourceId: string,
  ): Promise<DatasetDescriptor[]> {
    return this.analytics.listDatasets(req.user?.id ?? "", projectId, sourceId);
  }

  @Post("projects/:id/metrics/:metricId/sync")
  @ApiOperation({ summary: "Sync connector rows into measurements (3.14.6)" })
  syncMeasurements(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Param("metricId") metricId: string,
    @Body(new ZodValidationPipe(syncMeasurementsInputSchema)) body: SyncMeasurementsInput,
  ): Promise<SyncResultDto> {
    return this.analytics.syncMeasurements(req.user?.id ?? "", projectId, metricId, body);
  }

  @Post("projects/:id/analytics/data-sources")
  @ApiOperation({ summary: "Register a data source (3.14.2)" })
  createDataSource(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
    @Body(new ZodValidationPipe(createDataSourceInputSchema)) body: CreateDataSourceInput,
  ): Promise<DataSourceDto> {
    return this.analytics.createDataSource(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:id/analytics/data-sources")
  @ApiOperation({ summary: "List data sources (3.14.2)" })
  listDataSources(
    @Req() req: AuthedRequest,
    @Param("id") projectId: string,
  ): Promise<DataSourceDto[]> {
    return this.analytics.listDataSources(req.user?.id ?? "", projectId);
  }
}
