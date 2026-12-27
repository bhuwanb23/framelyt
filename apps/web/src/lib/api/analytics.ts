import type {
  AnalysisDto,
  ConnectionValidationDto,
  CreateAnalysisInput,
  CreateDashboardInput,
  CreateDataSourceInput,
  DashboardDto,
  FunnelQueryInput,
  FunnelResult,
  RetentionQueryInput,
  RetentionResult,
  FeatureAdoptionQueryInput,
  FeatureAdoptionResult,
  CreateSegmentInput,
  SegmentDto,
  SegmentComparisonQueryInput,
  SegmentComparisonResult,
  CreateAnalyticsExperimentInput,
  ExperimentDto,
  ExperimentResultDto,
  TransitionExperimentInput,
  CreateExperimentResultInput,
  EvaluateExperimentInput,
  ExperimentEvaluation,
  ExecuteAnalyticsToolInput,
  AnalyticsAgentAskInput,
  AnalyticsAgentAnswer,
  CreateOutcomeReviewInput,
  OutcomeReviewDto,
  CreateLearningInput,
  LearningDto,
  CreateAlertRuleInput,
  AlertRuleDto,
  AlertEventDto,
  AlertEvaluationResult,
  CreateAnalyticsReportInput,
  AnalyticsReportArtifactDto,
  CreateAnalyticsCommentInput,
  RequestAnalyticsReviewInput,
  CreateAnalyticsBookmarkInput,
  AnalyticsBookmarkDto,
  CreateNotebookEntryInput,
  NotebookEntryDto,
  MetricInspectorDto,
  ExplainChartResult,
  OutcomeTimelineEventDto,
  CommentDto,
  ReviewRequestDto,
  UpdateDashboardInput,
  CreateMetricInput,
  DataImportDto,
  DataSourceDto,
  DatasetDescriptor,
  ImportMeasurementsInput,
  MeasurementDto,
  MeasurementImportResult,
  MetricCalculationResult,
  MetricDefinitionReport,
  MetricQueryResult,
  MetricQuerySpec,
  MetricSeriesResult,
  MetricDto,
  MetricQualityReport,
  MetricVersionDto,
  RecordMeasurementInput,
  SyncMeasurementsInput,
  SyncResultDto,
  UpdateMetricInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

/** Stage 3.14 Product Analytics Studio client (3.14.1–3.14.3). */
const json = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});

export function listMetrics(projectId: string): Promise<MetricDto[]> {
  return apiFetch<MetricDto[]>(`/projects/${projectId}/metrics`);
}

export function createMetric(projectId: string, input: CreateMetricInput): Promise<MetricDto> {
  return apiFetch<MetricDto>(`/projects/${projectId}/metrics`, json(input));
}

export function getMetric(projectId: string, metricId: string): Promise<MetricDto> {
  return apiFetch<MetricDto>(`/projects/${projectId}/metrics/${metricId}`);
}

export function updateMetric(
  projectId: string,
  metricId: string,
  input: UpdateMetricInput,
): Promise<MetricDto> {
  return apiFetch<MetricDto>(`/projects/${projectId}/metrics/${metricId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function getMetricDefinitionReport(
  projectId: string,
  metricId: string,
): Promise<MetricDefinitionReport> {
  return apiFetch<MetricDefinitionReport>(
    `/projects/${projectId}/metrics/${metricId}/definition-report`,
  );
}

export function calculateMetric(
  projectId: string,
  metricId: string,
): Promise<MetricCalculationResult> {
  return apiFetch<MetricCalculationResult>(
    `/projects/${projectId}/metrics/${metricId}/calculate`,
    json({}),
  );
}

export function getMetricSeries(projectId: string, metricId: string): Promise<MetricSeriesResult> {
  return apiFetch<MetricSeriesResult>(`/projects/${projectId}/metrics/${metricId}/series`);
}

export function getMetricQuality(
  projectId: string,
  metricId: string,
): Promise<MetricQualityReport> {
  return apiFetch<MetricQualityReport>(`/projects/${projectId}/metrics/${metricId}/quality`);
}

export function listMetricVersions(
  projectId: string,
  metricId: string,
): Promise<MetricVersionDto[]> {
  return apiFetch<MetricVersionDto[]>(`/projects/${projectId}/metrics/${metricId}/versions`);
}

export function listMeasurements(
  projectId: string,
  metricId: string,
  limit = 100,
): Promise<MeasurementDto[]> {
  return apiFetch<MeasurementDto[]>(
    `/projects/${projectId}/metrics/${metricId}/measurements?limit=${limit}`,
  );
}

export function recordMeasurement(
  projectId: string,
  metricId: string,
  input: RecordMeasurementInput,
): Promise<MeasurementDto> {
  return apiFetch<MeasurementDto>(
    `/projects/${projectId}/metrics/${metricId}/measurements`,
    json(input),
  );
}

export function importMeasurements(
  projectId: string,
  metricId: string,
  input: ImportMeasurementsInput,
): Promise<MeasurementImportResult> {
  return apiFetch<MeasurementImportResult>(
    `/projects/${projectId}/metrics/${metricId}/import`,
    json(input),
  );
}

export function listImports(projectId: string, metricId?: string): Promise<DataImportDto[]> {
  const suffix = metricId ? `?metricId=${metricId}` : "";
  return apiFetch<DataImportDto[]>(`/projects/${projectId}/analytics/imports${suffix}`);
}

export function listDataSources(projectId: string): Promise<DataSourceDto[]> {
  return apiFetch<DataSourceDto[]>(`/projects/${projectId}/analytics/data-sources`);
}

export function createDashboard(
  projectId: string,
  input: CreateDashboardInput,
): Promise<DashboardDto> {
  return apiFetch<DashboardDto>(`/projects/${projectId}/analytics/dashboards`, json(input));
}

export function listDashboards(projectId: string): Promise<DashboardDto[]> {
  return apiFetch<DashboardDto[]>(`/projects/${projectId}/analytics/dashboards`);
}

export function updateDashboard(
  projectId: string,
  dashboardId: string,
  input: UpdateDashboardInput,
): Promise<DashboardDto> {
  return apiFetch<DashboardDto>(`/projects/${projectId}/analytics/dashboards/${dashboardId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function queryMetric(projectId: string, spec: MetricQuerySpec): Promise<MetricQueryResult> {
  return apiFetch<MetricQueryResult>(`/projects/${projectId}/metrics/query`, json(spec));
}

export function createAnalysis(
  projectId: string,
  input: CreateAnalysisInput,
): Promise<AnalysisDto> {
  return apiFetch<AnalysisDto>(`/projects/${projectId}/analytics/analyses`, json(input));
}

export function listAnalyses(projectId: string): Promise<AnalysisDto[]> {
  return apiFetch<AnalysisDto[]>(`/projects/${projectId}/analytics/analyses`);
}

export function runAnalysis(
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
  return apiFetch<
    | MetricQueryResult
    | FunnelResult
    | RetentionResult
    | FeatureAdoptionResult
    | SegmentComparisonResult
    | ExperimentEvaluation
    | OutcomeReviewDto
  >(`/projects/${projectId}/analytics/analyses/${analysisId}/run`, { method: "POST" });
}

export function runRetention(
  projectId: string,
  metricId: string,
  input: RetentionQueryInput,
): Promise<RetentionResult> {
  return apiFetch<RetentionResult>(
    `/projects/${projectId}/metrics/${metricId}/retention`,
    json(input),
  );
}

export function createSegment(projectId: string, input: CreateSegmentInput): Promise<SegmentDto> {
  return apiFetch<SegmentDto>(`/projects/${projectId}/analytics/segments`, json(input));
}

export function listSegments(projectId: string): Promise<SegmentDto[]> {
  return apiFetch<SegmentDto[]>(`/projects/${projectId}/analytics/segments`);
}

export function compareSegments(
  projectId: string,
  metricId: string,
  input: SegmentComparisonQueryInput,
): Promise<SegmentComparisonResult> {
  return apiFetch<SegmentComparisonResult>(
    `/projects/${projectId}/metrics/${metricId}/segments/compare`,
    json(input),
  );
}

export function createExperiment(
  projectId: string,
  input: CreateAnalyticsExperimentInput,
): Promise<ExperimentDto> {
  return apiFetch<ExperimentDto>(`/projects/${projectId}/analytics/experiments`, json(input));
}

export function listExperiments(projectId: string): Promise<ExperimentDto[]> {
  return apiFetch<ExperimentDto[]>(`/projects/${projectId}/analytics/experiments`);
}

export function transitionExperiment(
  projectId: string,
  experimentId: string,
  input: TransitionExperimentInput,
): Promise<ExperimentDto> {
  return apiFetch<ExperimentDto>(
    `/projects/${projectId}/analytics/experiments/${experimentId}/transition`,
    json(input),
  );
}

export function createExperimentResult(
  projectId: string,
  experimentId: string,
  input: CreateExperimentResultInput,
): Promise<ExperimentResultDto> {
  return apiFetch<ExperimentResultDto>(
    `/projects/${projectId}/analytics/experiments/${experimentId}/results`,
    json(input),
  );
}

export function listExperimentResults(
  projectId: string,
  experimentId: string,
): Promise<ExperimentResultDto[]> {
  return apiFetch<ExperimentResultDto[]>(
    `/projects/${projectId}/analytics/experiments/${experimentId}/results`,
  );
}

export function evaluateExperiment(
  projectId: string,
  experimentId: string,
  input: EvaluateExperimentInput,
): Promise<ExperimentEvaluation> {
  return apiFetch<ExperimentEvaluation>(
    `/projects/${projectId}/analytics/experiments/${experimentId}/evaluate`,
    json(input),
  );
}

export function executeAnalyticsTool(
  projectId: string,
  input: ExecuteAnalyticsToolInput,
): Promise<unknown> {
  return apiFetch<unknown>(`/projects/${projectId}/analytics/agent/tools/execute`, json(input));
}

export function askAnalyticsAgent(
  projectId: string,
  input: AnalyticsAgentAskInput,
): Promise<AnalyticsAgentAnswer> {
  return apiFetch<AnalyticsAgentAnswer>(`/projects/${projectId}/analytics/agent/ask`, json(input));
}

export function createOutcomeReview(
  projectId: string,
  input: CreateOutcomeReviewInput,
): Promise<OutcomeReviewDto> {
  return apiFetch<OutcomeReviewDto>(`/projects/${projectId}/analytics/outcomes`, json(input));
}

export function listOutcomeReviews(projectId: string): Promise<OutcomeReviewDto[]> {
  return apiFetch<OutcomeReviewDto[]>(`/projects/${projectId}/analytics/outcomes`);
}

export function createLearning(
  projectId: string,
  input: CreateLearningInput,
): Promise<LearningDto> {
  return apiFetch<LearningDto>(`/projects/${projectId}/analytics/learnings`, json(input));
}

export function listLearnings(projectId: string): Promise<LearningDto[]> {
  return apiFetch<LearningDto[]>(`/projects/${projectId}/analytics/learnings`);
}

export function listDueLearningReviews(projectId: string): Promise<LearningDto[]> {
  return apiFetch<LearningDto[]>(`/projects/${projectId}/analytics/learnings/due`);
}

export function approveLearning(projectId: string, learningId: string): Promise<LearningDto> {
  return apiFetch<LearningDto>(`/projects/${projectId}/analytics/learnings/${learningId}/approve`, {
    method: "POST",
  });
}

export function archiveLearning(projectId: string, learningId: string): Promise<LearningDto> {
  return apiFetch<LearningDto>(`/projects/${projectId}/analytics/learnings/${learningId}/archive`, {
    method: "POST",
  });
}

export function createAlertRule(
  projectId: string,
  input: CreateAlertRuleInput,
): Promise<AlertRuleDto> {
  return apiFetch<AlertRuleDto>(`/projects/${projectId}/analytics/alert-rules`, json(input));
}

export function listAlertRules(projectId: string): Promise<AlertRuleDto[]> {
  return apiFetch<AlertRuleDto[]>(`/projects/${projectId}/analytics/alert-rules`);
}

export function evaluateAlertRule(
  projectId: string,
  alertRuleId: string,
): Promise<AlertEvaluationResult> {
  return apiFetch<AlertEvaluationResult>(
    `/projects/${projectId}/analytics/alert-rules/${alertRuleId}/evaluate`,
    { method: "POST" },
  );
}

export function listAlertEvents(projectId: string): Promise<AlertEventDto[]> {
  return apiFetch<AlertEventDto[]>(`/projects/${projectId}/analytics/alert-events`);
}

export function acknowledgeAlertEvent(projectId: string, eventId: string): Promise<AlertEventDto> {
  return apiFetch<AlertEventDto>(
    `/projects/${projectId}/analytics/alert-events/${eventId}/acknowledge`,
    { method: "POST" },
  );
}

export function createAnalyticsReport(
  projectId: string,
  input: CreateAnalyticsReportInput,
): Promise<AnalyticsReportArtifactDto> {
  return apiFetch<AnalyticsReportArtifactDto>(
    `/projects/${projectId}/analytics/reports`,
    json(input),
  );
}

export function createAnalyticsComment(
  projectId: string,
  input: CreateAnalyticsCommentInput,
): Promise<CommentDto> {
  return apiFetch<CommentDto>(`/projects/${projectId}/analytics/comments`, json(input));
}

export function listAnalyticsComments(
  projectId: string,
  targetType: "ANALYSIS" | "DASHBOARD",
  targetId: string,
): Promise<CommentDto[]> {
  return apiFetch<CommentDto[]>(
    `/projects/${projectId}/analytics/comments?targetType=${targetType}&targetId=${targetId}`,
  );
}

export function requestAnalyticsReview(
  projectId: string,
  input: RequestAnalyticsReviewInput,
): Promise<ReviewRequestDto> {
  return apiFetch<ReviewRequestDto>(
    `/projects/${projectId}/analytics/review-requests`,
    json(input),
  );
}

export function createAnalyticsBookmark(
  projectId: string,
  input: CreateAnalyticsBookmarkInput,
): Promise<AnalyticsBookmarkDto> {
  return apiFetch<AnalyticsBookmarkDto>(`/projects/${projectId}/analytics/bookmarks`, json(input));
}

export function listAnalyticsBookmarks(projectId: string): Promise<AnalyticsBookmarkDto[]> {
  return apiFetch<AnalyticsBookmarkDto[]>(`/projects/${projectId}/analytics/bookmarks`);
}

export function deleteAnalyticsBookmark(
  projectId: string,
  targetType: string,
  targetId: string,
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(
    `/projects/${projectId}/analytics/bookmarks?targetType=${targetType}&targetId=${targetId}`,
    { method: "DELETE" },
  );
}

export function createNotebookEntry(
  projectId: string,
  input: CreateNotebookEntryInput,
): Promise<NotebookEntryDto> {
  return apiFetch<NotebookEntryDto>(`/projects/${projectId}/analytics/notebook`, json(input));
}

export function listNotebookEntries(projectId: string): Promise<NotebookEntryDto[]> {
  return apiFetch<NotebookEntryDto[]>(`/projects/${projectId}/analytics/notebook`);
}

export function getMetricInspector(
  projectId: string,
  metricId: string,
): Promise<MetricInspectorDto> {
  return apiFetch<MetricInspectorDto>(`/projects/${projectId}/metrics/${metricId}/inspector`);
}

export function explainMetricChart(
  projectId: string,
  metricId: string,
): Promise<ExplainChartResult> {
  return apiFetch<ExplainChartResult>(`/projects/${projectId}/metrics/${metricId}/explain`, {
    method: "POST",
  });
}

export function getOutcomeTimeline(projectId: string): Promise<OutcomeTimelineEventDto[]> {
  return apiFetch<OutcomeTimelineEventDto[]>(`/projects/${projectId}/analytics/timeline`);
}

export function runAdoption(
  projectId: string,
  metricId: string,
  input: FeatureAdoptionQueryInput,
): Promise<FeatureAdoptionResult> {
  return apiFetch<FeatureAdoptionResult>(
    `/projects/${projectId}/metrics/${metricId}/adoption`,
    json(input),
  );
}

export function runFunnel(
  projectId: string,
  metricId: string,
  input: FunnelQueryInput,
): Promise<FunnelResult> {
  return apiFetch<FunnelResult>(`/projects/${projectId}/metrics/${metricId}/funnel`, json(input));
}

export function validateDataSource(
  projectId: string,
  sourceId: string,
): Promise<ConnectionValidationDto> {
  return apiFetch<ConnectionValidationDto>(
    `/projects/${projectId}/analytics/data-sources/${sourceId}/validate`,
    { method: "POST" },
  );
}

export function listDatasets(projectId: string, sourceId: string): Promise<DatasetDescriptor[]> {
  return apiFetch<DatasetDescriptor[]>(
    `/projects/${projectId}/analytics/data-sources/${sourceId}/datasets`,
  );
}

export function syncMeasurements(
  projectId: string,
  metricId: string,
  input: SyncMeasurementsInput,
): Promise<SyncResultDto> {
  return apiFetch<SyncResultDto>(`/projects/${projectId}/metrics/${metricId}/sync`, json(input));
}

export function createDataSource(
  projectId: string,
  input: CreateDataSourceInput,
): Promise<DataSourceDto> {
  return apiFetch<DataSourceDto>(`/projects/${projectId}/analytics/data-sources`, json(input));
}
