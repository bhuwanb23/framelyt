import { ConflictException } from "@nestjs/common";
import type { FieldConflict, VersionConflictBody } from "@onesource/shared";

// Stage 3.15.10: optimistic concurrency with field-level conflict
// detection for structured artifacts (tasks, product entities).
//
// Protocol (additive to the existing version checks):
// - Client sends the version it read (`version` on tasks,
//   `expectedVersion` on entities) plus, optionally, `base`: the
//   field values it read.
// - Version match → fast path, apply everything (unchanged behavior).
// - Version mismatch → per-field analysis:
//   * yourValue == currentValue          → already applied (merged)
//   * base == current && not consequential → disjoint edit (merged)
//   * otherwise                          → conflict (never LWW)
// - Consequential fields (status transitions, entity payloads) NEVER
//   merge on mismatch — they always conflict so a human reviews them.
// - Without `base`, mismatched fields conflict (strict OCC, as before)
//   but the 409 now carries the structured VersionConflictBody in
//   `error.details` of the standard API error envelope.

export interface ChangeAnalysis {
  conflicts: FieldConflict[];
  /** Fields whose submitted value already matches current (no-op). */
  mergedFields: string[];
  /** Fields cleared to apply from the submission (disjoint merges). */
  applicableFields: string[];
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a === null || b === null || a === undefined || b === undefined) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function analyzeChanges(args: {
  /** Field -> submitted ("your") value, only fields the client sent. */
  submitted: Record<string, unknown>;
  /** Field -> current stored value for the same fields. */
  current: Record<string, unknown>;
  /** Field -> value the client read before editing (optional). */
  base?: Record<string, unknown>;
  consequentialFields: ReadonlySet<string>;
}): ChangeAnalysis {
  const conflicts: FieldConflict[] = [];
  const mergedFields: string[] = [];
  const applicableFields: string[] = [];
  for (const [field, yourValue] of Object.entries(args.submitted)) {
    const currentValue = args.current[field];
    if (valuesEqual(yourValue, currentValue)) {
      mergedFields.push(field);
      continue;
    }
    const baseRecord = args.base;
    const hasBase = baseRecord !== undefined && field in baseRecord;
    const baseValue = hasBase ? baseRecord[field] : null;
    const baseMatchesCurrent = hasBase && valuesEqual(baseValue, currentValue);
    if (baseMatchesCurrent && !args.consequentialFields.has(field)) {
      applicableFields.push(field);
      continue;
    }
    conflicts.push({ field, baseValue, yourValue, currentValue });
  }
  return { conflicts, mergedFields, applicableFields };
}

/** 409 with the shared VersionConflictBody in error.details. */
export function versionConflictError(args: {
  currentVersion: number;
  conflicts: FieldConflict[];
  mergedFields: string[];
}): ConflictException {
  const body: VersionConflictBody = {
    code: "VERSION_CONFLICT",
    currentVersion: args.currentVersion,
    conflicts: args.conflicts,
    mergedFields: args.mergedFields,
  };
  return new ConflictException({
    code: "VERSION_CONFLICT",
    message:
      "Version conflict: this record changed since you loaded it. Review the conflicting fields and retry.",
    details: body,
  });
}
