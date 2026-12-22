import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  createFromArtifactRequestSchema,
  createTaskRequestSchema,
  findTaskTemplate,
  normalizeTaskTitle,
  taskSourceLinkSchema,
  transitionTaskRequestSchema,
  updateTaskRequestSchema,
  type CreateFromArtifactRequest,
  type CreateTaskRequest,
  type TaskActivityDto,
  type TaskCommentDto,
  type TaskDto,
  type TaskSourceLink,
  type TransitionTaskRequest,
  type UpdateTaskRequest,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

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
    acceptanceCriteria: parseStringArray(row.acceptanceCriteriaJson),
    sourceLinks: parseSourceLinks(row.sourceLinksJson),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    verified: (row.verifications ?? []).some((v) => v.result === "PASSED"),
    version: row.version,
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
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "task",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class TasksService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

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

    if (input.parentId) {
      const parent = await prisma.task.findUnique({ where: { id: input.parentId } });
      if (!parent || parent.projectId !== projectId) {
        throw new BadRequestException("Parent task not found in this project");
      }
    }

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
    if (input.parentId) {
      const parent = await prisma.task.findUnique({ where: { id: input.parentId } });
      if (!parent || parent.projectId !== task.projectId) {
        throw new BadRequestException("Parent task not found in this project");
      }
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
    if (!links.some((l) => l.kind === link.kind && l.id === link.id)) links.push(link);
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
}

function safeParse(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return json;
  }
}
