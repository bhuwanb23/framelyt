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

type TaskRow = {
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

function parseStringArray(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseSourceLinks(json: string): TaskSourceLink[] {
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

function toDto(row: TaskRow): TaskDto {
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

type SprintRow = {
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

function toSprintDto(row: SprintRow): SprintDto {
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

async function writeAudit(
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

@Injectable()
export class TasksService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(AiGatewayService) private readonly ai: AiGatewayService,
  ) {}

  private async loadForRead(userId: string, taskId: string) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { verifications: { select: { result: true } } },
    });
    if (!task) throw new NotFoundException("Task not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, task.projectId);
    return { task: task as unknown as TaskRow, role, project };
  }

  private async loadForWrite(userId: string, taskId: string) {
    const loaded = await this.loadForRead(userId, taskId);
    this.authz.assertRole(loaded.role, "member", "modify tasks");
    return loaded;
  }

  /** 3.10.7: per-project workflow config, lazily seeded with defaults. */
  private async ensureWorkflow(projectId: string): Promise<TaskWorkflowConfig> {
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

  private async loadHierarchy(projectId: string) {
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

  private async recordActivity(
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

  async createTask(
    userId: string,
    projectId: string,
    rawInput: CreateTaskRequest,
  ): Promise<TaskDto> {
    const input = createTaskRequestSchema.parse(rawInput);
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create tasks");

    // 3.10.6: kind/parent rules + depth (Epic → Task → Subtask).
    const hierarchyError = validateHierarchyMove(
      await this.loadHierarchy(projectId),
      undefined,
      input.kind,
      input.parentId ?? null,
    );
    if (hierarchyError) throw new BadRequestException(hierarchyError);

    // 3.10.4: template fills type/criteria/estimate when not overridden.
    const tpl = findTaskTemplate(input.template);
    const effType = tpl ? tpl.type : input.type;
    const effCriteria =
      input.acceptanceCriteria && input.acceptanceCriteria.length > 0
        ? input.acceptanceCriteria
        : (tpl?.acceptanceCriteria ?? []);
    const effEstimate = input.estimate ?? tpl?.estimate;

    // 3.10.4: duplicate guard — same normalized title + same source link on an
    // open task means capture would create a silent duplicate. Warn (409).
    if (input.sourceLinks && input.sourceLinks.length > 0) {
      const dup = await this.findDuplicate(projectId, input.title, input.sourceLinks);
      if (dup) {
        throw new ConflictException(`Duplicate open task ${dup} already exists for this source`);
      }
    }

    // 3.10.13: sprint assignment must reference a sprint in this project.
    if (input.sprintId) {
      const sprint = await prisma.sprint.findFirst({
        where: { id: input.sprintId, projectId },
        select: { id: true },
      });
      if (!sprint) throw new BadRequestException("Sprint not found in this project");
    }

    const created = await prisma.$transaction(async (tx) => {
      const updated = await tx.project.update({
        where: { id: projectId },
        data: { taskKeyCounter: { increment: 1 } },
        select: { taskKeyCounter: true },
      });
      const key = `TASK-${String(updated.taskKeyCounter).padStart(3, "0")}`;
      const task = await tx.task.create({
        data: {
          key,
          projectId,
          workspaceId: project.workspaceId,
          kind: input.kind,
          title: input.title,
          description: input.description ?? null,
          type: effType,
          status: input.status ?? "BACKLOG",
          priority: input.priority,
          parentId: input.parentId ?? null,
          assigneeId: input.assigneeId ?? null,
          estimateValue: effEstimate?.value ?? null,
          estimateUnit: effEstimate?.unit ?? "HOURS",
          estimateUncertain: effEstimate?.uncertain ?? false,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          startDate: input.startDate ? new Date(input.startDate) : null,
          sprintId: input.sprintId ?? null,
          acceptanceCriteriaJson: JSON.stringify(effCriteria),
          sourceLinksJson: JSON.stringify(input.sourceLinks ?? []),
        },
        include: { verifications: { select: { result: true } } },
      });
      if (effEstimate?.value != null) {
        await tx.taskEstimate.create({
          data: {
            taskId: task.id,
            value: effEstimate.value,
            unit: effEstimate.unit,
            uncertain: effEstimate.uncertain,
            createdById: userId,
          },
        });
      }
      if (input.assigneeId) {
        await tx.taskAssignment.create({
          data: { taskId: task.id, userId: input.assigneeId, assignedById: userId },
        });
      }
      await tx.taskActivity.create({
        data: {
          taskId: task.id,
          actorId: userId,
          action: "task.created",
          afterJson: JSON.stringify({ key, kind: input.kind, status: task.status }),
        },
      });
      return task;
    });
    await writeAudit(userId, "task.created", created.id, project.workspaceId, {
      key: created.key,
      projectId,
    });
    return toDto(created as unknown as TaskRow);
  }

  /** 3.10.4: open task with same normalized title + overlapping source link. */
  async findDuplicate(
    projectId: string,
    title: string,
    links: TaskSourceLink[],
  ): Promise<string | null> {
    const wanted = normalizeTaskTitle(title);
    const rows = await prisma.task.findMany({
      where: {
        projectId,
        archivedAt: null,
        status: { notIn: ["DONE", "CANCELLED"] },
      },
      select: { key: true, title: true, sourceLinksJson: true },
    });
    for (const row of rows) {
      if (normalizeTaskTitle(row.title) !== wanted) continue;
      const existing = parseSourceLinks(row.sourceLinksJson);
      if (existing.some((l) => links.some((n) => n.kind === l.kind && n.id === l.id))) {
        return row.key;
      }
    }
    return null;
  }

  /** 3.10.4: validate a capture source exists in this project; derive a title. */
  private async resolveSource(
    projectId: string,
    kind: Exclude<TaskSourceLink["kind"], "MANUAL">,
    sourceId: string,
  ): Promise<{ title: string }> {
    const notFound = () => new BadRequestException("Source artifact not found in this project");
    switch (kind) {
      case "REQUIREMENT":
      case "DECISION":
      case "PRODUCT_ENTITY": {
        const entity = await prisma.productEntity.findUnique({ where: { id: sourceId } });
        if (!entity || entity.projectId !== projectId) throw notFound();
        if (kind === "REQUIREMENT" && entity.type !== "REQUIREMENT") throw notFound();
        if (kind === "DECISION" && entity.type !== "DECISION") throw notFound();
        return { title: entity.title };
      }
      case "PRD": {
        const doc = await prisma.document.findUnique({
          where: { id: sourceId },
          include: { artifact: { select: { title: true, projectId: true } } },
        });
        if (!doc || doc.documentType !== "PRD" || doc.artifact.projectId !== projectId)
          throw notFound();
        return { title: doc.artifact.title };
      }
      case "DOCUMENT": {
        const artifact = await prisma.artifact.findUnique({ where: { id: sourceId } });
        if (!artifact || artifact.projectId !== projectId) throw notFound();
        return { title: artifact.title };
      }
      case "RESEARCH_FINDING": {
        const finding = await prisma.researchFinding.findUnique({
          where: { id: sourceId },
          include: { session: { select: { projectId: true } } },
        });
        if (!finding || finding.session.projectId !== projectId) throw notFound();
        return { title: finding.statement.slice(0, 500) };
      }
      case "CONVERSATION": {
        const convo = await prisma.chatConversation.findUnique({ where: { id: sourceId } });
        if (!convo || convo.projectId !== projectId) throw notFound();
        return { title: convo.title };
      }
      case "CANVAS_ELEMENT": {
        const canvas = await prisma.canvas.findUnique({
          where: { id: sourceId },
          include: { artifact: { select: { title: true, projectId: true } } },
        });
        if (!canvas || canvas.artifact.projectId !== projectId) throw notFound();
        return { title: canvas.artifact.title };
      }
      case "MILESTONE":
      case "ROADMAP_ITEM": {
        // 3.10.18: brain entities of the same kinds (ProductEntity.type).
        const entity = await prisma.productEntity.findUnique({ where: { id: sourceId } });
        if (!entity || entity.projectId !== projectId) throw notFound();
        if (entity.type !== kind) throw notFound();
        return { title: entity.title };
      }
    }
  }

  /** 3.10.4: create a task from an existing artifact with a navigable link. */
  async createFromArtifact(
    userId: string,
    projectId: string,
    rawInput: CreateFromArtifactRequest,
  ): Promise<TaskDto> {
    const input = createFromArtifactRequestSchema.parse(rawInput);
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create tasks from artifacts");
    const source = await this.resolveSource(projectId, input.sourceKind, input.sourceId);
    const tpl = findTaskTemplate(input.template);
    return this.createTask(userId, projectId, {
      title: input.title ?? source.title,
      kind: "TASK",
      type: tpl?.type ?? "FEATURE_IMPLEMENTATION",
      priority: input.priority ?? "MEDIUM",
      parentId: input.parentId,
      template: input.template,
      sourceLinks: [{ kind: input.sourceKind, id: input.sourceId, label: source.title }],
    });
  }

  /** 3.10.5: preview-first AI decomposition. Persists NOTHING. */
  async decomposePreview(
    userId: string,
    projectId: string,
    rawInput: DecomposePreviewRequest,
  ): Promise<{
    proposals: TaskDecompositionProposal[];
    assumptions: string[];
    sourceLink: TaskSourceLink | null;
  }> {
    const input = decomposePreviewRequestSchema.parse(rawInput);
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "decompose requirements");
    if (!input.requirementText && !input.sourceId) {
      throw new BadRequestException("Provide requirementText or a sourceId to decompose");
    }

    let sourceLink: TaskSourceLink | null = null;
    let text = input.requirementText ?? "";
    if (input.sourceId) {
      const kind = (input.sourceKind ?? "REQUIREMENT") as Exclude<TaskSourceLink["kind"], "MANUAL">;
      const source = await this.resolveSource(projectId, kind, input.sourceId);
      sourceLink = { kind, id: input.sourceId, label: source.title };
      if (!text) text = source.title;
    }

    const result = await this.ai.generateStructured({
      maxTokens: 4000,
      messages: [
        {
          role: "user" as const,
          content: [
            TASK_DECOMPOSITION_MARKER,
            `Requirement:\n${text}`,
            input.title ? `\nTitle:\n${input.title}` : "",
            `Required JSON shape: {"tasks":[{"title":"string","type":"FEATURE_IMPLEMENTATION|BUG_FIX|RESEARCH|DESIGN|TESTING|DOCUMENTATION","required":true,"estimateValue":8,"estimateUnit":"HOURS","estimateUncertain":false,"acceptanceCriteria":["string"]}]}`,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
    });

    const openRows = await prisma.task.findMany({
      where: { projectId, archivedAt: null, status: { notIn: ["DONE", "CANCELLED"] } },
      select: { key: true, title: true, sourceLinksJson: true },
    });
    const validated = validateTaskDecomposition(result.data, {
      sourceLink: sourceLink ?? undefined,
      existingOpen: openRows.map((r) => ({
        key: r.key,
        title: r.title,
        sourceLinks: parseSourceLinks(r.sourceLinksJson),
      })),
    });
    return { ...validated, sourceLink };
  }

  /** 3.10.5: confirm the accepted subset — server re-validates, skips duplicates. */
  async decomposeConfirm(
    userId: string,
    projectId: string,
    rawInput: DecomposeConfirmRequest,
  ): Promise<{ created: TaskDto[]; skippedDuplicates: string[] }> {
    const input = decomposeConfirmRequestSchema.parse(rawInput);
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create decomposed tasks");
    const created: TaskDto[] = [];
    const skippedDuplicates: string[] = [];
    for (const p of input.proposals) {
      if (p.sourceLinks && p.sourceLinks.length > 0) {
        const dup = await this.findDuplicate(projectId, p.title, p.sourceLinks);
        if (dup) {
          skippedDuplicates.push(p.title);
          continue;
        }
      }
      try {
        created.push(
          await this.createTask(userId, projectId, {
            title: p.title,
            kind: "TASK",
            type: p.type,
            priority: "MEDIUM",
            estimate: p.estimate,
            acceptanceCriteria: p.acceptanceCriteria,
            sourceLinks: p.sourceLinks,
          }),
        );
      } catch (err) {
        if (err instanceof ConflictException) skippedDuplicates.push(p.title);
        else throw err;
      }
    }
    return { created, skippedDuplicates };
  }

  /** 3.10.6: atomic bulk reparent — every move validated before any write. */
  async bulkMove(userId: string, projectId: string, rawInput: BulkMoveRequest): Promise<TaskDto[]> {
    const input = bulkMoveRequestSchema.parse(rawInput);
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "move tasks");

    const simulated = [...(await this.loadHierarchy(projectId))];
    for (const move of input.moves) {
      const target = simulated.find((t) => t.id === move.taskId);
      if (!target) throw new BadRequestException(`Task ${move.taskId} not found in this project`);
      const err = validateHierarchyMove(simulated, move.taskId, target.kind, move.parentId);
      if (err) throw new BadRequestException(err);
      target.parentId = move.parentId;
    }

    const updated: TaskDto[] = [];
    await prisma.$transaction(async (tx) => {
      for (const move of input.moves) {
        const row = await tx.task.update({
          where: { id: move.taskId },
          data: { parentId: move.parentId, version: { increment: 1 } },
          include: { verifications: { select: { result: true } } },
        });
        await tx.taskActivity.create({
          data: {
            taskId: move.taskId,
            actorId: userId,
            action: "task.updated",
            afterJson: JSON.stringify({ movedToParentId: move.parentId }),
          },
        });
        updated.push(toDto(row as unknown as TaskRow));
      }
    });
    for (const t of updated)
      await writeAudit(userId, "task.updated", t.id, project.workspaceId, { bulkMove: true });
    return updated;
  }

  /** 3.10.6/3.10.12: persist sibling/backlog order via priorityRank. */
  async reorderTasks(
    userId: string,
    projectId: string,
    rawInput: ReorderBacklogRequest,
  ): Promise<TaskDto[]> {
    const input = reorderBacklogRequestSchema.parse(rawInput);
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "reorder tasks");
    const rows = await prisma.task.findMany({
      where: { id: { in: input.orderedIds }, projectId },
      select: { id: true },
    });
    if (rows.length !== new Set(input.orderedIds).size) {
      throw new BadRequestException("Some tasks were not found in this project");
    }
    await prisma.$transaction(async (tx) => {
      for (const [index, id] of input.orderedIds.entries()) {
        await tx.task.update({ where: { id }, data: { priorityRank: index } });
      }
    });
    const reordered = await this.listTasks(userId, projectId);
    const wanted = new Set(input.orderedIds);
    return reordered.filter((t) => wanted.has(t.id));
  }

  async listTasks(
    userId: string,
    projectId: string,
    filters: { status?: string; kind?: string; archived?: string; parentId?: string } = {},
  ): Promise<TaskDto[]> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.task.findMany({
      where: {
        projectId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.kind ? { kind: filters.kind } : {}),
        ...(filters.parentId ? { parentId: filters.parentId } : {}),
        ...(filters.archived === "true"
          ? { archivedAt: { not: null } }
          : filters.archived === "false"
            ? { archivedAt: null }
            : {}),
      },
      include: { verifications: { select: { result: true } } },
      orderBy: [{ priorityRank: "asc" }, { createdAt: "asc" }],
    });
    void project;
    return rows.map((r) => toDto(r as unknown as TaskRow));
  }

  async getTask(userId: string, taskId: string): Promise<TaskDto> {
    const { task } = await this.loadForRead(userId, taskId);
    return toDto(task);
  }

  async updateTask(userId: string, taskId: string, rawInput: UpdateTaskRequest): Promise<TaskDto> {
    const input = updateTaskRequestSchema.parse(rawInput);
    const { task, project } = await this.loadForWrite(userId, taskId);
    if (input.version !== task.version) {
      throw new ConflictException("Task was modified by someone else; reload and retry");
    }
    // 3.10.7: status changes via PATCH obey the same lifecycle gate.
    if (input.status && input.status !== task.status) {
      const workflow = await this.ensureWorkflow(task.projectId);
      const gate = checkTransitionGate(
        workflow,
        {
          status: task.status as LifecycleTaskStatus,
          acceptanceCriteria:
            input.acceptanceCriteria ?? parseStringArray(task.acceptanceCriteriaJson),
          estimateValue: input.estimate?.value ?? task.estimateValue,
        },
        input.status,
        {},
      );
      if (!gate.ok) throw new BadRequestException(gate.error);
    }
    // 3.10.6: validate merged kind/parent (covers reparent + kind changes).
    const effKind = input.kind ?? (task.kind as HierarchyTaskKind);
    const effParent = input.parentId !== undefined ? input.parentId : task.parentId;
    const moveError = validateHierarchyMove(
      await this.loadHierarchy(task.projectId),
      taskId,
      effKind,
      effParent,
    );
    if (moveError) throw new BadRequestException(moveError);
    // 3.10.13: sprint assignment must reference a sprint in this project.
    if (input.sprintId) {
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
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.kind !== undefined) data.kind = input.kind;
    if (input.type !== undefined) data.type = input.type;
    if (input.priority !== undefined) data.priority = input.priority;
    if (input.status !== undefined) data.status = input.status;
    if (input.parentId !== undefined) data.parentId = input.parentId;
    if (input.assigneeId !== undefined) data.assigneeId = input.assigneeId;
    if (input.estimate !== undefined) {
      data.estimateValue = input.estimate.value ?? null;
      data.estimateUnit = input.estimate.unit;
      data.estimateUncertain = input.estimate.uncertain;
    }
    if (input.dueDate !== undefined) data.dueDate = new Date(input.dueDate);
    if (input.clearDueDate) data.dueDate = null;
    if (input.startDate !== undefined) data.startDate = new Date(input.startDate);
    if (input.clearStartDate) data.startDate = null;
    if (input.sprintId !== undefined) data.sprintId = input.sprintId;
    if (input.acceptanceCriteria !== undefined) {
      data.acceptanceCriteriaJson = JSON.stringify(input.acceptanceCriteria);
    }
    if (input.sourceLinks !== undefined) {
      data.sourceLinksJson = JSON.stringify(input.sourceLinks);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.task.update({
        where: { id: taskId },
        data,
        include: { verifications: { select: { result: true } } },
      });
      if (input.estimate?.value != null) {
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
      if (input.assigneeId && input.assigneeId !== task.assigneeId) {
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
          afterJson: JSON.stringify({ version: row.version }),
        },
      });
      return row;
    });
    if (input.assigneeId && input.assigneeId !== task.assigneeId) {
      await writeAudit(userId, "task.assigned", taskId, project.workspaceId, {
        assigneeId: input.assigneeId,
      });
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

  private toDependencyDto(row: {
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

  private async loadCapacityInputs(projectId: string, workspaceId: string) {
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
      body: r.body,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async addComment(userId: string, taskId: string, body: string): Promise<TaskCommentDto> {
    const { project } = await this.loadForWrite(userId, taskId);
    const text = body.trim();
    if (!text) throw new BadRequestException("Comment body is required");
    const row = await prisma.taskComment.create({
      data: { taskId, authorId: userId, body: text },
    });
    await this.recordActivity(taskId, userId, "task.commented", null, { commentId: row.id });
    await writeAudit(userId, "task.commented", taskId, project.workspaceId, {});
    return {
      id: row.id,
      taskId: row.taskId,
      authorId: row.authorId,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
    };
  }

  // --- Sprints (3.10.13: optional iterative delivery) ----------------------

  private async loadSprint(projectId: string, sprintId: string): Promise<SprintRow> {
    const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId } });
    if (!sprint) throw new NotFoundException("Sprint not found");
    return sprint as unknown as SprintRow;
  }

  private sprintSummaryFor(sprint: SprintRow, tasks: SprintSummaryTaskInput[]): SprintSummaryDto {
    return { sprint: toSprintDto(sprint), ...computeSprintSummary(tasks) };
  }

  private async sprintSummary(sprint: SprintRow): Promise<SprintSummaryDto> {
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

  private async finishSprint(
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

  private async loadImpactTasks(projectId: string) {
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

  private toImpactDto(row: {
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

  private async loadImpact(projectId: string, impactId: string) {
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

function safeParse(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return json;
  }
}
