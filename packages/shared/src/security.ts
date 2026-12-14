import { z } from "zod";

// Phase 1.11.5: future agent permission categories. Types only. Nothing runs them yet.
export const permissionSchema = z.enum([
  "read-workspace",
  "create-draft",
  "modify-artifact",
  "execute-external-tool",
  "access-external-source",
  "publish-or-share",
]);
export type Permission = z.infer<typeof permissionSchema>;

export const PERMISSIONS = permissionSchema.options;

// Phase 2.7: agent permissions. Proposing never grants approval authority.
export const agentPermissionSchema = z.enum([
  "READ",
  "CREATE_DRAFT",
  "EDIT_DRAFT",
  "PROPOSE_CHANGE",
  "APPROVE_CHANGE",
  "PUBLISH",
  "EXTERNAL_ACCESS",
]);
export type AgentPermission = z.infer<typeof agentPermissionSchema>;

export const AGENT_PERMISSIONS = agentPermissionSchema.options;
