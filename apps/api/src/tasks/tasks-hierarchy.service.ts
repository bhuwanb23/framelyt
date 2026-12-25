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
import { TasksLifecycleService } from "./tasks-lifecycle.service.js";
import {
  TaskRow,
  parseSourceLinks,
  parseStringArray,
  safeParse,
  toDto,
  writeAudit,
} from "./tasks.service-base.js";
import { analyzeChanges, versionConflictError } from "../collaboration/structured-concurrency.js";
import { processMentions } from "../collaboration/mentions.service.js";

// Stage 3.15.10: fields that must never merge on a version mismatch
// (status transitions are consequential — a human must review them).
const TASK_CONSEQUENTIAL_FIELDS: ReadonlySet<string> = new Set(["status"]);

/** Normalized field values of a task row, for conflict analysis. */
function taskSubmittedValues(task: TaskRow): Record<string, unknown> {
  return {
    title: task.title,
    description: task.description,
    kind: task.kind,
    type: task.type,
    priority: task.priority,
    status: task.status,
    parentId: task.parentId,
    assigneeId: task.assigneeId,
    sprintId: task.sprintId,
    estimate: {
      value: task.estimateValue,
      unit: task.estimateUnit,
      uncertain: task.estimateUncertain,
    },
    dueDate: task.dueDate ? task.dueDate.toISOString() : null,
    startDate: task.startDate ? task.startDate.toISOString() : null,
    acceptanceCriteria: parseStringArray(task.acceptanceCriteriaJson),
    sourceLinks: parseSourceLinks(task.sourceLinksJson),
  };
}

/** Normalize client-sent base dates to stored ISO form for comparison. */
function normalizeTaskBase(base?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!base) return undefined;
  const out = { ...base };
  for (const field of ["dueDate", "startDate"]) {
    const v = out[field];
    if (typeof v === "string") {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) out[field] = d.toISOString();
    }
  }
  return out;
}

export class TasksHierarchyService extends TasksLifecycleService {
  constructor(
    @Inject(AuthorizationService) authz: AuthorizationService,
    @Inject(AiGatewayService) ai: AiGatewayService,
  ) {
    super(authz, ai);
  }

  async getTask(userId: string, taskId: string): Promise<TaskDto> {
    const { task } = await this.loadForRead(userId, taskId);
    return toDto(task);
  }

  async updateTask(userId: string, taskId: string, rawInput: UpdateTaskRequest): Promise<TaskDto> {
    const input = updateTaskRequestSchema.parse(rawInput);
    const { task, project } = await this.loadForWrite(userId, taskId);
    // Stage 3.15.10: optimistic concurrency with field-level conflicts.
    // Version match -> apply everything (previous behavior). Mismatch ->
    // disjoint fields merge when `base` proves they were untouched;
    // consequential fields (status) never merge (no LWW).
    const submitted: Record<string, unknown> = {};
    if (input.title !== undefined) submitted.title = input.title;
    if (input.description !== undefined) submitted.description = input.description;
    if (input.kind !== undefined) submitted.kind = input.kind;
    if (input.type !== undefined) submitted.type = input.type;
    if (input.priority !== undefined) submitted.priority = input.priority;
    if (input.status !== undefined) submitted.status = input.status;
    if (input.parentId !== undefined) submitted.parentId = input.parentId;
    if (input.assigneeId !== undefined) submitted.assigneeId = input.assigneeId;
    if (input.sprintId !== undefined) submitted.sprintId = input.sprintId;
    if (input.estimate !== undefined) {
      submitted.estimate = {
        value: input.estimate.value ?? null,
        unit: input.estimate.unit,
        uncertain: input.estimate.uncertain,
      };
    }
    if (input.dueDate !== undefined) submitted.dueDate = new Date(input.dueDate).toISOString();
    if (input.clearDueDate) submitted.dueDate = null;
    if (input.startDate !== undefined)
      submitted.startDate = new Date(input.startDate).toISOString();
    if (input.clearStartDate) submitted.startDate = null;
    if (input.acceptanceCriteria !== undefined) {
      submitted.acceptanceCriteria = input.acceptanceCriteria;
    }
    if (input.sourceLinks !== undefined) submitted.sourceLinks = input.sourceLinks;

    const currentValues = taskSubmittedValues(task);
    const normalizedBase = normalizeTaskBase(input.base);
    let applicable: string[] | null = null;
    let mergedFields: string[] = [];
    if (input.version !== task.version) {
      const analysis = analyzeChanges({
        submitted,
        current: currentValues,
        base: normalizedBase,
        consequentialFields: TASK_CONSEQUENTIAL_FIELDS,
      });
      if (analysis.conflicts.length > 0) {
        throw versionConflictError({
          currentVersion: task.version,
          conflicts: analysis.conflicts,
          mergedFields: analysis.mergedFields,
        });
      }
      applicable = analysis.applicableFields;
      mergedFields = analysis.mergedFields;
    }
    const applies = (field: string): boolean => applicable === null || applicable.includes(field);

    // 3.10.7: status changes via PATCH obey the same lifecycle gate.
    const effStatus =
      applies("status") && submitted.status !== undefined
        ? (submitted.status as string)
        : task.status;
    if (effStatus && effStatus !== task.status) {
      const workflow = await this.ensureWorkflow(task.projectId);
      const gate = checkTransitionGate(
        workflow,
        {
          status: task.status as LifecycleTaskStatus,
          acceptanceCriteria:
            applies("acceptanceCriteria") && input.acceptanceCriteria !== undefined
              ? input.acceptanceCriteria
              : parseStringArray(task.acceptanceCriteriaJson),
          estimateValue:
            applies("estimate") && input.estimate !== undefined
              ? (input.estimate.value ?? null)
              : task.estimateValue,
        },
        effStatus as LifecycleTaskStatus,
        {},
      );
      if (!gate.ok) throw new BadRequestException(gate.error);
    }
    // 3.10.6: validate merged kind/parent (covers reparent + kind changes).
    const effKind =
      applies("kind") && input.kind !== undefined ? input.kind : (task.kind as HierarchyTaskKind);
    const effParent =
      applies("parentId") && input.parentId !== undefined ? input.parentId : task.parentId;
    const moveError = validateHierarchyMove(
      await this.loadHierarchy(task.projectId),
      taskId,
      effKind,
      effParent,
    );
    if (moveError) throw new BadRequestException(moveError);
    // 3.10.13: sprint assignment must reference a sprint in this project.
    if (applies("sprintId") && input.sprintId) {
      const sprint = await prisma.sprint.findFirst({
        where: { id: input.sprintId, projectId: task.projectId },
        select: { id: true },
      });
      if (!sprint) throw new BadRequestException("Sprint not found in this project");
    }

    const before = {
      title: task.title,
      status: task.status,
      priority: task.priority,
      assigneeId: task.assigneeId,
      estimateValue: task.estimateValue,
    };
    const data: Record<string, unknown> = { version: { increment: 1 } };
    if (submitted.title !== undefined && applies("title")) data.title = input.title;
    if (submitted.description !== undefined && applies("description"))
      data.description = input.description;
    if (submitted.kind !== undefined && applies("kind")) data.kind = input.kind;
    if (submitted.type !== undefined && applies("type")) data.type = input.type;
    if (submitted.priority !== undefined && applies("priority")) data.priority = input.priority;
    if (submitted.status !== undefined && applies("status")) data.status = input.status;
    if (submitted.parentId !== undefined && applies("parentId")) data.parentId = input.parentId;
    if (submitted.assigneeId !== undefined && applies("assigneeId"))
      data.assigneeId = input.assigneeId;
    if (submitted.estimate !== undefined && applies("estimate") && input.estimate !== undefined) {
      data.estimateValue = input.estimate.value ?? null;
      data.estimateUnit = input.estimate.unit;
      data.estimateUncertain = input.estimate.uncertain;
    }
    if (applies("dueDate")) {
      if (input.dueDate !== undefined) data.dueDate = new Date(input.dueDate);
      if (input.clearDueDate) data.dueDate = null;
    }
    if (applies("startDate")) {
      if (input.startDate !== undefined) data.startDate = new Date(input.startDate);
      if (input.clearStartDate) data.startDate = null;
    }
    if (submitted.sprintId !== undefined && applies("sprintId")) data.sprintId = input.sprintId;
    if (submitted.acceptanceCriteria !== undefined && applies("acceptanceCriteria")) {
      data.acceptanceCriteriaJson = JSON.stringify(input.acceptanceCriteria);
    }
    if (submitted.sourceLinks !== undefined && applies("sourceLinks")) {
      data.sourceLinksJson = JSON.stringify(input.sourceLinks);
    }
    const assigneeChanged =
      applies("assigneeId") && !!input.assigneeId && input.assigneeId !== task.assigneeId;

    const updated = await prisma.$transaction(async (tx) => {
      // Atomic version-checked write (3.15.10): the row must still be
      // at the version this update was based on.
      const write = await tx.task.updateMany({
        where: { id: taskId, version: task.version },
        data,
      });
      if (write.count === 0) {
        const fresh = await tx.task.findUnique({ where: { id: taskId } });
        const analysis = analyzeChanges({
          submitted,
          current: fresh ? taskSubmittedValues(fresh as unknown as TaskRow) : currentValues,
          base: normalizedBase,
          consequentialFields: TASK_CONSEQUENTIAL_FIELDS,
        });
        throw versionConflictError({
          currentVersion: fresh?.version ?? task.version,
          conflicts:
            analysis.conflicts.length > 0
              ? analysis.conflicts
              : [
                  {
                    field: "version",
                    baseValue: task.version,
                    yourValue: input.version,
                    currentValue: fresh?.version ?? null,
                  },
                ],
          mergedFields: analysis.mergedFields,
        });
      }
      const row = await tx.task.findUnique({
        where: { id: taskId },
        include: { verifications: { select: { result: true } } },
      });
      if (!row) throw new NotFoundException("Task not found");
      if (applies("estimate") && input.estimate?.value != null) {
        await tx.taskEstimate.create({
          data: {
            taskId,
            value: input.estimate.value,
            unit: input.estimate.unit,
            uncertain: input.estimate.uncertain,
            createdById: userId,
          },
        });
      }
      if (assigneeChanged && input.assigneeId) {
        await tx.taskAssignment.upsert({
          where: { taskId_userId: { taskId, userId: input.assigneeId } },
          create: { taskId, userId: input.assigneeId, assignedById: userId },
          update: { assignedById: userId, assignedAt: new Date() },
        });
      }
      await tx.taskActivity.create({
        data: {
          taskId,
          actorId: userId,
          action: "task.updated",
          beforeJson: JSON.stringify(before),
          afterJson: JSON.stringify({ version: row.version, mergedFields }),
        },
      });
      return row;
    });
    if (assigneeChanged) {
      await writeAudit(userId, "task.assigned", taskId, project.workspaceId, {
        assigneeId: input.assigneeId,
      });
    }
    if (assigneeChanged && input.assigneeId) {
      await this.notifyUsers(
        project.workspaceId,
        project.id,
        [input.assigneeId],
        "task.assigned",
        `Assigned: ${task.key}`,
        task.title,
        "task",
        taskId,
        userId,
      );
    }
    // Stage 3.15.12: @userId tokens in title/description → mentions.
    if (applies("title") || applies("description")) {
      try {
        await processMentions({
          authorId: userId,
          workspaceId: project.workspaceId,
          projectId: project.id,
          text: `${input.title ?? ""} ${input.description ?? ""}`,
          taskId,
          notifyTitle: `You were mentioned on ${task.key}`,
        });
      } catch {
        // Mention fan-out is best-effort; the update already committed.
      }
    }
    await writeAudit(userId, "task.updated", taskId, project.workspaceId, {});
    return toDto(updated as unknown as TaskRow);
  }

  async transitionTask(
    userId: string,
    taskId: string,
    rawInput: TransitionTaskRequest,
  ): Promise<TaskDto> {
    const input = transitionTaskRequestSchema.parse(rawInput);
    const { task, project } = await this.loadForWrite(userId, taskId);
    if (input.version !== task.version) {
      throw new ConflictException("Task was modified by someone else; reload and retry");
    }
    // 3.10.7: workflow table + required-field gates (400 with unmet list).
    const workflow = await this.ensureWorkflow(task.projectId);
    const gate = checkTransitionGate(
      workflow,
      {
        status: task.status as LifecycleTaskStatus,
        acceptanceCriteria: parseStringArray(task.acceptanceCriteriaJson),
        estimateValue: task.estimateValue,
      },
      input.toStatus,
      { reason: input.reason, estimateException: input.estimateException },
    );
    if (!gate.ok) throw new BadRequestException(gate.error);
    const from = task.status;
    const updated = await prisma.task.update({
      where: { id: taskId },
      data: { status: input.toStatus, version: { increment: 1 } },
      include: { verifications: { select: { result: true } } },
    });
    const action =
      input.toStatus === "DONE"
        ? "task.completed"
        : from === "DONE"
          ? "task.reopened"
          : input.toStatus === "BLOCKED"
            ? "task.blocked"
            : "task.status_changed";
    await this.recordActivity(
      taskId,
      userId,
      action,
      { status: from },
      { status: input.toStatus, reason: input.reason ?? null },
    );
    await writeAudit(userId, "task.status_changed", taskId, project.workspaceId, {
      from,
      to: input.toStatus,
    });
    if (task.assigneeId) {
      await this.notifyUsers(
        project.workspaceId,
        project.id,
        [task.assigneeId],
        "task.status_changed",
        `${task.key}: ${from} -> ${input.toStatus}`,
        task.title,
        "task",
        taskId,
        userId,
      );
    }
    return toDto(updated as unknown as TaskRow);
  }

  async archiveTask(userId: string, taskId: string): Promise<TaskDto> {
    const { task, project } = await this.loadForWrite(userId, taskId);
    const updated = await prisma.task.update({
      where: { id: taskId },
      data: { archivedAt: new Date(), version: { increment: 1 } },
      include: { verifications: { select: { result: true } } },
    });
    await this.recordActivity(
      taskId,
      userId,
      "task.archived",
      { archivedAt: task.archivedAt?.toISOString() ?? null },
      { archivedAt: updated.archivedAt?.toISOString() ?? null },
    );
    await writeAudit(userId, "task.archived", taskId, project.workspaceId, {});
    return toDto(updated as unknown as TaskRow);
  }

  async restoreTask(userId: string, taskId: string): Promise<TaskDto> {
    const { project } = await this.loadForWrite(userId, taskId);
    const updated = await prisma.task.update({
      where: { id: taskId },
      data: { archivedAt: null, version: { increment: 1 } },
      include: { verifications: { select: { result: true } } },
    });
    await this.recordActivity(
      taskId,
      userId,
      "task.updated",
      { archived: true },
      { archived: false },
    );
    await writeAudit(userId, "task.updated", taskId, project.workspaceId, { restored: true });
    return toDto(updated as unknown as TaskRow);
  }

  async linkSource(userId: string, taskId: string, rawLink: TaskSourceLink): Promise<TaskDto> {
    const link = taskSourceLinkSchema.parse(rawLink);
    const { task, project } = await this.loadForWrite(userId, taskId);
    const links = parseSourceLinks(task.sourceLinksJson);
    if (!links.some((l) => l.kind === link.kind && l.id === link.id)) {
      // 3.10.18: when a Brain entity (REQUIREMENT/DECISION/MILESTONE/
      // ROADMAP_ITEM/PRODUCT_ENTITY) with this id exists, it must belong to
      // this project and match the kind — cross-project links are rejected.
      // Nonexistent ids stay opaque references (pre-existing 3.10.2 behavior;
      // strict resolution happens on the capture path via resolveSource).
      const brainKinds = ["REQUIREMENT", "DECISION", "MILESTONE", "ROADMAP_ITEM", "PRODUCT_ENTITY"];
      if (brainKinds.includes(link.kind)) {
        const entity = await prisma.productEntity.findUnique({ where: { id: link.id } });
        if (entity && (entity.projectId !== project.id || entity.type !== link.kind)) {
          // PRODUCT_ENTITY is the generic kind: any type matches, project must match.
          if (!(link.kind === "PRODUCT_ENTITY" && entity.projectId === project.id)) {
            throw new BadRequestException("Source artifact not found in this project");
          }
        }
      }
      links.push(link);
    }
    const updated = await prisma.task.update({
      where: { id: taskId },
      data: { sourceLinksJson: JSON.stringify(links), version: { increment: 1 } },
      include: { verifications: { select: { result: true } } },
    });
    await this.recordActivity(taskId, userId, "task.updated", null, { linked: link });
    await writeAudit(userId, "task.updated", taskId, project.workspaceId, { linked: link });
    return toDto(updated as unknown as TaskRow);
  }

  async unlinkSource(userId: string, taskId: string, rawLink: TaskSourceLink): Promise<TaskDto> {
    const link = taskSourceLinkSchema.parse(rawLink);
    const { project } = await this.loadForWrite(userId, taskId);
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException("Task not found");
    const links = parseSourceLinks(task.sourceLinksJson).filter(
      (l) => !(l.kind === link.kind && l.id === link.id),
    );
    const updated = await prisma.task.update({
      where: { id: taskId },
      data: { sourceLinksJson: JSON.stringify(links), version: { increment: 1 } },
      include: { verifications: { select: { result: true } } },
    });
    await this.recordActivity(taskId, userId, "task.updated", { unlinked: link }, null);
    await writeAudit(userId, "task.updated", taskId, project.workspaceId, { unlinked: link });
    return toDto(updated as unknown as TaskRow);
  }

  async getHistory(userId: string, taskId: string): Promise<TaskActivityDto[]> {
    await this.loadForRead(userId, taskId);
    const rows = await prisma.taskActivity.findMany({
      where: { taskId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      taskId: r.taskId,
      actorId: r.actorId,
      action: r.action,
      beforeJson: r.beforeJson ? safeParse(r.beforeJson) : null,
      afterJson: r.afterJson ? safeParse(r.afterJson) : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  protected toDependencyDto(row: {
    id: string;
    fromTaskId: string;
    toTaskId: string;
    type: string;
    createdById: string;
    createdAt: Date;
  }): TaskDependencyDto {
    return {
      id: row.id,
      fromTaskId: row.fromTaskId,
      toTaskId: row.toTaskId,
      type: row.type as TaskDependencyDto["type"],
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** 3.10.10: create a typed dependency edge (fromTask BLOCKS toTask etc.). */
  async createDependency(
    userId: string,
    fromTaskId: string,
    rawInput: CreateDependencyRequest,
  ): Promise<TaskDependencyDto> {
    const input = createDependencyRequestSchema.parse(rawInput);
    const { task: from, project } = await this.loadForWrite(userId, fromTaskId);
    if (input.toTaskId === fromTaskId) {
      throw new BadRequestException("A task cannot depend on itself");
    }
    const to = await prisma.task.findUnique({ where: { id: input.toTaskId } });
    if (!to || to.projectId !== from.projectId) {
      throw new BadRequestException("Target task not found in this project");
    }
    const existing = await prisma.taskDependency.findUnique({
      where: {
        fromTaskId_toTaskId_type: { fromTaskId, toTaskId: input.toTaskId, type: input.type },
      },
    });
    if (existing) throw new ConflictException("This dependency already exists");

    if (input.type === "BLOCKS") {
      const edges = (await prisma.taskDependency.findMany({
        where: { type: "BLOCKS", fromTask: { projectId: from.projectId } },
        select: { fromTaskId: true, toTaskId: true, type: true },
      })) as DependencyEdge[];
      const cycle = findBlocksCycle([
        ...edges,
        { fromTaskId, toTaskId: input.toTaskId, type: "BLOCKS" },
      ]);
      if (cycle) throw new BadRequestException(`Blocking cycle detected: ${cycle.join(" -> ")}`);
    }

    const row = await prisma.taskDependency.create({
      data: { fromTaskId, toTaskId: input.toTaskId, type: input.type, createdById: userId },
    });
    await this.recordActivity(fromTaskId, userId, "task.dependency_changed", null, {
      added: { toTaskId: input.toTaskId, type: input.type },
    });
    await writeAudit(userId, "task.dependency_changed", fromTaskId, project.workspaceId, {
      toTaskId: input.toTaskId,
      type: input.type,
    });
    return this.toDependencyDto(row);
  }

  async removeDependency(userId: string, dependencyId: string): Promise<{ removed: boolean }> {
    const edge = await prisma.taskDependency.findUnique({ where: { id: dependencyId } });
    if (!edge) throw new NotFoundException("Dependency not found");
    const { project } = await this.loadForWrite(userId, edge.fromTaskId);
    await prisma.taskDependency.delete({ where: { id: dependencyId } });
    await this.recordActivity(
      edge.fromTaskId,
      userId,
      "task.dependency_changed",
      { removed: dependencyId },
      null,
    );
    await writeAudit(userId, "task.dependency_changed", edge.fromTaskId, project.workspaceId, {
      removed: dependencyId,
    });
    return { removed: true };
  }

  async listDependencies(userId: string, taskId: string): Promise<TaskDependencyDto[]> {
    await this.loadForRead(userId, taskId);
    const rows = await prisma.taskDependency.findMany({
      where: { OR: [{ fromTaskId: taskId }, { toTaskId: taskId }] },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.toDependencyDto(r));
  }

  /** 3.10.10: project graph + advisory blocked propagation (never auto-status). */
  async getDependencyGraph(
    userId: string,
    projectId: string,
  ): Promise<{
    edges: TaskDependencyDto[];
    advisoryBlocked: { taskId: string; blockedBy: string[] }[];
  }> {
    await this.authz.assertProjectAccess(userId, projectId);
    const [edgeRows, taskRows] = await Promise.all([
      prisma.taskDependency.findMany({
        where: { fromTask: { projectId } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.task.findMany({
        where: { projectId },
        select: { id: true, status: true },
      }),
    ]);
    const edges = edgeRows.map((r) => this.toDependencyDto(r));
    const statusById = new Map(taskRows.map((t) => [t.id, t.status as LifecycleTaskStatus]));
    return {
      edges,
      advisoryBlocked: advisoryBlocked(edges, statusById),
    };
  }

  /** 3.10.11: upsert a member's recorded capacity/skills/availability. */
  async upsertMemberProfile(
    actorId: string,
    projectId: string,
    targetUserId: string,
    rawInput: MemberProfileInput,
  ): Promise<MemberCapacityProfile & { capacityHoursPerWeek: number | null }> {
    const input = memberProfileSchema.partial().parse(rawInput);
    const { project, role } = await this.authz.assertProjectAccess(actorId, projectId);
    this.authz.assertRole(role, "member", "manage member capacity profiles");
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId: project.workspaceId } },
    });
    if (!membership) throw new BadRequestException("Target user is not a workspace member");
    const row = await prisma.executionMemberProfile.upsert({
      where: { projectId_userId: { projectId, userId: targetUserId } },
      create: {
        projectId,
        userId: targetUserId,
        capacityHoursPerWeek: input.capacityHoursPerWeek ?? null,
        skillsJson: JSON.stringify(input.skills ?? []),
        unavailableJson: JSON.stringify(input.unavailableDays ?? []),
      },
      update: {
        ...(input.capacityHoursPerWeek !== undefined
          ? { capacityHoursPerWeek: input.capacityHoursPerWeek }
          : {}),
        ...(input.skills !== undefined ? { skillsJson: JSON.stringify(input.skills) } : {}),
        ...(input.unavailableDays !== undefined
          ? { unavailableJson: JSON.stringify(input.unavailableDays) }
          : {}),
      },
    });
    await prisma.auditEvent.create({
      data: {
        action: "member_profile.updated",
        entity: "execution_member_profile",
        entityId: row.id,
        workspaceId: project.workspaceId,
        actorId,
        metadata: JSON.stringify({ projectId, userId: targetUserId }),
      },
    });
    return {
      userId: row.userId,
      capacityHoursPerWeek: row.capacityHoursPerWeek,
      skills: parseStringArray(row.skillsJson),
      unavailableDays: parseStringArray(row.unavailableJson),
      workloadHours: 0,
    };
  }

  protected async loadCapacityInputs(projectId: string, workspaceId: string) {
    const [memberships, profiles, tasks] = await Promise.all([
      prisma.membership.findMany({
        where: { workspaceId },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      prisma.executionMemberProfile.findMany({ where: { projectId } }),
      prisma.task.findMany({
        where: { projectId, archivedAt: null },
        select: { assigneeId: true, status: true, estimateValue: true, estimateUnit: true },
      }),
    ]);
    const profileByUser = new Map(profiles.map((p) => [p.userId, p]));
    const workloadTasks = tasks.map((t) => ({
      assigneeId: t.assigneeId,
      status: t.status as LifecycleTaskStatus,
      estimateValue: t.estimateValue,
      estimateUnit: t.estimateUnit as EstimateUnitValue,
    }));
    return { memberships, profileByUser, workloadTasks };
  }
}
