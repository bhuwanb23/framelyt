import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  advisoryBlocked,
  bulkMoveRequestSchema,
  checkDefinitionOfReady,
  computeWorkloadHours,
  checkTransitionGate,
  checkVerificationRecord,
  createVerificationRequestSchema,
  createFromArtifactRequestSchema,
  createDependencyRequestSchema,
  createTaskRequestSchema,
  computeSprintSummary,
  partitionCarryover,
  DEFAULT_TASK_WORKFLOW,
  findBlocksCycle,
  updateWorkflowRequestSchema,
  decomposeConfirmRequestSchema,
  decomposePreviewRequestSchema,
  findDuplicateClusters,
  findTaskTemplate,
  memberProfileSchema,
  normalizeTaskTitle,
  reorderBacklogRequestSchema,
  suggestAssignees,
  taskSourceLinkSchema,
  TASK_DECOMPOSITION_MARKER,
  transitionTaskRequestSchema,
  updateTaskRequestSchema,
  validateHierarchyMove,
  validateTaskDecomposition,
  type BulkMoveRequest,
  type CreateFromArtifactRequest,
  type TaskKind as HierarchyTaskKind,
  type TaskStatus as HierarchyTaskStatus,
  type TaskStatus,
  type AssignmentSuggestion,
  type CreateDependencyRequest,
  type CreateTaskRequest,
  type AddSprintTasksRequest,
  type CompleteSprintRequest,
  type CreateSprintRequest,
  type SprintDto,
  type SprintSummaryDto,
  type SprintSummaryTaskInput,
  type UpdateSprintRequest,
  type CreateVerificationRequest,
  type DependencyEdge,
  type EstimateUnit as EstimateUnitValue,
  type MemberCapacityProfile,
  type MemberProfileInput,
  type ReadinessResult,
  type TaskDependencyDto,
  type TaskType as TaskTypeValue,
  type TaskVerificationDto,
  type DecomposeConfirmRequest,
  type DecomposePreviewRequest,
  type ReorderBacklogRequest,
  type TaskDecompositionProposal,
  type TaskStatus as LifecycleTaskStatus,
  type TaskWorkflowConfig,
  type UpdateWorkflowRequest,
  type TaskActivityDto,
  type TaskCommentDto,
  type TaskDto,
  type TaskSourceLink,
  type TransitionTaskRequest,
  type UpdateTaskRequest,
  computeProgressDashboard,
  detectRisks,
  taskTraceSchema,
  analyzeRequirementChange,
  groupNotificationsByKind,
  parseMentions,
  taskAttachmentDtoSchema,
  savedTaskFilterDtoSchema,
  bulkEditResultSchema,
  taskBriefSchema,
  TASK_BRIEF_MARKER,
  exportTasks,
  parseTaskImport,
  canTransitionIntegration,
  integrationContractDtoSchema,
  type TaskExportFormat,
  type TaskExportRowInput,
  type IntegrationContractDto,
  type CreateIntegrationContractRequest,
  type UpdateIntegrationContractRequest,
  type TaskImportPreview,
  type IntegrationState,
  type CreateTaskCommentRequest,
  type CreateAttachmentRequest,
  type BulkEditRequest,
  type CreateSavedTaskFilterRequest,
  notificationDtoSchema,
  notificationListSchema,
  notificationPreferencesSchema,
  shouldNotify,
  weeklyReportSchema,
  WEEKLY_REPORT_MARKER,
  type NotificationKind,
  type NotificationPrefs,
  type UpdateNotificationPreferencesRequest,
  taskChangeImpactDtoSchema,
  type AnalyzeImpactRequest,
  type ApproveImpactRequest,
  downstreamImpact,
  taskRiskDtoSchema,
  type UpdateTaskRiskRequest,
  progressDashboardSchema,
  computeSprintBurndown,
  sprintBurndownSchema,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { AiGatewayService } from "../ai/ai.service.js";
import { TasksInsightsService } from "./tasks-insights.service.js";
import { parseSourceLinks, parseStringArray, safeParse, writeAudit } from "./tasks.service-base.js";
export class TasksOperationsService extends TasksInsightsService {
  constructor(
    @Inject(AuthorizationService) authz: AuthorizationService,
    @Inject(AiGatewayService) ai: AiGatewayService,
  ) {
    super(authz, ai);
  }

  async listNotifications(
    userId: string,
    projectId: string,
    opts: { unreadOnly?: boolean; limit?: number; offset?: number } = {},
  ) {
    await this.authz.assertProjectAccess(userId, projectId);
    const where = {
      userId,
      projectId,
      ...(opts.unreadOnly ? { readAt: null } : {}),
    };
    const [rows, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: Math.min(Math.max(opts.limit ?? 50, 1), 200),
        skip: Math.max(opts.offset ?? 0, 0),
      }),
      prisma.notification.count({ where: { userId, projectId, readAt: null } }),
    ]);
    return notificationListSchema.parse({
      items: rows.map((r) => this.toNotificationDto(r)),
      unreadCount,
    });
  }

  async markNotificationRead(userId: string, projectId: string, notificationId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const row = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!row || row.userId !== userId || row.projectId !== projectId) {
      throw new NotFoundException("Notification not found");
    }
    const updated = row.readAt
      ? row
      : await prisma.notification.update({
          where: { id: notificationId },
          data: { readAt: new Date() },
        });
    return this.toNotificationDto(updated);
  }

  async markAllNotificationsRead(userId: string, projectId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const res = await prisma.notification.updateMany({
      where: { userId, projectId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: res.count };
  }

  async getNotificationPreferences(userId: string, projectId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const prefs = await this.loadMergedPrefs(userId, projectId);
    return notificationPreferencesSchema.parse({ prefs });
  }

  async updateNotificationPreferences(
    userId: string,
    projectId: string,
    input: UpdateNotificationPreferencesRequest,
  ) {
    await this.authz.assertProjectAccess(userId, projectId);
    const existing = await prisma.notificationPreference.findUnique({
      where: { userId_scope: { userId, scope: projectId } },
    });
    const current = (existing ? safeParse(existing.prefsJson) : {}) as Record<string, unknown>;
    const merged = { ...current, ...input.prefs };
    await prisma.notificationPreference.upsert({
      where: { userId_scope: { userId, scope: projectId } },
      create: { userId, scope: projectId, prefsJson: JSON.stringify(merged) },
      update: { prefsJson: JSON.stringify(merged) },
    });
    return this.getNotificationPreferences(userId, projectId);
  }

  async getWeeklyReport(userId: string, projectId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const [dashboard, risks, recent] = await Promise.all([
      this.getProgressDashboard(userId, projectId),
      this.getRisks(userId, projectId),
      prisma.notification.findMany({
        where: { userId, projectId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
    const bySeverity: Record<string, number> = {};
    for (const r of risks) bySeverity[r.severity] = (bySeverity[r.severity] ?? 0) + 1;
    const prompt = [
      WEEKLY_REPORT_MARKER,
      "Compose a weekly delivery report narrative as JSON {summary, bullets}.",
      `done=${dashboard.doneTasks} total=${dashboard.totalTasks} risks=${risks.length} throughput=${Math.round(dashboard.throughputPerWeek)}`,
    ].join("\n");
    let summary = `Weekly report: ${dashboard.doneTasks} of ${dashboard.totalTasks} tasks complete, ${risks.length} open risk(s).`;
    let bullets: string[] = [];
    try {
      const result = await this.ai.generateStructured({
        maxTokens: 1000,
        messages: [{ role: "user" as const, content: prompt }],
      });
      const out = result.data as { summary?: unknown; bullets?: unknown } | null;
      if (out && typeof out.summary === "string") summary = out.summary;
      if (out && Array.isArray(out.bullets)) {
        bullets = out.bullets.filter((b): b is string => typeof b === "string");
      }
    } catch {
      // Deterministic fallback keeps the report usable without a provider.
    }
    return weeklyReportSchema.parse({
      projectId,
      generatedAt: new Date().toISOString(),
      dashboard,
      risks: {
        total: risks.length,
        bySeverity,
        top: risks
          .slice(0, 5)
          .map((r) => ({ riskKey: r.riskKey, title: r.title, severity: r.severity })),
      },
      digest: groupNotificationsByKind(recent.map((r) => this.toNotificationDto(r))),
      summary,
      bullets,
    });
  }

  protected toAttachmentDto(row: {
    id: string;
    taskId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    uploadedById: string;
    createdAt: Date;
  }) {
    return taskAttachmentDtoSchema.parse({
      id: row.id,
      taskId: row.taskId,
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      storageKey: row.storageKey,
      uploadedById: row.uploadedById,
      createdAt: row.createdAt.toISOString(),
    });
  }

  /**
   * 3.10.21 attachments: metadata registry only in v1 — bytes live behind the
   * storageKey contract (local dev path; object storage in production, since
   * the Render filesystem is ephemeral).
   */
  async createAttachment(userId: string, taskId: string, input: CreateAttachmentRequest) {
    const { project } = await this.loadForWrite(userId, taskId);
    const safeName = input.fileName.replace(/[\\/]/g, "_").slice(0, 200) || "file";
    const storageKey = `local/${taskId}/${globalThis.crypto.randomUUID()}/${safeName}`;
    const row = await prisma.taskAttachment.create({
      data: {
        taskId,
        fileName: safeName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        storageKey,
        uploadedById: userId,
      },
    });
    await this.recordActivity(taskId, userId, "task.attachment_added", null, {
      attachmentId: row.id,
      fileName: safeName,
    });
    await writeAudit(userId, "task.attachment_added", taskId, project.workspaceId, {
      fileName: safeName,
    });
    return this.toAttachmentDto(row);
  }

  async listAttachments(userId: string, taskId: string) {
    await this.loadForRead(userId, taskId);
    const rows = await prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.toAttachmentDto(r));
  }

  async deleteAttachment(userId: string, taskId: string, attachmentId: string) {
    const { project } = await this.loadForWrite(userId, taskId);
    const row = await prisma.taskAttachment.findUnique({ where: { id: attachmentId } });
    if (!row || row.taskId !== taskId)
      throw new NotFoundException("Attachment not found on this task");
    await prisma.taskAttachment.delete({ where: { id: attachmentId } });
    await writeAudit(userId, "task.attachment_removed", taskId, project.workspaceId, {
      fileName: row.fileName,
    });
    return this.toAttachmentDto(row);
  }

  /**
   * 3.10.21 bulk edit: validate EVERYTHING first (existence + transition
   * gates), then apply. A validation failure applies nothing.
   */
  async bulkEditTasks(userId: string, projectId: string, input: BulkEditRequest) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "bulk edit tasks");
    const ids = [...new Set(input.taskIds)];
    const tasks = await prisma.task.findMany({
      where: { id: { in: ids }, projectId, archivedAt: null },
      select: {
        id: true,
        key: true,
        status: true,
        estimateValue: true,
        acceptanceCriteriaJson: true,
      },
    });
    if (tasks.length !== ids.length) {
      const found = new Set(tasks.map((t) => t.id));
      const missing = ids.filter((id) => !found.has(id));
      throw new BadRequestException(`Unknown task ids: ${missing.join(", ")}`);
    }
    if (input.patch.status) {
      const workflow = await this.ensureWorkflow(projectId);
      for (const t of tasks) {
        const gate = checkTransitionGate(
          workflow,
          {
            status: t.status as never,
            acceptanceCriteria: parseStringArray(t.acceptanceCriteriaJson),
            estimateValue: t.estimateValue,
          },
          input.patch.status,
          {},
        );
        if (!gate.ok) throw new BadRequestException(`${t.key}: ${gate.error}`);
      }
    }
    const { status, ...fieldPatch } = input.patch;
    for (const t of tasks) {
      if (status && status !== t.status) {
        const cur = await this.getTask(userId, t.id);
        await this.transitionTask(userId, t.id, { toStatus: status, version: cur.version });
      }
      if (Object.keys(fieldPatch).length > 0) {
        const cur = await this.getTask(userId, t.id);
        await this.updateTask(userId, t.id, { version: cur.version, ...fieldPatch } as never);
      }
    }
    await writeAudit(
      userId,
      "task.bulk_edited",
      projectId,
      project.workspaceId,
      { count: tasks.length, patch: input.patch },
      "project",
    );
    return bulkEditResultSchema.parse({ updated: tasks.length, taskIds: tasks.map((t) => t.id) });
  }

  protected toSavedFilterDto(row: {
    id: string;
    name: string;
    filterJson: string;
    createdAt: Date;
  }) {
    const parsed = safeParse(row.filterJson);
    return savedTaskFilterDtoSchema.parse({
      id: row.id,
      name: row.name,
      filter: parsed != null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {},
      createdAt: row.createdAt.toISOString(),
    });
  }

  async listSavedTaskFilters(userId: string, projectId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.savedTaskFilter.findMany({
      where: { userId, projectId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.toSavedFilterDto(r));
  }

  async createSavedTaskFilter(
    userId: string,
    projectId: string,
    input: CreateSavedTaskFilterRequest,
  ) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "save task filters");
    const row = await prisma.savedTaskFilter.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        userId,
        name: input.name,
        filterJson: JSON.stringify(input.filter),
      },
    });
    return this.toSavedFilterDto(row);
  }

  async deleteSavedTaskFilter(userId: string, projectId: string, filterId: string) {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "delete saved task filters");
    const row = await prisma.savedTaskFilter.findUnique({ where: { id: filterId } });
    if (!row || row.userId !== userId || row.projectId !== projectId) {
      throw new NotFoundException("Saved filter not found");
    }
    await prisma.savedTaskFilter.delete({ where: { id: filterId } });
    return this.toSavedFilterDto(row);
  }

  /** 3.10.21 AI task brief: deterministic fake-provider narrative. */
  async getTaskBrief(userId: string, taskId: string) {
    const { task, project } = await this.loadForRead(userId, taskId);
    void project;
    const [commentCount] = await Promise.all([prisma.taskComment.count({ where: { taskId } })]);
    const linkCount = parseSourceLinks(task.sourceLinksJson).length;
    const prompt = [
      TASK_BRIEF_MARKER,
      `key=${task.key} status=${task.status} priority=${task.priority} links=${linkCount} comments=${commentCount}`,
      'Required JSON shape: {"summary":"string","bullets":["string"]}',
    ].join("\n");
    let summary = `Task ${task.key} is ${task.status} (${task.priority} priority).`;
    let bullets: string[] = [];
    try {
      const result = await this.ai.generateStructured({
        maxTokens: 1000,
        messages: [{ role: "user" as const, content: prompt }],
      });
      const out = result.data as { summary?: unknown; bullets?: unknown } | null;
      if (out && typeof out.summary === "string") summary = out.summary;
      if (out && Array.isArray(out.bullets)) {
        bullets = out.bullets.filter((b): b is string => typeof b === "string");
      }
    } catch {
      // Deterministic fallback.
    }
    return taskBriefSchema.parse({ taskId, taskKey: task.key, summary, bullets });
  }

  // --- Stage 3.10.22 import/export + integration contracts (contracts only) ---

  async exportProjectTasks(
    userId: string,
    projectId: string,
    format: TaskExportFormat,
  ): Promise<string> {
    const tasks = await this.listTasks(userId, projectId, { archived: "false" });
    const rows: TaskExportRowInput[] = tasks.map((t) => ({
      key: t.key,
      title: t.title,
      kind: t.kind,
      type: t.type,
      status: t.status,
      priority: t.priority,
      assigneeId: t.assigneeId,
      dueDate: t.dueDate,
      estimateValue: t.estimateValue,
      estimateUnit: t.estimateUnit,
      estimateUncertain: t.estimateUncertain,
    }));
    return exportTasks(rows, format);
  }

  async exportProjectTasksPdf(userId: string, projectId: string): Promise<Buffer> {
    const tasks = await this.listTasks(userId, projectId, { archived: "false" });
    const lines = tasks.map((t) => `${t.key}  ${t.title}  [${t.status}/${t.priority}]`);
    return this.buildTasksPdf(`Project tasks (${tasks.length})`, lines);
  }

  protected buildTasksPdf(title: string, lines: string[]): Buffer {
    const esc = (s: string) =>
      s
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)")
        .replace(/[^\x20-\x7e]/g, "?");
    const all = [title, "", ...lines.slice(0, 52)];
    if (lines.length > 52)
      all.push(`... and ${lines.length - 52} more (use CSV export for full data)`);
    const ops = ["BT /F1 10 Tf 40 800 Td 13 TL"];
    all.forEach((l, i) => {
      ops.push(`(${esc(l)}) Tj${i < all.length - 1 ? " T*" : ""}`);
    });
    ops.push("ET");
    const stream = ops.join("\n");
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    ];
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [];
    objects.forEach((obj, i) => {
      offsets.push(Buffer.byteLength(pdf));
      pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    });
    const xrefPos = Buffer.byteLength(pdf);
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    return Buffer.from(pdf, "utf8");
  }

  async previewTaskImport(
    userId: string,
    projectId: string,
    format: TaskExportFormat,
    content: string,
  ): Promise<TaskImportPreview> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "preview task imports");
    const parsed = parseTaskImport(format, content);
    return {
      format,
      totalRows: parsed.totalRows,
      validRows: parsed.rows.length,
      errors: parsed.errors,
      rows: parsed.rows.slice(0, 50),
    };
  }

  async confirmTaskImport(
    userId: string,
    projectId: string,
    format: TaskExportFormat,
    content: string,
  ): Promise<{ created: number; taskIds: string[] }> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "import tasks");
    const parsed = parseTaskImport(format, content);
    if (parsed.errors.length > 0) {
      throw new BadRequestException({
        message: "Import has invalid rows; nothing was created",
        errors: parsed.errors,
      });
    }
    const ids: string[] = [];
    for (const row of parsed.rows) {
      const created = await this.createTask(userId, projectId, {
        title: row.title,
        ...(row.kind ? { kind: row.kind } : {}),
        ...(row.type ? { type: row.type } : {}),
        ...(row.priority ? { priority: row.priority } : {}),
        ...(row.assigneeId ? { assigneeId: row.assigneeId } : {}),
        ...(row.dueDate ? { dueDate: row.dueDate } : {}),
        estimate: row.estimate ?? { value: 1, unit: "POINTS", uncertain: true },
        acceptanceCriteria: [],
      } as CreateTaskRequest);
      ids.push(created.id);
    }
    return { created: ids.length, taskIds: ids };
  }

  protected toIntegrationDto(row: {
    id: string;
    provider: string;
    externalProjectKey: string;
    state: string;
    fieldOwnershipJson: string;
    lastSyncedRevision: number | null;
    createdAt: Date;
    updatedAt: Date;
  }): IntegrationContractDto {
    return integrationContractDtoSchema.parse({
      id: row.id,
      provider: row.provider,
      externalProjectKey: row.externalProjectKey,
      state: row.state,
      fieldOwnership: JSON.parse(row.fieldOwnershipJson || "{}") as Record<string, string>,
      lastSyncedRevision: row.lastSyncedRevision,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  async listIntegrations(userId: string, projectId: string): Promise<IntegrationContractDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.integrationContract.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.toIntegrationDto(r));
  }

  async createIntegration(
    userId: string,
    projectId: string,
    input: CreateIntegrationContractRequest,
  ): Promise<IntegrationContractDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage integrations");
    const row = await prisma.integrationContract.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        provider: input.provider,
        externalProjectKey: input.externalProjectKey,
        fieldOwnershipJson: JSON.stringify(input.fieldOwnership ?? {}),
      },
    });
    return this.toIntegrationDto(row);
  }

  async updateIntegration(
    userId: string,
    projectId: string,
    id: string,
    input: UpdateIntegrationContractRequest,
  ): Promise<IntegrationContractDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage integrations");
    const row = await prisma.integrationContract.findFirst({ where: { id, projectId } });
    if (!row) throw new NotFoundException("Integration contract not found");
    if (input.state && !canTransitionIntegration(row.state as IntegrationState, input.state)) {
      throw new BadRequestException(
        `Illegal integration state transition ${row.state} -> ${input.state}`,
      );
    }
    const updated = await prisma.integrationContract.update({
      where: { id },
      data: {
        ...(input.state ? { state: input.state } : {}),
        ...(input.externalProjectKey ? { externalProjectKey: input.externalProjectKey } : {}),
        ...(input.fieldOwnership
          ? { fieldOwnershipJson: JSON.stringify(input.fieldOwnership) }
          : {}),
        ...(input.lastSyncedRevision !== undefined
          ? { lastSyncedRevision: input.lastSyncedRevision }
          : {}),
      },
    });
    return this.toIntegrationDto(updated);
  }

  async getProgressDashboard(userId: string, projectId: string, from?: string, to?: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const [rows, activities] = await Promise.all([
      prisma.task.findMany({
        where: { projectId, archivedAt: null },
        select: {
          id: true,
          kind: true,
          status: true,
          estimateValue: true,
          estimateUnit: true,
          parentId: true,
          sprintId: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.taskActivity.findMany({
        where: { task: { projectId } },
        select: { taskId: true, action: true, afterJson: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const dash = computeProgressDashboard(
      rows.map((r) => ({
        id: r.id,
        kind: r.kind as never,
        status: r.status as never,
        estimateValue: r.estimateValue,
        estimateUnit: r.estimateUnit as never,
        parentId: r.parentId,
        sprintId: r.sprintId,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      activities.map((a) => ({
        taskId: a.taskId,
        action: a.action,
        afterJson: a.afterJson,
        createdAt: a.createdAt.toISOString(),
      })),
      { from, to },
    );
    return progressDashboardSchema.parse(dash);
  }

  async getSprintBurndown(userId: string, projectId: string, sprintId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const sprint = await this.loadSprint(projectId, sprintId);
    const rows = await prisma.task.findMany({
      where: { projectId, sprintId },
      select: {
        id: true,
        kind: true,
        status: true,
        estimateValue: true,
        estimateUnit: true,
        parentId: true,
        sprintId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    const activities = await prisma.taskActivity.findMany({
      where: { task: { projectId, sprintId } },
      select: { taskId: true, action: true, afterJson: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    const burn = computeSprintBurndown(
      sprint.id,
      sprint.startDate ? sprint.startDate.toISOString() : new Date(0).toISOString(),
      sprint.endDate ? sprint.endDate.toISOString() : new Date().toISOString(),
      rows.map((r) => ({
        id: r.id,
        kind: r.kind as never,
        status: r.status as never,
        estimateValue: r.estimateValue,
        estimateUnit: r.estimateUnit as never,
        parentId: r.parentId,
        sprintId: r.sprintId,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      activities.map((a) => ({
        taskId: a.taskId,
        action: a.action,
        afterJson: a.afterJson,
        createdAt: a.createdAt.toISOString(),
      })),
    );
    return sprintBurndownSchema.parse(burn);
  }
}
