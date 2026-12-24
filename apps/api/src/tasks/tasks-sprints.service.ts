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
import { TasksHierarchyService } from "./tasks-hierarchy.service.js";
import {
  SprintRow,
  TaskRow,
  parseStringArray,
  toDto,
  toSprintDto,
  writeAudit,
} from "./tasks.service-base.js";
export class TasksSprintsService extends TasksHierarchyService {
  constructor(
    @Inject(AuthorizationService) authz: AuthorizationService,
    @Inject(AiGatewayService) ai: AiGatewayService,
  ) {
    super(authz, ai);
  }

  async getCapacity(
    userId: string,
    projectId: string,
  ): Promise<
    {
      userId: string;
      name: string;
      email: string;
      capacityHoursPerWeek: number | null;
      workloadHours: number;
      assignedActiveCount: number;
      overAllocated: boolean;
      skills: string[];
      unavailableDays: string[];
    }[]
  > {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const { memberships, profileByUser, workloadTasks } = await this.loadCapacityInputs(
      projectId,
      project.workspaceId,
    );
    return memberships.map((m) => {
      const profile = profileByUser.get(m.userId);
      const workloadHours = computeWorkloadHours(workloadTasks, m.userId);
      const capacity = profile?.capacityHoursPerWeek ?? null;
      return {
        userId: m.userId,
        name: m.user.name,
        email: m.user.email,
        capacityHoursPerWeek: capacity,
        workloadHours,
        assignedActiveCount: workloadTasks.filter(
          (t) => t.assigneeId === m.userId && (t.status === "READY" || t.status === "IN_PROGRESS"),
        ).length,
        overAllocated: capacity != null && workloadHours > capacity,
        skills: profile ? parseStringArray(profile.skillsJson) : [],
        unavailableDays: profile ? parseStringArray(profile.unavailableJson) : [],
      };
    });
  }

  /** 3.10.11: explainable suggestions — never assigns (manual stays authoritative). */
  async getAssignmentSuggestions(
    userId: string,
    taskId: string,
    requiredSkills?: string[],
  ): Promise<AssignmentSuggestion[]> {
    const { task, project } = await this.loadForRead(userId, taskId);
    const { memberships, profileByUser, workloadTasks } = await this.loadCapacityInputs(
      task.projectId,
      project.workspaceId,
    );
    const profiles: MemberCapacityProfile[] = memberships.map((m) => {
      const profile = profileByUser.get(m.userId);
      return {
        userId: m.userId,
        name: m.user.name,
        capacityHoursPerWeek: profile?.capacityHoursPerWeek ?? null,
        skills: profile ? parseStringArray(profile.skillsJson) : [],
        unavailableDays: profile ? parseStringArray(profile.unavailableJson) : [],
        workloadHours: computeWorkloadHours(workloadTasks, m.userId),
      };
    });
    return suggestAssignees({
      taskType: task.type as TaskTypeValue,
      requiredSkills,
      profiles,
    });
  }

  /** 3.10.12: ordered backlog with per-task Definition of Ready. */
  async getBacklog(
    userId: string,
    projectId: string,
  ): Promise<{ task: TaskDto; readiness: ReadinessResult }[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.task.findMany({
      where: { projectId, status: "BACKLOG", archivedAt: null },
      include: { verifications: { select: { result: true } } },
      orderBy: [{ priorityRank: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((r) => {
      const dto = toDto(r as unknown as TaskRow);
      return {
        task: dto,
        readiness: checkDefinitionOfReady(
          {
            description: dto.description,
            acceptanceCriteria: dto.acceptanceCriteria,
            priority: dto.priority,
            estimateValue: dto.estimateValue,
            assigneeId: dto.assigneeId,
          },
          { dependenciesIdentified: true },
        ),
      };
    });
  }

  /** 3.10.12: normalized-title duplicate clusters among open tasks (surfaced only). */
  async getDuplicates(
    userId: string,
    projectId: string,
  ): Promise<{ normalizedTitle: string; tasks: { id: string; key: string; title: string }[] }[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.task.findMany({
      where: {
        projectId,
        archivedAt: null,
        status: { notIn: ["DONE", "CANCELLED"] },
      },
      select: { id: true, key: true, title: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return findDuplicateClusters(rows).map((c) => ({
      normalizedTitle: c.normalizedTitle,
      tasks: c.taskIds.map((id) => byId.get(id)!),
    }));
  }

  /** 3.10.9: record verification with a criteria snapshot. DONE ≠ VERIFIED. */
  async createVerification(
    userId: string,
    taskId: string,
    rawInput: CreateVerificationRequest,
  ): Promise<TaskVerificationDto> {
    const input = createVerificationRequestSchema.parse(rawInput);
    const { task, project } = await this.loadForWrite(userId, taskId);
    const evidenceError = checkVerificationRecord({
      result: input.result,
      evidence: input.evidence,
      reviewerId: input.reviewerId,
    });
    if (evidenceError) throw new BadRequestException(evidenceError);
    const criteria = parseStringArray(task.acceptanceCriteriaJson);
    const row = await prisma.taskVerification.create({
      data: {
        taskId,
        method: input.method,
        evidence: input.evidence,
        reviewerId: input.reviewerId ?? null,
        result: input.result,
        criteriaSnapshotJson: JSON.stringify(criteria),
        createdById: userId,
      },
    });
    const action = input.result === "PASSED" ? "task.verified" : "task.updated";
    await this.recordActivity(taskId, userId, action, null, {
      result: input.result,
      method: input.method,
    });
    await writeAudit(userId, action, taskId, project.workspaceId, { result: input.result });
    return {
      id: row.id,
      taskId: row.taskId,
      method: row.method as TaskVerificationDto["method"],
      evidence: row.evidence,
      reviewerId: row.reviewerId,
      result: row.result as TaskVerificationDto["result"],
      criteriaSnapshot: criteria,
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listVerifications(userId: string, taskId: string): Promise<TaskVerificationDto[]> {
    await this.loadForRead(userId, taskId);
    const rows = await prisma.taskVerification.findMany({
      where: { taskId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      method: r.method as TaskVerificationDto["method"],
      evidence: r.evidence,
      reviewerId: r.reviewerId,
      result: r.result as TaskVerificationDto["result"],
      criteriaSnapshot: parseStringArray(r.criteriaSnapshotJson),
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async listComments(userId: string, taskId: string): Promise<TaskCommentDto[]> {
    await this.loadForRead(userId, taskId);
    const rows = await prisma.taskComment.findMany({
      where: { taskId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      authorId: r.authorId,
      parentId: r.parentId,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async addComment(
    userId: string,
    taskId: string,
    input: CreateTaskCommentRequest,
  ): Promise<TaskCommentDto> {
    const { task, project } = await this.loadForWrite(userId, taskId);
    const text = input.body.trim();
    if (!text) throw new BadRequestException("Comment body is required");
    let parentId: string | null = null;
    if (input.parentId) {
      const parent = await prisma.taskComment.findUnique({ where: { id: input.parentId } });
      if (!parent || parent.taskId !== taskId) {
        throw new BadRequestException("Parent comment not found on this task");
      }
      parentId = parent.id;
    }
    const row = await prisma.taskComment.create({
      data: { taskId, authorId: userId, body: text, parentId },
    });
    await this.recordActivity(taskId, userId, "task.commented", null, { commentId: row.id });
    await writeAudit(userId, "task.commented", taskId, project.workspaceId, {});
    // 3.10.21: @mention fan-out to workspace members named in the body.
    const candidates = parseMentions(text);
    if (candidates.length > 0) {
      const members = await prisma.membership.findMany({
        where: { workspaceId: project.workspaceId, userId: { in: candidates } },
        select: { userId: true },
      });
      await this.notifyUsers(
        project.workspaceId,
        project.id,
        members.map((m) => m.userId),
        "comment.mentioned",
        `Mentioned on ${task.key}`,
        text.slice(0, 140),
        "task",
        taskId,
        userId,
      );
    }
    return {
      id: row.id,
      taskId: row.taskId,
      authorId: row.authorId,
      parentId: row.parentId,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
    };
  }

  // --- Sprints (3.10.13: optional iterative delivery) ----------------------

  protected async loadSprint(projectId: string, sprintId: string): Promise<SprintRow> {
    const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId } });
    if (!sprint) throw new NotFoundException("Sprint not found");
    return sprint as unknown as SprintRow;
  }

  protected sprintSummaryFor(sprint: SprintRow, tasks: SprintSummaryTaskInput[]): SprintSummaryDto {
    return { sprint: toSprintDto(sprint), ...computeSprintSummary(tasks) };
  }

  protected async sprintSummary(sprint: SprintRow): Promise<SprintSummaryDto> {
    const rows = await prisma.task.findMany({
      where: { sprintId: sprint.id },
      select: { status: true, estimateValue: true, estimateUnit: true },
    });
    return this.sprintSummaryFor(
      sprint,
      rows.map((r) => ({
        status: r.status as TaskStatus,
        estimateValue: r.estimateValue,
        estimateUnit: r.estimateUnit as EstimateUnitValue,
      })),
    );
  }

  async createSprint(
    userId: string,
    projectId: string,
    input: CreateSprintRequest,
  ): Promise<SprintSummaryDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage sprints");
    const sprint = await prisma.sprint.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        name: input.name,
        goal: input.goal ?? null,
        status: "PLANNED",
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        capacityHours: input.capacityHours ?? null,
      },
    });
    await writeAudit(
      userId,
      "sprint.created",
      sprint.id,
      project.workspaceId,
      { projectId },
      "sprint",
    );
    return this.sprintSummary(sprint as unknown as SprintRow);
  }

  async listSprints(userId: string, projectId: string): Promise<SprintSummaryDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const sprints = await prisma.sprint.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
    if (sprints.length === 0) return [];
    const rows = await prisma.task.findMany({
      where: { projectId, sprintId: { in: sprints.map((s) => s.id) } },
      select: { sprintId: true, status: true, estimateValue: true, estimateUnit: true },
    });
    const bySprint = new Map<string, SprintSummaryTaskInput[]>();
    for (const r of rows) {
      if (!r.sprintId) continue;
      const list = bySprint.get(r.sprintId) ?? [];
      list.push({
        status: r.status as TaskStatus,
        estimateValue: r.estimateValue,
        estimateUnit: r.estimateUnit as EstimateUnitValue,
      });
      bySprint.set(r.sprintId, list);
    }
    return sprints.map((s) =>
      this.sprintSummaryFor(s as unknown as SprintRow, bySprint.get(s.id) ?? []),
    );
  }

  async getSprint(userId: string, projectId: string, sprintId: string): Promise<SprintSummaryDto> {
    await this.authz.assertProjectAccess(userId, projectId);
    const sprint = await this.loadSprint(projectId, sprintId);
    return this.sprintSummary(sprint);
  }

  async updateSprint(
    userId: string,
    projectId: string,
    sprintId: string,
    input: UpdateSprintRequest,
  ): Promise<SprintSummaryDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage sprints");
    const sprint = await this.loadSprint(projectId, sprintId);
    if (sprint.status === "COMPLETED" || sprint.status === "CANCELLED") {
      throw new BadRequestException("A finished sprint cannot be edited");
    }
    const startDate = input.startDate ? new Date(input.startDate) : sprint.startDate;
    const endDate = input.endDate ? new Date(input.endDate) : sprint.endDate;
    if (endDate.getTime() < startDate.getTime()) {
      throw new BadRequestException("endDate must be on or after startDate");
    }
    const updated = await prisma.sprint.update({
      where: { id: sprintId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.goal !== undefined ? { goal: input.goal } : {}),
        ...(input.startDate !== undefined ? { startDate: new Date(input.startDate) } : {}),
        ...(input.endDate !== undefined ? { endDate: new Date(input.endDate) } : {}),
        ...(input.capacityHours !== undefined ? { capacityHours: input.capacityHours } : {}),
      },
    });
    await writeAudit(
      userId,
      "sprint.updated",
      sprintId,
      sprint.workspaceId,
      { projectId },
      "sprint",
    );
    return this.sprintSummary(updated as unknown as SprintRow);
  }

  async startSprint(
    userId: string,
    projectId: string,
    sprintId: string,
  ): Promise<SprintSummaryDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage sprints");
    const sprint = await this.loadSprint(projectId, sprintId);
    if (sprint.status !== "PLANNED") {
      throw new ConflictException("Only a planned sprint can be started");
    }
    const active = await prisma.sprint.findFirst({
      where: { projectId, status: "ACTIVE", id: { not: sprintId } },
      select: { id: true },
    });
    if (active) throw new ConflictException("Another sprint is already active in this project");
    const updated = await prisma.sprint.update({
      where: { id: sprintId },
      data: { status: "ACTIVE" },
    });
    await writeAudit(
      userId,
      "sprint.started",
      sprintId,
      sprint.workspaceId,
      { projectId },
      "sprint",
    );
    return this.sprintSummary(updated as unknown as SprintRow);
  }

  protected async finishSprint(
    userId: string,
    projectId: string,
    sprintId: string,
    target: "COMPLETED" | "CANCELLED",
    retrospective?: string,
  ): Promise<SprintSummaryDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage sprints");
    const sprint = await this.loadSprint(projectId, sprintId);
    if (sprint.status !== "ACTIVE") {
      throw new ConflictException("Only an active sprint can be finished");
    }
    const tasks = await prisma.task.findMany({
      where: { sprintId, archivedAt: null },
      select: { id: true, status: true },
    });
    const { carryoverIds } = partitionCarryover(
      tasks.map((t) => ({ id: t.id, status: t.status as TaskStatus })),
    );
    if (carryoverIds.length > 0) {
      await prisma.task.updateMany({
        where: { id: { in: carryoverIds } },
        data: { sprintId: null, version: { increment: 1 } },
      });
      for (const taskId of carryoverIds) {
        await this.recordActivity(
          taskId,
          userId,
          "sprint.carryover",
          { sprintId },
          { sprintId: null },
        );
      }
    }
    const updated = await prisma.sprint.update({
      where: { id: sprintId },
      data: {
        status: target,
        ...(retrospective !== undefined ? { retrospective } : {}),
      },
    });
    await writeAudit(
      userId,
      target === "COMPLETED" ? "sprint.completed" : "sprint.cancelled",
      sprintId,
      sprint.workspaceId,
      { projectId, carryoverCount: carryoverIds.length },
      "sprint",
    );
    return this.sprintSummary(updated as unknown as SprintRow);
  }

  async completeSprint(
    userId: string,
    projectId: string,
    sprintId: string,
    input: CompleteSprintRequest,
  ): Promise<SprintSummaryDto> {
    return this.finishSprint(userId, projectId, sprintId, "COMPLETED", input.retrospective);
  }

  async cancelSprint(
    userId: string,
    projectId: string,
    sprintId: string,
  ): Promise<SprintSummaryDto> {
    return this.finishSprint(userId, projectId, sprintId, "CANCELLED");
  }

  async addTasksToSprint(
    userId: string,
    projectId: string,
    sprintId: string,
    input: AddSprintTasksRequest,
  ): Promise<SprintSummaryDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage sprints");
    const sprint = await this.loadSprint(projectId, sprintId);
    if (sprint.status === "COMPLETED" || sprint.status === "CANCELLED") {
      throw new BadRequestException("Tasks cannot be added to a finished sprint");
    }
    const ids = [...new Set(input.taskIds)];
    const tasks = await prisma.task.findMany({
      where: { id: { in: ids }, projectId },
      select: { id: true, sprintId: true, archivedAt: true },
    });
    if (tasks.length !== ids.length) {
      throw new BadRequestException("Some tasks were not found in this project");
    }
    if (tasks.some((t) => t.archivedAt)) {
      throw new BadRequestException("Archived tasks cannot be added to a sprint");
    }
    await prisma.task.updateMany({
      where: { id: { in: ids } },
      data: { sprintId, version: { increment: 1 } },
    });
    for (const t of tasks) {
      await this.recordActivity(
        t.id,
        userId,
        "sprint.assigned",
        { sprintId: t.sprintId },
        { sprintId },
      );
    }
    await writeAudit(
      userId,
      "sprint.tasks_added",
      sprintId,
      sprint.workspaceId,
      { projectId, taskIds: ids },
      "sprint",
    );
    return this.sprintSummary(sprint);
  }

  async removeTasksFromSprint(
    userId: string,
    projectId: string,
    sprintId: string,
    input: AddSprintTasksRequest,
  ): Promise<SprintSummaryDto> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "manage sprints");
    const sprint = await this.loadSprint(projectId, sprintId);
    const ids = [...new Set(input.taskIds)];
    const tasks = await prisma.task.findMany({
      where: { id: { in: ids }, projectId, sprintId },
      select: { id: true },
    });
    if (tasks.length !== ids.length) {
      throw new BadRequestException("Some tasks are not in this sprint");
    }
    await prisma.task.updateMany({
      where: { id: { in: ids } },
      data: { sprintId: null, version: { increment: 1 } },
    });
    for (const t of tasks) {
      await this.recordActivity(t.id, userId, "sprint.removed", { sprintId }, { sprintId: null });
    }
    await writeAudit(
      userId,
      "sprint.tasks_removed",
      sprintId,
      sprint.workspaceId,
      { projectId, taskIds: ids },
      "sprint",
    );
    return this.sprintSummary(sprint);
  }
}
