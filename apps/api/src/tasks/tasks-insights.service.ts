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
import { TasksSprintsService } from "./tasks-sprints.service.js";
import { parseSourceLinks, parseStringArray, safeParse, writeAudit } from "./tasks.service-base.js";
export class TasksInsightsService extends TasksSprintsService {
  constructor(
    @Inject(AuthorizationService) authz: AuthorizationService,
    @Inject(AiGatewayService) ai: AiGatewayService,
  ) {
    super(authz, ai);
  }

  async getRisks(userId: string, projectId: string) {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const [rows, edgeRows, activities, states, sprintRows] = await Promise.all([
      prisma.task.findMany({
        where: { projectId, archivedAt: null },
        select: {
          id: true,
          key: true,
          kind: true,
          status: true,
          priority: true,
          estimateValue: true,
          estimateUnit: true,
          assigneeId: true,
          parentId: true,
          sprintId: true,
          dueDate: true,
          acceptanceCriteriaJson: true,
          updatedAt: true,
        },
      }),
      prisma.taskDependency.findMany({
        where: { fromTask: { projectId } },
        select: { fromTaskId: true, toTaskId: true, type: true },
      }),
      prisma.taskActivity.findMany({
        where: { task: { projectId } },
        select: { taskId: true, action: true, afterJson: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.taskRiskState.findMany({ where: { projectId } }),
      prisma.sprint.findMany({
        where: { projectId },
        select: { id: true, name: true, capacityHours: true },
      }),
    ]);
    const { profileByUser } = await this.loadCapacityInputs(projectId, project.workspaceId);
    const profiles = [...profileByUser.entries()].map(([profileUserId, prof]) => ({
      userId: profileUserId,
      capacityHours: prof.capacityHoursPerWeek ?? null,
    }));
    const tasks = rows.map((r) => ({
      id: r.id,
      key: r.key,
      kind: r.kind as never,
      status: r.status as never,
      priority: r.priority as never,
      estimateValue: r.estimateValue,
      estimateUnit: r.estimateUnit as never,
      assigneeId: r.assigneeId,
      parentId: r.parentId,
      sprintId: r.sprintId,
      dueDate: r.dueDate ? r.dueDate.toISOString() : null,
      acceptanceCriteria: parseStringArray(r.acceptanceCriteriaJson),
      updatedAt: r.updatedAt.toISOString(),
    }));
    const edges = edgeRows.map((e) => ({
      fromTaskId: e.fromTaskId,
      toTaskId: e.toTaskId,
      type: e.type as never,
    }));
    const detected = detectRisks(
      tasks,
      edges,
      activities.map((a) => ({
        taskId: a.taskId,
        action: a.action,
        afterJson: a.afterJson,
        createdAt: a.createdAt.toISOString(),
      })),
      profiles,
      sprintRows,
      new Date().toISOString(),
    );
    const stateByKey = new Map(states.map((st) => [st.riskKey, st]));
    return detected.map((r) => {
      const st = stateByKey.get(r.riskKey);
      return taskRiskDtoSchema.parse({
        ...r,
        ownerId: st?.ownerId ?? null,
        status: st?.status ?? "OPEN",
        note: st?.note ?? null,
      });
    });
  }

  async updateRisk(
    userId: string,
    projectId: string,
    riskKey: string,
    input: UpdateTaskRiskRequest,
  ) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "update risk ownership");
    const state = await prisma.taskRiskState.upsert({
      where: { projectId_riskKey: { projectId, riskKey } },
      create: {
        projectId,
        riskKey,
        ownerId: input.ownerId ?? null,
        status: input.status ?? "OPEN",
        note: input.note ?? null,
        updatedById: userId,
      },
      update: {
        ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
        updatedById: userId,
      },
    });
    await writeAudit(
      userId,
      "risk.updated",
      riskKey,
      project.workspaceId,
      { projectId, riskKey, status: state.status, ownerId: state.ownerId },
      "task_risk",
    );
    if (input.ownerId && input.ownerId !== userId) {
      await this.notifyUsers(
        project.workspaceId,
        projectId,
        [input.ownerId],
        "risk.detected",
        "Risk assigned to you",
        riskKey,
        "task_risk",
        riskKey,
        userId,
      );
    }
    return taskRiskDtoSchema.parse({
      riskKey: state.riskKey,
      category: riskKey.split(":")[0] ?? "unknown",
      severity: "MEDIUM",
      title: riskKey,
      explanation: "",
      mitigation: "",
      impactedTaskIds: [],
      ownerId: state.ownerId,
      status: state.status,
      note: state.note,
    });
  }

  async getTaskTrace(userId: string, taskId: string) {
    const task = await this.getTask(userId, taskId);
    const projectId = task.projectId;
    const links = task.sourceLinks ?? [];
    const firstLink = (kind: string) => links.find((l) => l.kind === kind) ?? null;

    async function loadEntity(
      link: { id: string } | null,
      expectedType: string,
    ): Promise<{ id: string; title: string; payload: Record<string, unknown> } | null> {
      if (!link) return null;
      const entity = await prisma.productEntity.findUnique({ where: { id: link.id } });
      if (!entity || entity.projectId !== projectId || entity.type !== expectedType) return null;
      let payload: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(entity.payloadJson) as unknown;
        if (parsed != null && typeof parsed === "object")
          payload = parsed as Record<string, unknown>;
      } catch {
        payload = {};
      }
      return { id: entity.id, title: entity.title, payload };
    }
    const asText = (v: unknown) => (typeof v === "string" ? v : "");

    const requirementEntity = await loadEntity(firstLink("REQUIREMENT"), "REQUIREMENT");
    const decisionEntity = await loadEntity(firstLink("DECISION"), "DECISION");
    const milestoneEntity = await loadEntity(firstLink("MILESTONE"), "MILESTONE");
    const roadmapEntity = await loadEntity(firstLink("ROADMAP_ITEM"), "ROADMAP_ITEM");

    // Milestone progress: share of DONE among non-cancelled tasks linked to it.
    let milestone: {
      id: string;
      title: string;
      progress: number;
      totalTasks: number;
      doneTasks: number;
    } | null = null;
    if (milestoneEntity) {
      const siblings = await prisma.task.findMany({
        where: { projectId, archivedAt: null },
        select: { status: true, sourceLinksJson: true },
      });
      let total = 0;
      let done = 0;
      for (const sib of siblings) {
        if (sib.status === "CANCELLED") continue;
        const parsedRaw = safeParse(sib.sourceLinksJson);
        const parsed = Array.isArray(parsedRaw) ? parsedRaw : [];
        const linked = parsed.some(
          (l) =>
            l != null &&
            typeof l === "object" &&
            (l as { kind?: unknown }).kind === "MILESTONE" &&
            (l as { id?: unknown }).id === milestoneEntity.id,
        );
        if (!linked) continue;
        total += 1;
        if (sib.status === "DONE") done += 1;
      }
      milestone = {
        id: milestoneEntity.id,
        title: milestoneEntity.title,
        progress: total > 0 ? done / total : 0,
        totalTasks: total,
        doneTasks: done,
      };
    }

    const verRows = await prisma.taskVerification.groupBy({
      by: ["result"],
      where: { taskId },
      _count: { _all: true },
    });
    const counts = { total: 0, passed: 0, pending: 0, failed: 0 };
    for (const row of verRows) {
      const n = row._count._all;
      counts.total += n;
      if (row.result === "PASSED") counts.passed += n;
      else if (row.result === "PENDING") counts.pending += n;
      else if (row.result === "FAILED") counts.failed += n;
    }

    const edgeRows = await prisma.taskDependency.findMany({
      where: { fromTask: { projectId } },
      select: { fromTaskId: true, toTaskId: true, type: true },
    });
    const downstreamIds = downstreamImpact(
      edgeRows.map((e) => ({
        fromTaskId: e.fromTaskId,
        toTaskId: e.toTaskId,
        type: e.type as never,
      })),
      taskId,
    );
    const downstreamRows =
      downstreamIds.length > 0
        ? await prisma.task.findMany({
            where: { id: { in: downstreamIds }, projectId },
            select: { id: true, key: true, title: true, status: true },
          })
        : [];
    const downstreamById = new Map(downstreamRows.map((r) => [r.id, r]));
    const downstream = downstreamIds
      .map((id) => downstreamById.get(id))
      .filter((r) => r != null)
      .map((r) => ({ id: r!.id, key: r!.key, title: r!.title, status: r!.status as never }));

    const decisionRationale = decisionEntity ? asText(decisionEntity.payload.rationale) : "";
    return taskTraceSchema.parse({
      taskId: task.id,
      taskKey: task.key,
      title: task.title,
      status: task.status,
      requirement: requirementEntity
        ? {
            id: requirementEntity.id,
            title: requirementEntity.title,
            statement: asText(requirementEntity.payload.statement),
          }
        : null,
      decision: decisionEntity
        ? {
            id: decisionEntity.id,
            title: decisionEntity.title,
            question: asText(decisionEntity.payload.question),
            choice: asText(decisionEntity.payload.choice),
            rationale: decisionRationale || null,
          }
        : null,
      milestone,
      roadmapItem: roadmapEntity ? { id: roadmapEntity.id, title: roadmapEntity.title } : null,
      verifications: counts,
      downstream,
      rationale: decisionRationale || null,
    });
  }

  protected async loadImpactTasks(projectId: string) {
    const rows = await prisma.task.findMany({
      where: { projectId, archivedAt: null },
      select: {
        id: true,
        key: true,
        kind: true,
        title: true,
        description: true,
        parentId: true,
        sprintId: true,
        sourceLinksJson: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      kind: r.kind as never,
      title: r.title,
      description: r.description,
      parentId: r.parentId,
      sprintId: r.sprintId,
      sourceLinks: parseSourceLinks(r.sourceLinksJson).map((l) => ({ kind: l.kind, id: l.id })),
    }));
  }

  protected toImpactDto(row: {
    id: string;
    projectId: string;
    requirementEntityId: string;
    beforeJson: string;
    afterJson: string;
    reportJson: string;
    status: string;
    decidedById: string | null;
    decidedAt: Date | null;
    createdAt: Date;
  }) {
    const before = safeParse(row.beforeJson) as { statement?: unknown };
    const after = safeParse(row.afterJson) as { statement?: unknown };
    return taskChangeImpactDtoSchema.parse({
      id: row.id,
      projectId: row.projectId,
      requirementEntityId: row.requirementEntityId,
      beforeText: typeof before?.statement === "string" ? before.statement : "",
      afterText: typeof after?.statement === "string" ? after.statement : "",
      status: row.status,
      report: safeParse(row.reportJson),
      decidedById: row.decidedById,
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    });
  }

  /**
   * 3.10.19: analyze a requirement statement change and persist a PENDING
   * impact. With onlyIfLinked, returns null (no row) when no task links to
   * the requirement — used by the Product Brain update hook so unrelated
   * statement edits stay silent. Never writes tasks.
   */
  async recordRequirementStatementChange(
    userId: string,
    projectId: string,
    requirementId: string,
    beforeText: string,
    afterText: string,
    onlyIfLinked: boolean,
  ) {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const tasks = await this.loadImpactTasks(projectId);
    const linkedCount = tasks.filter((t) =>
      t.sourceLinks.some((l) => l.kind === "REQUIREMENT" && l.id === requirementId),
    ).length;
    if (onlyIfLinked && linkedCount === 0) return null;
    const activeSprints = await prisma.sprint.findMany({
      where: { projectId, status: "ACTIVE" },
      select: { id: true },
    });
    const report = analyzeRequirementChange(
      beforeText,
      afterText,
      requirementId,
      tasks,
      activeSprints.map((sp) => sp.id),
    );
    const row = await prisma.taskChangeImpact.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        requirementEntityId: requirementId,
        beforeJson: JSON.stringify({ statement: beforeText }),
        afterJson: JSON.stringify({ statement: afterText }),
        reportJson: JSON.stringify(report),
        status: "PENDING",
        createdById: userId,
      },
    });
    await writeAudit(
      userId,
      "impact.detected",
      row.id,
      project.workspaceId,
      {
        projectId,
        requirementEntityId: requirementId,
        direct: report.directTaskIds.length,
        possible: report.possibleTaskIds.length,
      },
      "task_impact",
    );
    const memberRows = await prisma.membership.findMany({
      where: { workspaceId: project.workspaceId, role: { not: "viewer" } },
      select: { userId: true },
    });
    await this.notifyUsers(
      project.workspaceId,
      projectId,
      memberRows.map((m) => m.userId),
      "impact.pending",
      "Requirement change pending review",
      `${report.directTaskIds.length} direct, ${report.possibleTaskIds.length} possible impact(s)`,
      "task_impact",
      row.id,
      userId,
    );
    return this.toImpactDto(row);
  }

  async analyzeImpact(userId: string, projectId: string, input: AnalyzeImpactRequest) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "analyze requirement impact");
    const entity = await prisma.productEntity.findUnique({ where: { id: input.requirementId } });
    if (!entity || entity.projectId !== projectId || entity.type !== "REQUIREMENT") {
      throw new BadRequestException("Requirement not found in this project");
    }
    void project;
    return this.recordRequirementStatementChange(
      userId,
      projectId,
      input.requirementId,
      input.beforeText,
      input.afterText,
      false,
    );
  }

  async listImpacts(userId: string, projectId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.taskChangeImpact.findMany({
      where: { projectId },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 50,
    });
    return rows.map((r) => this.toImpactDto(r));
  }

  protected async loadImpact(projectId: string, impactId: string) {
    const row = await prisma.taskChangeImpact.findUnique({ where: { id: impactId } });
    if (!row || row.projectId !== projectId) {
      throw new NotFoundException("Impact not found in this project");
    }
    return row;
  }

  async getImpact(userId: string, projectId: string, impactId: string) {
    await this.authz.assertProjectAccess(userId, projectId);
    return this.toImpactDto(await this.loadImpact(projectId, impactId));
  }

  async approveImpact(
    userId: string,
    projectId: string,
    impactId: string,
    input: ApproveImpactRequest,
  ) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "approve requirement impact");
    const row = await this.loadImpact(projectId, impactId);
    if (row.status !== "PENDING") {
      throw new ConflictException("Impact has already been decided");
    }
    const report = taskChangeImpactDtoSchema.shape.report.parse(safeParse(row.reportJson));
    const selected = report.proposedChanges.filter((c) => input.changeIds.includes(c.changeId));
    // Apply ONLY the selected text changes through the normal update path
    // (version/activity/audit all fire). Status and sprint membership are
    // never touched here — ACTIVE sprint commitments stay intact.
    for (const change of selected) {
      const current = await this.getTask(userId, change.taskId);
      await this.updateTask(userId, change.taskId, {
        version: current.version,
        ...(change.field === "title" ? { title: change.after } : { description: change.after }),
      } as never);
    }
    const updated = await prisma.taskChangeImpact.update({
      where: { id: impactId },
      data: { status: "APPLIED", decidedById: userId, decidedAt: new Date() },
    });
    await writeAudit(
      userId,
      "impact.approved",
      impactId,
      project.workspaceId,
      { projectId, changeIds: input.changeIds, applied: selected.length },
      "task_impact",
    );
    return this.toImpactDto(updated);
  }

  async rejectImpact(userId: string, projectId: string, impactId: string) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "reject requirement impact");
    const row = await this.loadImpact(projectId, impactId);
    if (row.status !== "PENDING") {
      throw new ConflictException("Impact has already been decided");
    }
    const updated = await prisma.taskChangeImpact.update({
      where: { id: impactId },
      data: { status: "REJECTED", decidedById: userId, decidedAt: new Date() },
    });
    await writeAudit(
      userId,
      "impact.rejected",
      impactId,
      project.workspaceId,
      { projectId },
      "task_impact",
    );
    return this.toImpactDto(updated);
  }

  protected toNotificationDto(row: {
    id: string;
    kind: string;
    title: string;
    body: string | null;
    entityKind: string;
    entityId: string;
    readAt: Date | null;
    createdAt: Date;
  }) {
    return notificationDtoSchema.parse({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      entityKind: row.entityKind,
      entityId: row.entityId,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    });
  }

  protected async loadMergedPrefs(userId: string, projectId: string): Promise<NotificationPrefs> {
    const rows = await prisma.notificationPreference.findMany({
      where: { userId, scope: { in: ["", projectId] } },
    });
    const merged: NotificationPrefs = {};
    for (const row of rows.sort((a, b) => a.scope.localeCompare(b.scope))) {
      const parsed = safeParse(row.prefsJson) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "boolean") merged[k as NotificationKind] = v;
        }
      }
    }
    return merged;
  }

  /**
   * 3.10.20 fan-out: create notifications for recipients after preference
   * filtering (project prefs override global; missing kind = enabled).
   * The actor is never notified about their own action.
   */
}
