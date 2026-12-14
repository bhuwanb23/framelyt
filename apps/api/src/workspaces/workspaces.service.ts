import { Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { WorkspaceDto } from "@onesource/shared";

/**
 * Phase 1.7.5: workspace isolation.
 * Every read/write goes through Membership. A workspace id alone never grants access,
 * so changing an id in the URL cannot reach another user's workspace (1.7 gate).
 */
@Injectable()
export class WorkspacesService {
  async listForUser(userId: string): Promise<WorkspaceDto[]> {
    const memberships = await prisma.membership.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      role: m.role as WorkspaceDto["role"],
      createdAt: m.workspace.createdAt.toISOString(),
      updatedAt: m.workspace.updatedAt.toISOString(),
    }));
  }

  async createForUser(userId: string, name: string): Promise<WorkspaceDto> {
    const workspace = await prisma.workspace.create({
      data: {
        name,
        memberships: { create: { userId, role: "owner" } },
      },
      include: { memberships: { where: { userId } } },
    });
    const role = workspace.memberships[0]?.role ?? "owner";
    return {
      id: workspace.id,
      name: workspace.name,
      role: role as WorkspaceDto["role"],
      createdAt: workspace.createdAt.toISOString(),
      updatedAt: workspace.updatedAt.toISOString(),
    };
  }

  /** Returns the caller's role, or throws 404. 404 (not 403) hides whether the workspace exists. */
  async assertMember(userId: string, workspaceId: string): Promise<string> {
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
    });
    if (!membership) {
      throw new NotFoundException("Workspace not found");
    }
    return membership.role;
  }
}
