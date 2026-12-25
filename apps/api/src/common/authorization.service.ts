import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  collaborationRoleForWorkspaceRole,
  collaborationRoleRank,
  roleHasPermission,
  type CollaborationPermission,
  type CollaborationRole,
  type WorkspaceRole,
} from "@onesource/shared";

/**
 * Phase 2.1.3: centralized authorization. Deny by default.
 * Unknown role strings are treated as no access.
 * Non-members get 404 so workspace/project existence stays hidden.
 * Members with the wrong role get 403.
 */
@Injectable()
export class AuthorizationService {
  roleRank(role: string): number {
    switch (role) {
      case "owner":
        return 4;
      case "admin":
        return 3;
      case "member":
        return 2;
      case "viewer":
        return 1;
      default:
        return 0;
    }
  }

  /** Returns the caller's role or 404. */
  async assertWorkspaceAccess(userId: string, workspaceId: string): Promise<WorkspaceRole> {
    const membership = await prisma.membership.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
    });
    if (!membership || this.roleRank(membership.role) === 0) {
      throw new NotFoundException("Workspace not found");
    }
    return membership.role as WorkspaceRole;
  }

  /** Throws 403 when the role is below the minimum. */
  assertRole(role: string, minimum: WorkspaceRole, action: string): void {
    if (this.roleRank(role) < this.roleRank(minimum)) {
      throw new ForbiddenException(`You do not have permission to ${action}`);
    }
  }

  /**
   * Project access goes through its workspace: one boundary for every future feature.
   * Returns project + caller role, or 404 for non-members and missing projects.
   */
  async assertProjectAccess(userId: string, projectId: string) {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException("Project not found");
    }
    const role = await this.assertWorkspaceAccess(userId, project.workspaceId);
    return { project, role };
  }

  /** Artifact create/modify gate for later stages: member role or better. */
  async assertArtifactWrite(userId: string, workspaceId: string): Promise<WorkspaceRole> {
    const role = await this.assertWorkspaceAccess(userId, workspaceId);
    this.assertRole(role, "member", "create or modify artifacts");
    return role;
  }

  /** Phase 2.2: entity access goes through its workspace. Returns role or 404. */
  async assertEntityAccess(userId: string, entity: { workspaceId: string }) {
    const role = await this.assertWorkspaceAccess(userId, entity.workspaceId);
    return role;
  }

  /** Stage 3.15.3: effective collaboration role for a workspace member.
   * Raises the workspace-mapped role with any ACTIVE team membership
   * (max by rank) when a teamId is supplied. Deny-by-default: unknown
   * roles map to guest (read-only floor is enforced per permission). */
  async effectiveCollaborationRole(
    userId: string,
    workspaceId: string,
    teamId?: string,
  ): Promise<CollaborationRole> {
    const workspaceRole = await this.assertWorkspaceAccess(userId, workspaceId);
    let effective = collaborationRoleForWorkspaceRole(workspaceRole);
    if (teamId) {
      const teamMembership = await prisma.teamMembership.findUnique({
        where: { userId_teamId: { userId, teamId } },
      });
      if (teamMembership && teamMembership.status === "ACTIVE") {
        const teamRole = teamMembership.role as CollaborationRole;
        if (collaborationRoleRank(teamRole) > collaborationRoleRank(effective)) {
          effective = teamRole;
        }
      }
    }
    return effective;
  }

  /** Synchronous catalog check against an already-resolved role. */
  hasPermission(role: CollaborationRole, permission: CollaborationPermission): boolean {
    return roleHasPermission(role, permission);
  }

  /**
   * Stage 3.15.3: deny-by-default permission gate. Non-members get 404
   * (existence hidden); members lacking the permission get 403.
   * Permission *changes* are audited by the mutating services
   * (team.member_*, invitation.*); denials are not logged (noise).
   */
  async assertPermission(
    userId: string,
    workspaceId: string,
    permission: CollaborationPermission,
    action: string,
    teamId?: string,
  ): Promise<CollaborationRole> {
    const role = await this.effectiveCollaborationRole(userId, workspaceId, teamId);
    if (!roleHasPermission(role, permission)) {
      throw new ForbiddenException(`You do not have permission to ${action}`);
    }
    return role;
  }

  /** Project-scoped permission gate: access resolves through the workspace. */
  async assertProjectPermission(
    userId: string,
    projectId: string,
    permission: CollaborationPermission,
    action: string,
  ): Promise<{ role: CollaborationRole; workspaceId: string }> {
    const { project } = await this.assertProjectAccess(userId, projectId);
    const role = await this.assertPermission(userId, project.workspaceId, permission, action);
    return { role, workspaceId: project.workspaceId };
  }
}
