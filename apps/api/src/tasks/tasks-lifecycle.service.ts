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
import {
  TaskRow,
  TasksServiceBase,
  parseSourceLinks,
  toDto,
  writeAudit,
} from "./tasks.service-base.js";
import { processMentions } from "../collaboration/mentions.service.js";
export class TasksLifecycleService extends TasksServiceBase {
  constructor(
    @Inject(AuthorizationService) authz: AuthorizationService,
    @Inject(AiGatewayService) ai: AiGatewayService,
  ) {
    super(authz, ai);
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
    // Stage 3.15.12: @userId tokens in title/description → mentions.
    try {
      await processMentions({
        authorId: userId,
        workspaceId: project.workspaceId,
        projectId,
        text: `${created.title} ${created.description ?? ""}`,
        taskId: created.id,
        notifyTitle: `You were mentioned on ${created.key}`,
      });
    } catch {
      // Mention fan-out is best-effort; the task already committed.
    }
    if (created.assigneeId && created.assigneeId !== userId) {
      await this.notifyUsers(
        project.workspaceId,
        projectId,
        [created.assigneeId],
        "task.assigned",
        `Assigned: ${created.key}`,
        created.title,
        "task",
        created.id,
        userId,
      );
    }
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
  protected async resolveSource(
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
    void project;
    // 3.10.23 perf: at 10k tasks Prisma's findMany hydration (~525ms) busts the
    // 500ms list budget; a parameterized raw SELECT measured ~312ms. Verified
    // flags come from one light side-query instead of a nested include.
    const conditions: string[] = ['"projectId" = ?'];
    const params: string[] = [projectId];
    if (filters.status) {
      conditions.push('"status" = ?');
      params.push(filters.status);
    }
    if (filters.kind) {
      conditions.push('"kind" = ?');
      params.push(filters.kind);
    }
    if (filters.parentId) {
      conditions.push('"parentId" = ?');
      params.push(filters.parentId);
    }
    if (filters.archived === "true") conditions.push('"archivedAt" IS NOT NULL');
    else if (filters.archived === "false") conditions.push('"archivedAt" IS NULL');
    const sql = `SELECT "id", "key", "projectId", "workspaceId", "kind", "title", "description",
      "type", "status", "priority", "priorityRank", "parentId", "assigneeId", "estimateValue",
      "estimateUnit", "estimateUncertain", "startDate", "dueDate", "sprintId",
      "acceptanceCriteriaJson", "sourceLinksJson", "archivedAt", "version", "createdAt", "updatedAt"
      FROM "tasks" WHERE ${conditions.join(" AND ")}
      ORDER BY "priorityRank" ASC, "createdAt" ASC`;
    const [rawRows, passedRows] = await Promise.all([
      prisma.$queryRawUnsafe<TaskRow[]>(sql, ...params),
      prisma.taskVerification.findMany({
        where: { result: "PASSED", task: { projectId } },
        select: { taskId: true },
      }),
    ]);
    const passedIds = new Set(passedRows.map((r) => r.taskId));
    const asDate = (v: unknown): Date | null =>
      v === null || v === undefined ? null : v instanceof Date ? v : new Date(String(v));
    return rawRows.map((r) => {
      const row = r as unknown as Record<string, unknown>;
      const taskRow: TaskRow = {
        id: String(row.id),
        key: String(row.key),
        projectId: String(row.projectId),
        workspaceId: String(row.workspaceId),
        kind: String(row.kind),
        title: String(row.title),
        description:
          row.description === null || row.description === undefined
            ? null
            : String(row.description),
        type: String(row.type),
        status: String(row.status),
        priority: String(row.priority),
        priorityRank: Number(row.priorityRank),
        parentId: row.parentId === null || row.parentId === undefined ? null : String(row.parentId),
        assigneeId:
          row.assigneeId === null || row.assigneeId === undefined ? null : String(row.assigneeId),
        estimateValue:
          row.estimateValue === null || row.estimateValue === undefined
            ? null
            : Number(row.estimateValue),
        estimateUnit: String(row.estimateUnit),
        estimateUncertain: Boolean(row.estimateUncertain),
        dueDate: asDate(row.dueDate),
        startDate: asDate(row.startDate),
        sprintId: row.sprintId === null || row.sprintId === undefined ? null : String(row.sprintId),
        acceptanceCriteriaJson: String(row.acceptanceCriteriaJson ?? "[]"),
        sourceLinksJson: String(row.sourceLinksJson ?? "[]"),
        archivedAt: asDate(row.archivedAt),
        version: Number(row.version),
        createdAt: asDate(row.createdAt) as Date,
        updatedAt: asDate(row.updatedAt) as Date,
        verifications: passedIds.has(String(row.id)) ? [{ result: "PASSED" }] : [],
      };
      return toDto(taskRow);
    });
  }
}
