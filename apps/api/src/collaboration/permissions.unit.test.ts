import { describe, expect, it } from "vitest";
import {
  collaborationRoleForWorkspaceRole,
  collaborationRoleRank,
  PERMISSION_CATALOG,
  permissionsForRole,
  roleHasPermission,
  type CollaborationPermission,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

// Stage 3.15.3: deny-by-default permission catalog (pure logic, no DB).
describe("Stage 3.15.3 permission catalog", () => {
  const all: CollaborationPermission[] = [...PERMISSION_CATALOG.owner];

  it("owner and admin hold every permission", () => {
    for (const p of all) {
      expect(roleHasPermission("owner", p)).toBe(true);
      expect(roleHasPermission("admin", p)).toBe(true);
    }
    expect(all).toHaveLength(14);
  });

  it("editor can create/edit/review and execute agents, nothing more", () => {
    expect(roleHasPermission("editor", "artifact.create")).toBe(true);
    expect(roleHasPermission("editor", "artifact.edit")).toBe(true);
    expect(roleHasPermission("editor", "artifact.review")).toBe(true);
    expect(roleHasPermission("editor", "agent.execute")).toBe(true);
    expect(roleHasPermission("editor", "artifact.approve")).toBe(false);
    expect(roleHasPermission("editor", "agent.approve")).toBe(false);
    expect(roleHasPermission("editor", "member.invite")).toBe(false);
    expect(roleHasPermission("editor", "member.remove")).toBe(false);
    expect(roleHasPermission("editor", "workspace.manage")).toBe(false);
    expect(roleHasPermission("editor", "share.create")).toBe(false);
  });

  it("reviewer is read + review only", () => {
    expect(permissionsForRole("reviewer")).toEqual([
      "workspace.read",
      "project.read",
      "artifact.read",
      "artifact.review",
    ]);
    expect(roleHasPermission("reviewer", "artifact.edit")).toBe(false);
  });

  it("viewer is read-only; guest has no workspace.read", () => {
    expect(roleHasPermission("viewer", "artifact.read")).toBe(true);
    expect(roleHasPermission("viewer", "artifact.create")).toBe(false);
    expect(roleHasPermission("guest", "artifact.read")).toBe(true);
    expect(roleHasPermission("guest", "workspace.read")).toBe(false);
    expect(roleHasPermission("guest", "artifact.edit")).toBe(false);
  });

  it("legacy workspace roles map onto the catalog", () => {
    expect(collaborationRoleForWorkspaceRole("owner")).toBe("owner");
    expect(collaborationRoleForWorkspaceRole("admin")).toBe("admin");
    expect(collaborationRoleForWorkspaceRole("member")).toBe("editor");
    expect(collaborationRoleForWorkspaceRole("viewer")).toBe("viewer");
    expect(collaborationRoleForWorkspaceRole("nonsense")).toBe("guest");
  });

  it("ranks order owner > admin > editor > reviewer > viewer > guest > unknown", () => {
    const ranks = ["owner", "admin", "editor", "reviewer", "viewer", "guest"].map((r) =>
      collaborationRoleRank(r as never),
    );
    expect(ranks).toEqual([5, 4, 3, 2, 1, 0]);
    expect(collaborationRoleRank("nonsense" as never)).toBe(-1);
  });

  it("AuthorizationService.hasPermission delegates to the catalog", () => {
    const authz = new AuthorizationService();
    expect(authz.hasPermission("owner", "member.remove")).toBe(true);
    expect(authz.hasPermission("editor", "member.remove")).toBe(false);
    expect(authz.hasPermission("viewer", "artifact.read")).toBe(true);
  });
});
