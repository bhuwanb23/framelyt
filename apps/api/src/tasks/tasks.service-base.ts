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

/**
 * Stage 3.10.2: Execution Studio task domain persistence.
 * Native tasks are the source of truth for execution state. Every mutation
 * writes TaskActivity history + an audit event; identity/history survive
 * edits and archiving. Optimistic `version` guards concurrent updates.
 */

export type TaskRow = {
  id: string;
  key: string;
  projectId: string;
  workspaceId: string;
  kind: string;
  title: string;
  description: string | null;
  type: string;
  status: string;
  priority: string;
  priorityRank: number;
  parentId: string | null;
  assigneeId: string | null;
  estimateValue: number | null;
  estimateUnit: string;
  estimateUncertain: boolean;
  dueDate: Date | null;
  startDate: Date | null;
  sprintId: string | null;
  acceptanceCriteriaJson: string;
  sourceLinksJson: string;
  archivedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  verifications?: { result: string }[];
};

export function parseStringArray(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function parseSourceLinks(json: string): TaskSourceLink[] {
  try {
    const v: unknown = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    const out: TaskSourceLink[] = [];
    for (const item of v) {
      const parsed = taskSourceLinkSchema.safeParse(item);
      if (parsed.success) out.push(parsed.data);
    }
    return out;
  } catch {
    return [];
  }
}

export function toDto(row: TaskRow): TaskDto {
  return {
    id: row.id,
    key: row.key,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    kind: row.kind as TaskDto["kind"],
    title: row.title,
    description: row.description,
    type: row.type as TaskDto["type"],
    status: row.status as TaskDto["status"],
    priority: row.priority as TaskDto["priority"],
    priorityRank: row.priorityRank,
    parentId: row.parentId,
    assigneeId: row.assigneeId,
    estimateValue: row.estimateValue,
    estimateUnit: row.estimateUnit as TaskDto["estimateUnit"],
    estimateUncertain: row.estimateUncertain,
    dueDate: row.dueDate?.toISOString() ?? null,
    startDate: row.startDate?.toISOString() ?? null,
    sprintId: row.sprintId ?? null,
    acceptanceCriteria: parseStringArray(row.acceptanceCriteriaJson),
    sourceLinks: parseSourceLinks(row.sourceLinksJson),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    verified: (row.verifications ?? []).some((v) => v.result === "PASSED"),
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type SprintRow = {
  id: string;
  projectId: string;
  workspaceId: string;
  name: string;
  goal: string | null;
  status: string;
  startDate: Date;
  endDate: Date;
  capacityHours: number | null;
  retrospective: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export function toSprintDto(row: SprintRow): SprintDto {
  return {
    id: row.id,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    name: row.name,
    goal: row.goal,
    status: row.status as SprintDto["status"],
    startDate: row.startDate.toISOString(),
    endDate: row.endDate.toISOString(),
    capacityHours: row.capacityHours,
    retrospective: row.retrospective,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
  entity = "task",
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

export function safeParse(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return json;
  }
}

@Injectable()
export class TasksServiceBase {
  constructor(
    @Inject(AuthorizationService) protected readonly authz: AuthorizationService,
    @Inject(AiGatewayService) protected readonly ai: AiGatewayService,
  ) {}

  protected async loadForRead(userId: string, taskId: string) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { verifications: { select: { result: true } } },
    });
    if (!task) throw new NotFoundException("Task not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, task.projectId);
    return { task: task as unknown as TaskRow, role, project };
  }

  protected async loadForWrite(userId: string, taskId: string) {
    const loaded = await this.loadForRead(userId, taskId);
    this.authz.assertRole(loaded.role, "member", "modify tasks");
    return loaded;
  }

  /** 3.10.7: per-project workflow config, lazily seeded with defaults. */
  protected async ensureWorkflow(projectId: string): Promise<TaskWorkflowConfig> {
    let row = await prisma.taskWorkflow.findUnique({ where: { projectId } });
    if (!row) {
      row = await prisma.taskWorkflow.create({
        data: {
          projectId,
          statesJson: JSON.stringify(DEFAULT_TASK_WORKFLOW.states),
          transitionsJson: JSON.stringify(DEFAULT_TASK_WORKFLOW.transitions),
        },
      });
    }
    try {
      const parsed = JSON.parse(row.transitionsJson) as TaskWorkflowConfig["transitions"];
      const states = JSON.parse(row.statesJson) as TaskStatus[];
      return {
        states: states.length ? states : [...DEFAULT_TASK_WORKFLOW.states],
        initialState: "BACKLOG",
        transitions: parsed,
      };
    } catch {
      return { ...DEFAULT_TASK_WORKFLOW, states: [...DEFAULT_TASK_WORKFLOW.states] };
    }
  }

  async getWorkflow(userId: string, projectId: string): Promise<TaskWorkflowConfig> {
    await this.authz.assertProjectAccess(userId, projectId);
    return this.ensureWorkflow(projectId);
  }

  async updateWorkflow(
    userId: string,
    projectId: string,
    rawInput: UpdateWorkflowRequest,
  ): Promise<TaskWorkflowConfig> {
    const input = updateWorkflowRequestSchema.parse(rawInput);
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "configure the task workflow");
    const current = await this.ensureWorkflow(projectId);
    const next: TaskWorkflowConfig = {
      states: input.states ?? current.states,
      initialState: current.initialState,
      transitions: input.transitions
        ? { ...current.transitions, ...input.transitions }
        : current.transitions,
    };
    await prisma.taskWorkflow.update({
      where: { projectId },
      data: {
        statesJson: JSON.stringify(next.states),
        transitionsJson: JSON.stringify(next.transitions),
      },
    });
    return next;
  }

  protected async loadHierarchy(projectId: string) {
    const rows = await prisma.task.findMany({
      where: { projectId },
      select: { id: true, kind: true, parentId: true, status: true },
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind as HierarchyTaskKind,
      parentId: r.parentId,
      status: r.status as HierarchyTaskStatus,
    }));
  }

  protected async recordActivity(
    taskId: string,
    actorId: string,
    action: string,
    before: unknown,
    after: unknown,
  ): Promise<void> {
    await prisma.taskActivity.create({
      data: {
        taskId,
        actorId,
        action,
        beforeJson: before == null ? null : JSON.stringify(before),
        afterJson: after == null ? null : JSON.stringify(after),
      },
    });
  }

  async notifyUsers(
    workspaceId: string,
    projectId: string,
    recipients: string[],
    kind: NotificationKind,
    title: string,
    body: string | null,
    entityKind: string,
    entityId: string,
    actorId?: string,
  ): Promise<void> {
    const targets = [...new Set(recipients)].filter((u) => u !== "" && u !== actorId);
    if (targets.length === 0) return;
    const prefRows = await prisma.notificationPreference.findMany({
      where: { userId: { in: targets }, scope: { in: ["", projectId] } },
    });
    const byUser = new Map<string, NotificationPrefs>();
    for (const row of prefRows.sort((a, b) => a.scope.localeCompare(b.scope))) {
      const existing = byUser.get(row.userId) ?? {};
      const parsed = safeParse(row.prefsJson) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "boolean") existing[k as NotificationKind] = v;
        }
      }
      byUser.set(row.userId, existing);
    }
    const data = targets
      .filter((u) => shouldNotify(byUser.get(u) ?? null, kind))
      .map((userId) => ({
        userId,
        projectId,
        workspaceId,
        kind,
        title,
        body,
        entityKind,
        entityId,
      }));
    if (data.length > 0) {
      await prisma.notification.createMany({ data });
    }
  }
}
