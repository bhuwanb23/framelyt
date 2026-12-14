import { PrismaClient } from "@prisma/client";

// Single shared Prisma client for the whole repo (Phase 1.5.2).
export const prisma =
  (globalThis as { __onesourcePrisma?: PrismaClient }).__onesourcePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  (globalThis as { __onesourcePrisma?: PrismaClient }).__onesourcePrisma = prisma;
}

export { PrismaClient } from "@prisma/client";
export type {
  User,
  Session,
  Account,
  Workspace,
  Membership,
  Project,
  AuditEvent,
} from "@prisma/client";
export type { PackageName as SharedPackageName } from "@onesource/shared";
