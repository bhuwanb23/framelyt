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
