// Placeholder for Phase 1.1. Real implementation lands in its own phase.
export const packageName = "@onesource/workflow-engine" as const;
export type PackageName = typeof packageName;

export type { PackageName as SharedPackageName } from "@onesource/shared";
