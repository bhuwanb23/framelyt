import { z } from "zod";

// Phase 1.6: shared contracts. One definition, used by frontend, backend, and worker.
// Incompatible changes fail here first (Zod parse or TypeScript), by design.

export const packageName = "@onesource/shared" as const;
export type PackageName = typeof packageName;

// ---- Identifiers and timestamps (1.6.1) ----
export const idSchema = z.string().min(1);
export type Id = z.infer<typeof idSchema>;

/** ISO-8601 UTC timestamp string, e.g. 2026-12-14T07:00:00.000Z */
export const timestampSchema = z.string().datetime({ offset: true });
export type Timestamp = z.infer<typeof timestampSchema>;

// ---- API error schema (matches the API exception filter shape) ----
export const errorCategorySchema = z.enum([
  "validation",
  "authentication",
  "authorization",
  "database",
  "ai-provider",
  "queue",
  "internal",
]);
export type ErrorCategory = z.infer<typeof errorCategorySchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    category: errorCategorySchema.optional(),
    details: z.unknown().optional(),
  }),
  requestId: z.string().optional(),
  path: z.string(),
  timestamp: timestampSchema,
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

// ---- Pagination (1.6.1) ----
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const paginatedSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
  });
export type Paginated<T> = { items: T; page: number; pageSize: number; total: number };

// ---- DTOs (1.6.1) ----
export const userDtoSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type UserDto = z.infer<typeof userDtoSchema>;

export const workspaceRoleSchema = z.enum(["owner", "admin", "member", "viewer"]);
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

export const workspaceDtoSchema = z.object({
  id: idSchema,
  name: z.string(),
  role: workspaceRoleSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type WorkspaceDto = z.infer<typeof workspaceDtoSchema>;

export const projectDtoSchema = z.object({
  id: idSchema,
  name: z.string(),
  description: z.string().nullable(),
  workspaceId: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ProjectDto = z.infer<typeof projectDtoSchema>;

export const healthDtoSchema = z.object({
  status: z.string(),
  timestamp: timestampSchema,
});
export type HealthDto = z.infer<typeof healthDtoSchema>;

// ---- Request bodies ----
export const createWorkspaceSchema = z.object({ name: z.string().trim().min(1).max(120) });
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional(),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

// ---- Small utilities (1.6.4) ----
export function isValidId(value: unknown): value is Id {
  return idSchema.safeParse(value).success;
}

export function formatDateUtc(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString().slice(0, 10);
}

/** Parse unknown JSON text safely; returns fallback instead of throwing. */
export function parseJsonSafe<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

// Phases 1.9 to 1.12 additions.
export * from "./ai.js";
export * from "./jobs.js";
export * from "./security.js";
