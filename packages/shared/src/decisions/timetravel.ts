import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { changeDetectionResultSchema } from "./detection.js";

/**
 * Stage 3.11.18 Decision Versioning & Product Time Travel contracts.
 *
 * Reconstruction reads RECORDED snapshots only (DecisionRevision
 * rows). It never invents state: when the requested version was
 * never recorded, the nearest earlier snapshot is returned with
 * `exact: false`, the `resolvedVersion`, and explicit `gaps[]`.
 */

export const decisionTimelineEntrySchema = z
  .object({
    decisionId: idSchema,
    decisionKey: z.string().trim().max(30).nullable(),
    title: z.string().trim().max(500),
    currentVersion: z.number().int().min(0),
    versions: z.array(z.number().int().min(0)).max(1000),
    revisionCount: z.number().int().min(0),
    firstRevisionAt: timestampSchema.nullable(),
    lastRevisionAt: timestampSchema.nullable(),
  })
  .strict();
export type DecisionTimelineEntry = z.infer<typeof decisionTimelineEntrySchema>;

export const decisionReconstructionSchema = z
  .object({
    decisionId: idSchema,
    requestedVersion: z.number().int().min(0).nullable(),
    resolvedVersion: z.number().int().min(0),
    exact: z.boolean(),
    snapshot: z.record(z.unknown()),
    gaps: z.array(z.string().trim().min(1).max(500)).max(100),
    availableVersions: z.array(z.number().int().min(0)).max(1000),
    recordedAt: timestampSchema.nullable(),
  })
  .strict();
export type DecisionReconstruction = z.infer<typeof decisionReconstructionSchema>;

/** Before/after comparison reuses the Wave A detection result shape. */
export const timeTravelDiffSchema = changeDetectionResultSchema;
export type TimeTravelDiff = z.infer<typeof timeTravelDiffSchema>;

export const restoreDecisionInputSchema = z
  .object({
    decisionId: idSchema,
    version: z.number().int().min(1),
  })
  .strict();
export type RestoreDecisionInput = z.infer<typeof restoreDecisionInputSchema>;

/**
 * Pure gap computation: given recorded versions (ascending) and an
 * optional requested version, resolve to the exact row when present,
 * else the nearest earlier row; enumerate every missing integer
 * version up to the requested/latest bound as explicit gaps.
 */
export function resolveVersion(
  available: number[],
  requested: number | null,
): { resolvedVersion: number; exact: boolean; gaps: string[] } {
  const sorted = [...available].sort((a, b) => a - b);
  if (sorted.length === 0) {
    return { resolvedVersion: 0, exact: false, gaps: ["no recorded revisions"] };
  }
  const target = requested ?? sorted[sorted.length - 1]!;
  const exact = sorted.includes(target);
  let resolvedVersion = sorted[0]!;
  for (const v of sorted) {
    if (v <= target) resolvedVersion = v;
  }
  const gaps: string[] = [];
  const present = new Set(sorted);
  const upper = Math.max(target, resolvedVersion);
  for (let v = Math.min(...sorted); v <= upper; v++) {
    if (!present.has(v)) gaps.push(`version ${v} was never recorded`);
  }
  if (requested !== null && requested > sorted[sorted.length - 1]!) {
    gaps.push(
      `requested version ${requested} is beyond the latest recorded version ${sorted[sorted.length - 1]}`,
    );
  }
  if (requested !== null && requested < sorted[0]!) {
    gaps.push(`requested version ${requested} predates the first recorded version ${sorted[0]}`);
  }
  return { resolvedVersion, exact, gaps };
}
