import { Injectable, Inject } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { ProjectDto } from "@onesource/shared";
import { WorkspacesService } from "../workspaces/workspaces.service";

/** Phase 1.5 gate surface: the API reads projects, always behind the membership check (1.7.5). */
@Injectable()
export class ProjectsService {
  constructor(@Inject(WorkspacesService) private readonly workspaces: WorkspacesService) {}

  async listForWorkspace(userId: string, workspaceId: string): Promise<ProjectDto[]> {
    await this.workspaces.assertMember(userId, workspaceId);
    const projects = await prisma.project.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
    });
    return projects.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      workspaceId: p.workspaceId,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  async createForWorkspace(
    userId: string,
    workspaceId: string,
    input: { name: string; description?: string },
  ): Promise<ProjectDto> {
    await this.workspaces.assertMember(userId, workspaceId);
    const project = await prisma.project.create({
      data: { name: input.name, description: input.description ?? null, workspaceId },
    });
    return {
      id: project.id,
      name: project.name,
      description: project.description,
      workspaceId: project.workspaceId,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };
  }
}
