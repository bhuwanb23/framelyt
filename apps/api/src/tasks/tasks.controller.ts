import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
/** Minimal structural type for download responses (express types are not a direct dep). */
type DownloadResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): DownloadResponse;
  send(body: string | Buffer): void;
};
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  addSprintTasksRequestSchema,
  agentInvokeRequestSchema,
  bulkMoveRequestSchema,
  completeSprintRequestSchema,
  createSprintRequestSchema,
  updateSprintRequestSchema,
  createDependencyRequestSchema,
  memberProfileSchema,
  createFromArtifactRequestSchema,
  createTaskRequestSchema,
  createVerificationRequestSchema,
  decomposeConfirmRequestSchema,
  decomposePreviewRequestSchema,
  reorderBacklogRequestSchema,
  taskSourceLinkSchema,
  updateTaskRiskRequestSchema,
  analyzeImpactRequestSchema,
  updateNotificationPreferencesRequestSchema,
  createTaskCommentRequestSchema,
  createAttachmentRequestSchema,
  bulkEditRequestSchema,
  createSavedTaskFilterRequestSchema,
  taskImportRequestSchema,
  createIntegrationContractRequestSchema,
  updateIntegrationContractRequestSchema,
  TASK_EXPORT_FORMAT_VALUES,
  type TaskExportFormat,
  type TaskImportPreview,
  type IntegrationContractDto,
  type CreateIntegrationContractRequest,
  type UpdateIntegrationContractRequest,
  approveImpactRequestSchema,
  transitionTaskRequestSchema,
  updateTaskRequestSchema,
  updateWorkflowRequestSchema,
  type AddSprintTasksRequest,
  type AgentInvokeRequest,
  type AgentInvokeResult,
  type ExecutionAgentCallDto,
  type BulkMoveRequest,
  type CompleteSprintRequest,
  type CreateSprintRequest,
  type SprintSummaryDto,
  type UpdateSprintRequest,
  type UpdateTaskRiskRequest,
  type AnalyzeImpactRequest,
  type UpdateNotificationPreferencesRequest,
  type CreateTaskCommentRequest,
  type CreateAttachmentRequest,
  type BulkEditRequest,
  type CreateSavedTaskFilterRequest,
  type TaskAttachmentDto,
  type BulkEditResult,
  type SavedTaskFilterDto,
  type TaskBrief,
  type ApproveImpactRequest,
  type CreateFromArtifactRequest,
  type CreateDependencyRequest,
  type CreateTaskRequest,
  type CreateVerificationRequest,
  type AssignmentSuggestion,
  type ReadinessResult,
  type MemberProfileInput,
  type TaskDependencyDto,
  type TaskVerificationDto,
  type DecomposeConfirmRequest,
  type DecomposePreviewRequest,
  type ReorderBacklogRequest,
  type TaskDecompositionProposal,
  type TaskActivityDto,
  type TaskCommentDto,
  type TaskDto,
  type TaskSourceLink,
  type TaskWorkflowConfig,
  type TransitionTaskRequest,
  type UpdateTaskRequest,
  type UpdateWorkflowRequest,
} from "@onesource/shared";
import { AuthGuard, type AuthedRequest } from "../auth/auth.guard.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { ExecutionAgentService } from "./execution-agent.service.js";
import { TasksService } from "./tasks.service.js";

/**
 * Stage 3.10: Execution Studio task routes.
 * Project-scoped routes use the project id; `:id` is the task id.
 * All routes require auth (401) and project access (outsider 404,
 * viewer 403 on writes).
 */
@ApiTags("tasks")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class TasksController {
  constructor(
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(ExecutionAgentService) private readonly agent: ExecutionAgentService,
  ) {}

  @Post("projects/:projectId/tasks")
  @ApiOperation({ summary: "Create a task (member+)" })
  create(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createTaskRequestSchema)) body: CreateTaskRequest,
  ): Promise<TaskDto> {
    return this.tasks.createTask(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/tasks/from-artifact")
  @ApiOperation({ summary: "Create a task from an existing artifact (member+)" })
  createFromArtifact(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createFromArtifactRequestSchema))
    body: CreateFromArtifactRequest,
  ): Promise<TaskDto> {
    return this.tasks.createFromArtifact(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/tasks/decompose-preview")
  @ApiOperation({ summary: "Preview AI task decomposition (persists nothing, member+)" })
  decomposePreview(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(decomposePreviewRequestSchema))
    body: DecomposePreviewRequest,
  ): Promise<{
    proposals: TaskDecompositionProposal[];
    assumptions: string[];
    sourceLink: TaskSourceLink | null;
  }> {
    return this.tasks.decomposePreview(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/tasks/decompose")
  @ApiOperation({ summary: "Confirm decomposition — create the accepted tasks (member+)" })
  decomposeConfirm(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(decomposeConfirmRequestSchema))
    body: DecomposeConfirmRequest,
  ): Promise<{ created: TaskDto[]; skippedDuplicates: string[] }> {
    return this.tasks.decomposeConfirm(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks/workflow")
  @ApiOperation({ summary: "Get the project task workflow (lazily seeded defaults)" })
  getWorkflow(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<TaskWorkflowConfig> {
    return this.tasks.getWorkflow(req.user?.id ?? "", projectId);
  }

  @Patch("projects/:projectId/tasks/workflow")
  @ApiOperation({ summary: "Configure the project task workflow (member+)" })
  updateWorkflow(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(updateWorkflowRequestSchema)) body: UpdateWorkflowRequest,
  ): Promise<TaskWorkflowConfig> {
    return this.tasks.updateWorkflow(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/tasks/bulk-move")
  @ApiOperation({ summary: "Bulk reparent tasks with validation (member+)" })
  bulkMove(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(bulkMoveRequestSchema)) body: BulkMoveRequest,
  ): Promise<TaskDto[]> {
    return this.tasks.bulkMove(req.user?.id ?? "", projectId, body);
  }

  @Post("projects/:projectId/tasks/reorder")
  @ApiOperation({ summary: "Persist task order via priorityRank (member+)" })
  reorder(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(reorderBacklogRequestSchema)) body: ReorderBacklogRequest,
  ): Promise<TaskDto[]> {
    return this.tasks.reorderTasks(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks")
  @ApiOperation({ summary: "List tasks in a project" })
  list(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("status") status?: string,
    @Query("kind") kind?: string,
    @Query("archived") archived?: string,
    @Query("parentId") parentId?: string,
  ): Promise<TaskDto[]> {
    return this.tasks.listTasks(req.user?.id ?? "", projectId, {
      status,
      kind,
      archived,
      parentId,
    });
  }

  @Get("tasks/:id")
  @ApiOperation({ summary: "Get a task" })
  get(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDto> {
    return this.tasks.getTask(req.user?.id ?? "", id);
  }

  @Patch("tasks/:id")
  @ApiOperation({ summary: "Update a task with optimistic version check (member+)" })
  update(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateTaskRequestSchema)) body: UpdateTaskRequest,
  ): Promise<TaskDto> {
    return this.tasks.updateTask(req.user?.id ?? "", id, body);
  }

  @Post("tasks/:id/transition")
  @ApiOperation({ summary: "Transition task status (member+)" })
  transition(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(transitionTaskRequestSchema)) body: TransitionTaskRequest,
  ): Promise<TaskDto> {
    return this.tasks.transitionTask(req.user?.id ?? "", id, body);
  }

  @Post("tasks/:id/archive")
  @ApiOperation({ summary: "Archive a task (member+)" })
  archive(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDto> {
    return this.tasks.archiveTask(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/restore")
  @ApiOperation({ summary: "Restore an archived task (member+)" })
  restore(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDto> {
    return this.tasks.restoreTask(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/source-links")
  @ApiOperation({ summary: "Link a source artifact to a task (member+)" })
  linkSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(taskSourceLinkSchema)) body: TaskSourceLink,
  ): Promise<TaskDto> {
    return this.tasks.linkSource(req.user?.id ?? "", id, body);
  }

  @Delete("tasks/:id/source-links")
  @ApiOperation({ summary: "Unlink a source artifact from a task (member+)" })
  unlinkSource(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(taskSourceLinkSchema)) body: TaskSourceLink,
  ): Promise<TaskDto> {
    return this.tasks.unlinkSource(req.user?.id ?? "", id, body);
  }

  @Get("tasks/:id/trace")
  @ApiOperation({
    summary: "Product Brain traceability chain for a task (missing links are nulls)",
  })
  trace(@Req() req: AuthedRequest, @Param("id") id: string) {
    return this.tasks.getTaskTrace(req.user?.id ?? "", id);
  }

  @Get("tasks/:id/history")
  @ApiOperation({ summary: "Task activity history" })
  history(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskActivityDto[]> {
    return this.tasks.getHistory(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/verifications")
  @ApiOperation({ summary: "Record a verification (member+)" })
  createVerification(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createVerificationRequestSchema)) body: CreateVerificationRequest,
  ): Promise<TaskVerificationDto> {
    return this.tasks.createVerification(req.user?.id ?? "", id, body);
  }

  @Get("tasks/:id/verifications")
  @ApiOperation({ summary: "List task verifications" })
  verifications(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
  ): Promise<TaskVerificationDto[]> {
    return this.tasks.listVerifications(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/dependencies")
  @ApiOperation({ summary: "Create a dependency from this task (member+)" })
  createDependency(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createDependencyRequestSchema)) body: CreateDependencyRequest,
  ): Promise<TaskDependencyDto> {
    return this.tasks.createDependency(req.user?.id ?? "", id, body);
  }

  @Delete("tasks/:id/dependencies/:depId")
  @ApiOperation({ summary: "Remove a dependency (member+)" })
  removeDependency(
    @Req() req: AuthedRequest,
    @Param("depId") depId: string,
  ): Promise<{ removed: boolean }> {
    return this.tasks.removeDependency(req.user?.id ?? "", depId);
  }

  @Get("tasks/:id/dependencies")
  @ApiOperation({ summary: "List dependencies touching a task" })
  dependencies(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskDependencyDto[]> {
    return this.tasks.listDependencies(req.user?.id ?? "", id);
  }

  @Get("projects/:projectId/tasks/dependency-graph")
  @ApiOperation({ summary: "Project dependency graph + advisory blocked list" })
  dependencyGraph(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<{
    edges: TaskDependencyDto[];
    advisoryBlocked: { taskId: string; blockedBy: string[] }[];
  }> {
    return this.tasks.getDependencyGraph(req.user?.id ?? "", projectId);
  }

  @Put("projects/:projectId/tasks/member-profiles/:memberUserId")
  @ApiOperation({ summary: "Set a member capacity profile (member+)" })
  upsertMemberProfile(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("memberUserId") memberUserId: string,
    @Body(new ZodValidationPipe(memberProfileSchema.partial())) body: MemberProfileInput,
  ) {
    return this.tasks.upsertMemberProfile(req.user?.id ?? "", projectId, memberUserId, body);
  }

  @Get("projects/:projectId/tasks/capacity")
  @ApiOperation({ summary: "Per-member capacity and workload" })
  capacity(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.tasks.getCapacity(req.user?.id ?? "", projectId);
  }

  @Get("projects/:projectId/tasks/progress")
  @ApiOperation({ summary: "Deterministic progress dashboard (rates, throughput, cycle/lead)" })
  progress(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return this.tasks.getProgressDashboard(req.user?.id ?? "", projectId, from, to);
  }

  @Get("projects/:projectId/tasks/progress/sprints/:sprintId")
  @ApiOperation({ summary: "Sprint burndown series reconstructed from activities" })
  sprintBurndown(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
  ) {
    return this.tasks.getSprintBurndown(req.user?.id ?? "", projectId, sprintId);
  }

  @Get("projects/:projectId/tasks/risks")
  @ApiOperation({
    summary: "Live deterministic task risks merged with persisted ownership/review state",
  })
  risks(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.tasks.getRisks(req.user?.id ?? "", projectId);
  }

  @Patch("projects/:projectId/tasks/risks/:riskKey")
  @ApiOperation({ summary: "Set risk owner/status/note (member+)" })
  updateRisk(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("riskKey") riskKey: string,
    @Body(new ZodValidationPipe(updateTaskRiskRequestSchema)) body: UpdateTaskRiskRequest,
  ) {
    return this.tasks.updateRisk(req.user?.id ?? "", projectId, decodeURIComponent(riskKey), body);
  }

  @Post("projects/:projectId/tasks/impacts/analyze")
  @ApiOperation({
    summary: "Analyze a requirement statement change and persist a PENDING impact (member+)",
  })
  analyzeImpact(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(analyzeImpactRequestSchema)) body: AnalyzeImpactRequest,
  ) {
    return this.tasks.analyzeImpact(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks/impacts")
  @ApiOperation({ summary: "List requirement change impacts (PENDING first)" })
  listImpacts(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.tasks.listImpacts(req.user?.id ?? "", projectId);
  }

  @Get("projects/:projectId/tasks/impacts/:impactId")
  @ApiOperation({ summary: "Get one requirement change impact with its report" })
  getImpact(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("impactId") impactId: string,
  ) {
    return this.tasks.getImpact(req.user?.id ?? "", projectId, impactId);
  }

  @Post("projects/:projectId/tasks/impacts/:impactId/approve")
  @ApiOperation({ summary: "Apply only the selected proposed changes (member+)" })
  approveImpact(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("impactId") impactId: string,
    @Body(new ZodValidationPipe(approveImpactRequestSchema)) body: ApproveImpactRequest,
  ) {
    return this.tasks.approveImpact(req.user?.id ?? "", projectId, impactId, body);
  }

  @Post("projects/:projectId/tasks/impacts/:impactId/reject")
  @ApiOperation({ summary: "Reject a pending impact without applying anything (member+)" })
  rejectImpact(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("impactId") impactId: string,
  ) {
    return this.tasks.rejectImpact(req.user?.id ?? "", projectId, impactId);
  }

  @Get("projects/:projectId/tasks/notifications")
  @ApiOperation({ summary: "My notifications in this project (paginated, with unread count)" })
  notifications(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("unreadOnly") unreadOnly?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    return this.tasks.listNotifications(req.user?.id ?? "", projectId, {
      unreadOnly: unreadOnly === "true",
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Post("projects/:projectId/tasks/notifications/read-all")
  @ApiOperation({ summary: "Mark all my notifications in this project read" })
  markAllNotificationsRead(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.tasks.markAllNotificationsRead(req.user?.id ?? "", projectId);
  }

  @Post("projects/:projectId/tasks/notifications/:notificationId/read")
  @ApiOperation({ summary: "Mark one of my notifications read" })
  markNotificationRead(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("notificationId") notificationId: string,
  ) {
    return this.tasks.markNotificationRead(req.user?.id ?? "", projectId, notificationId);
  }

  @Get("projects/:projectId/tasks/notification-preferences")
  @ApiOperation({ summary: "My merged notification preferences (global + project)" })
  notificationPreferences(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.tasks.getNotificationPreferences(req.user?.id ?? "", projectId);
  }

  @Put("projects/:projectId/tasks/notification-preferences")
  @ApiOperation({ summary: "Update my project-scoped notification preferences" })
  updateNotificationPreferences(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(updateNotificationPreferencesRequestSchema))
    body: UpdateNotificationPreferencesRequest,
  ) {
    return this.tasks.updateNotificationPreferences(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks/reports/weekly")
  @ApiOperation({
    summary:
      "Derived weekly report: progress dashboard + risks + notification digest + AI narrative",
  })
  weeklyReport(@Req() req: AuthedRequest, @Param("projectId") projectId: string) {
    return this.tasks.getWeeklyReport(req.user?.id ?? "", projectId);
  }

  @Get("projects/:projectId/tasks/export")
  @ApiOperation({ summary: "Export project tasks as CSV/JSON/MD (download)" })
  async exportTasks(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Query("format") format: string | undefined,
    @Res() res: DownloadResponse,
  ): Promise<void> {
    const fmt = format ?? "csv";
    if (!(TASK_EXPORT_FORMAT_VALUES as readonly string[]).includes(fmt)) {
      throw new BadRequestException(`unsupported export format "${fmt}" (use csv, json, or md)`);
    }
    const body = await this.tasks.exportProjectTasks(
      req.user?.id ?? "",
      projectId,
      fmt as TaskExportFormat,
    );
    const mime = fmt === "json" ? "application/json" : fmt === "md" ? "text/markdown" : "text/csv";
    res.setHeader("Content-Type", `${mime}; charset=utf-8`);
    res.setHeader("Content-Disposition", `attachment; filename="tasks.${fmt}"`);
    res.status(200).send(body);
  }

  @Get("projects/:projectId/tasks/export.pdf")
  @ApiOperation({ summary: "Export a one-page PDF summary of project tasks (download)" })
  async exportTasksPdf(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Res() res: DownloadResponse,
  ): Promise<void> {
    const pdf = await this.tasks.exportProjectTasksPdf(req.user?.id ?? "", projectId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="tasks.pdf"');
    res.status(200).send(pdf);
  }

  @Post("projects/:projectId/tasks/import/preview")
  @ApiOperation({ summary: "Dry-run task import: parse + validate rows, create nothing (member+)" })
  importPreview(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(taskImportRequestSchema))
    body: { format: TaskExportFormat; content: string },
  ): Promise<TaskImportPreview> {
    return this.tasks.previewTaskImport(req.user?.id ?? "", projectId, body.format, body.content);
  }

  @Post("projects/:projectId/tasks/import/confirm")
  @ApiOperation({
    summary: "Create tasks from a validated import payload; any row error aborts all (member+)",
  })
  importConfirm(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(taskImportRequestSchema))
    body: { format: TaskExportFormat; content: string },
  ): Promise<{ created: number; taskIds: string[] }> {
    return this.tasks.confirmTaskImport(req.user?.id ?? "", projectId, body.format, body.content);
  }

  @Get("projects/:projectId/integrations")
  @ApiOperation({ summary: "List integration contracts (contracts only — no live sync)" })
  listIntegrations(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<IntegrationContractDto[]> {
    return this.tasks.listIntegrations(req.user?.id ?? "", projectId);
  }

  @Post("projects/:projectId/integrations")
  @ApiOperation({ summary: "Create an integration contract in NOT_CONNECTED state (member+)" })
  createIntegration(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createIntegrationContractRequestSchema))
    body: CreateIntegrationContractRequest,
  ): Promise<IntegrationContractDto> {
    return this.tasks.createIntegration(req.user?.id ?? "", projectId, body);
  }

  @Patch("projects/:projectId/integrations/:id")
  @ApiOperation({
    summary:
      "Transition/update an integration contract manually; illegal transitions rejected (member+)",
  })
  updateIntegration(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateIntegrationContractRequestSchema))
    body: UpdateIntegrationContractRequest,
  ): Promise<IntegrationContractDto> {
    return this.tasks.updateIntegration(req.user?.id ?? "", projectId, id, body);
  }

  @Get("tasks/:id/assignment-suggestions")
  @ApiOperation({ summary: "Explainable assignment suggestions for a task" })
  assignmentSuggestions(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Query("skills") skills?: string,
  ): Promise<AssignmentSuggestion[]> {
    return this.tasks.getAssignmentSuggestions(
      req.user?.id ?? "",
      id,
      skills
        ? skills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
    );
  }

  @Get("projects/:projectId/tasks/backlog")
  @ApiOperation({ summary: "Ordered backlog with Definition of Ready per task" })
  backlog(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<{ task: TaskDto; readiness: ReadinessResult }[]> {
    return this.tasks.getBacklog(req.user?.id ?? "", projectId);
  }

  @Get("projects/:projectId/tasks/duplicates")
  @ApiOperation({ summary: "Duplicate-title clusters among open tasks" })
  duplicates(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<{ normalizedTitle: string; tasks: { id: string; key: string; title: string }[] }[]> {
    return this.tasks.getDuplicates(req.user?.id ?? "", projectId);
  }

  @Get("tasks/:id/comments")
  @ApiOperation({ summary: "List task comments" })
  comments(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskCommentDto[]> {
    return this.tasks.listComments(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/comments")
  @ApiOperation({
    summary: "Add a task comment, optionally threaded with @mention fan-out (member+)",
  })
  addComment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createTaskCommentRequestSchema)) body: CreateTaskCommentRequest,
  ): Promise<TaskCommentDto> {
    return this.tasks.addComment(req.user?.id ?? "", id, body);
  }

  @Get("tasks/:id/attachments")
  @ApiOperation({ summary: "List task attachments (metadata registry)" })
  attachments(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskAttachmentDto[]> {
    return this.tasks.listAttachments(req.user?.id ?? "", id);
  }

  @Post("tasks/:id/attachments")
  @ApiOperation({
    summary:
      "Register a task attachment (metadata + storageKey; bytes via object storage) (member+)",
  })
  createAttachment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(createAttachmentRequestSchema)) body: CreateAttachmentRequest,
  ): Promise<TaskAttachmentDto> {
    return this.tasks.createAttachment(req.user?.id ?? "", id, body);
  }

  @Delete("tasks/:id/attachments/:attachmentId")
  @ApiOperation({ summary: "Remove a task attachment (member+)" })
  deleteAttachment(
    @Req() req: AuthedRequest,
    @Param("id") id: string,
    @Param("attachmentId") attachmentId: string,
  ): Promise<TaskAttachmentDto> {
    return this.tasks.deleteAttachment(req.user?.id ?? "", id, attachmentId);
  }

  @Post("projects/:projectId/tasks/bulk-edit")
  @ApiOperation({ summary: "Bulk edit tasks: validate all, then apply (member+)" })
  bulkEdit(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(bulkEditRequestSchema)) body: BulkEditRequest,
  ): Promise<BulkEditResult> {
    return this.tasks.bulkEditTasks(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks/filters")
  @ApiOperation({ summary: "List my saved task filters" })
  listSavedFilters(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<SavedTaskFilterDto[]> {
    return this.tasks.listSavedTaskFilters(req.user?.id ?? "", projectId);
  }

  @Post("projects/:projectId/tasks/filters")
  @ApiOperation({ summary: "Save a task filter (member+)" })
  createSavedFilter(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createSavedTaskFilterRequestSchema))
    body: CreateSavedTaskFilterRequest,
  ): Promise<SavedTaskFilterDto> {
    return this.tasks.createSavedTaskFilter(req.user?.id ?? "", projectId, body);
  }

  @Delete("projects/:projectId/tasks/filters/:filterId")
  @ApiOperation({ summary: "Delete one of my saved task filters (member+)" })
  deleteSavedFilter(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("filterId") filterId: string,
  ): Promise<SavedTaskFilterDto> {
    return this.tasks.deleteSavedTaskFilter(req.user?.id ?? "", projectId, filterId);
  }

  @Post("tasks/:id/brief")
  @ApiOperation({ summary: "Generate a deterministic AI task brief" })
  taskBrief(@Req() req: AuthedRequest, @Param("id") id: string): Promise<TaskBrief> {
    return this.tasks.getTaskBrief(req.user?.id ?? "", id);
  }

  // --- Sprints (3.10.13) ----------------------------------------------------

  @Post("projects/:projectId/tasks/sprints")
  @ApiOperation({ summary: "Create a sprint (member+)" })
  createSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(createSprintRequestSchema)) body: CreateSprintRequest,
  ): Promise<SprintSummaryDto> {
    return this.tasks.createSprint(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks/sprints")
  @ApiOperation({ summary: "List sprints with progress/capacity summary" })
  listSprints(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<SprintSummaryDto[]> {
    return this.tasks.listSprints(req.user?.id ?? "", projectId);
  }

  @Get("projects/:projectId/tasks/sprints/:sprintId")
  @ApiOperation({ summary: "Get one sprint with summary" })
  getSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
  ): Promise<SprintSummaryDto> {
    return this.tasks.getSprint(req.user?.id ?? "", projectId, sprintId);
  }

  @Patch("projects/:projectId/tasks/sprints/:sprintId")
  @ApiOperation({ summary: "Update sprint planning fields (member+)" })
  updateSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
    @Body(new ZodValidationPipe(updateSprintRequestSchema)) body: UpdateSprintRequest,
  ): Promise<SprintSummaryDto> {
    return this.tasks.updateSprint(req.user?.id ?? "", projectId, sprintId, body);
  }

  @Post("projects/:projectId/tasks/sprints/:sprintId/start")
  @ApiOperation({ summary: "Start a planned sprint (member+)" })
  startSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
  ): Promise<SprintSummaryDto> {
    return this.tasks.startSprint(req.user?.id ?? "", projectId, sprintId);
  }

  @Post("projects/:projectId/tasks/sprints/:sprintId/complete")
  @ApiOperation({ summary: "Complete sprint; unfinished tasks carry over to backlog (member+)" })
  completeSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
    @Body(new ZodValidationPipe(completeSprintRequestSchema)) body: CompleteSprintRequest,
  ): Promise<SprintSummaryDto> {
    return this.tasks.completeSprint(req.user?.id ?? "", projectId, sprintId, body);
  }

  @Post("projects/:projectId/tasks/sprints/:sprintId/cancel")
  @ApiOperation({ summary: "Cancel sprint; unfinished tasks carry over to backlog (member+)" })
  cancelSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
  ): Promise<SprintSummaryDto> {
    return this.tasks.cancelSprint(req.user?.id ?? "", projectId, sprintId);
  }

  @Post("projects/:projectId/tasks/sprints/:sprintId/tasks")
  @ApiOperation({ summary: "Add tasks to a sprint (member+)" })
  addTasksToSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
    @Body(new ZodValidationPipe(addSprintTasksRequestSchema)) body: AddSprintTasksRequest,
  ): Promise<SprintSummaryDto> {
    return this.tasks.addTasksToSprint(req.user?.id ?? "", projectId, sprintId, body);
  }

  @Post("projects/:projectId/tasks/sprints/:sprintId/remove-tasks")
  @ApiOperation({ summary: "Remove tasks from a sprint back to backlog (member+)" })
  removeTasksFromSprint(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Param("sprintId") sprintId: string,
    @Body(new ZodValidationPipe(addSprintTasksRequestSchema)) body: AddSprintTasksRequest,
  ): Promise<SprintSummaryDto> {
    return this.tasks.removeTasksFromSprint(req.user?.id ?? "", projectId, sprintId, body);
  }

  // --- AI execution agent (3.10.15) -----------------------------------------

  @Post("projects/:projectId/tasks/agent/invoke")
  @ApiOperation({ summary: "Invoke an execution agent tool under ASK/PLAN/AGENT mode" })
  invokeAgent(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
    @Body(new ZodValidationPipe(agentInvokeRequestSchema)) body: AgentInvokeRequest,
  ): Promise<AgentInvokeResult> {
    return this.agent.invoke(req.user?.id ?? "", projectId, body);
  }

  @Get("projects/:projectId/tasks/agent/calls")
  @ApiOperation({ summary: "Recent agent invocations for this project" })
  listAgentCalls(
    @Req() req: AuthedRequest,
    @Param("projectId") projectId: string,
  ): Promise<ExecutionAgentCallDto[]> {
    return this.agent.listCalls(req.user?.id ?? "", projectId);
  }
}
