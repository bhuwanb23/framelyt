import { ConflictException, Inject, Injectable, BadRequestException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { ProjectDto, ProjectStatus, UpdateProjectInput } from "@onesource/shared";
import { WorkspacesService } from "../workspaces/workspaces.service";
import { AuthorizationService } from "../common/authorization.service";

function toDto(p: {
  id: string;
  name: string;
  description: string | null;
  status: string;
  ownerId: string;
  workspaceId: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ProjectDto {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    status: p.status as ProjectStatus,
    ownerId: p.ownerId,
    workspaceId: p.workspaceId,
    archivedAt: p.archivedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
): Promise<void> {
  // Stage 2 final check: link audit rows to the workspace for the read route.
  const projectRow = await prisma.project.findUnique({
    where: { id: entityId },
    select: { workspaceId: true },
  });
  await prisma.auditEvent.create({
    data: { actorId, action, entity, entityId, workspaceId: projectRow?.workspaceId },
  });
}

/**
 * Phase 2.1 project domain.
 * Status flow: DRAFT/ACTIVE/PAUSED move freely; ARCHIVED only via archive/restore endpoints.
 * Updates use optimistic concurrency (expectedUpdatedAt), mismatch returns 409.
 */
@Injectable()
export class ProjectsService {
  constructor(
    @Inject(WorkspacesService) private readonly workspaces: WorkspacesService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  async listForWorkspace(
    userId: string,
    workspaceId: string,
    opts: { includeArchived?: boolean } = {},
  ): Promise<ProjectDto[]> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    const projects = await prisma.project.findMany({
      where: {
        workspaceId,
        ...(opts.includeArchived ? {} : { status: { not: "ARCHIVED" } }),
      },
      orderBy: { createdAt: "asc" },
    });
    return projects.map(toDto);
  }

  async createForWorkspace(
    userId: string,
    workspaceId: string,
    input: { name: string; description?: string; status?: ProjectStatus },
  ): Promise<ProjectDto> {
    const role = await this.authz.assertWorkspaceAccess(userId, workspaceId);
    this.authz.assertRole(role, "member", "create projects");
    await this.workspaces.assertWorkspaceWritable(workspaceId);
    if (input.status === "ARCHIVED") {
      throw new BadRequestException(
        "New projects cannot start archived. Use DRAFT, ACTIVE, or PAUSED.",
      );
    }
    const project = await prisma.project.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        status: input.status ?? "DRAFT",
        ownerId: userId,
        workspaceId,
      },
    });
    await writeAudit(userId, "project.created", "project", project.id);
    return toDto(project);
  }

  async getForUser(userId: string, projectId: string): Promise<ProjectDto> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    return toDto(project);
  }

  async updateForUser(
    userId: string,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "update projects");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing.");
    }
    if (input.status === "ARCHIVED") {
      throw new BadRequestException("Use POST /projects/:id/archive to archive.");
    }
    const updated = await prisma.project.updateMany({
      where: { id: projectId, updatedAt: new Date(input.expectedUpdatedAt) },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    if (updated.count === 0) {
      throw new ConflictException("Project changed since you loaded it. Reload and try again.");
    }
    await writeAudit(userId, "project.updated", "project", projectId);
    return this.getForUser(userId, projectId);
  }

  async archiveForUser(userId: string, projectId: string): Promise<ProjectDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "archive projects");
    if (project.status === "ARCHIVED") {
      return toDto(project);
    }
    const updated = await prisma.project.update({
      where: { id: projectId },
      data: { status: "ARCHIVED", archivedAt: new Date() },
    });
    await writeAudit(userId, "project.archived", "project", projectId);
    return toDto(updated);
  }

  async restoreForUser(userId: string, projectId: string): Promise<ProjectDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "restore projects");
    if (project.status !== "ARCHIVED") {
      throw new BadRequestException("Only archived projects can be restored.");
    }
    const updated = await prisma.project.update({
      where: { id: projectId },
      data: { status: "ACTIVE", archivedAt: null },
    });
    await writeAudit(userId, "project.restored", "project", projectId);
    return toDto(updated);
  }
}
