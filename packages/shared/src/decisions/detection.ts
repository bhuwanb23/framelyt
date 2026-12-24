import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.13 Change Detection & Classification contracts.
 *
 * Deterministic diff/materiality engine over recorded entity snapshots
 * (DecisionRevision.snapshotJson etc.) plus an optional relationship
 * delta. AI semantic classification (Wave A2) is a reviewable
 * suggestion layered on top — it never overwrites the deterministic
 * verdict.
 */

export const changeCategories = [
  "SCOPE",
  "REQUIREMENT",
  "PRIORITY",
  "SCHEDULE",
  "RESOURCE",
  "TECHNICAL_DECISION",
  "PRODUCT_STRATEGY",
  "EVIDENCE",
  "DEPENDENCY",
] as const;
export const changeCategorySchema = z.enum(changeCategories);
export type ChangeCategory = z.infer<typeof changeCategorySchema>;

export const materialityLevels = ["COSMETIC", "MINOR", "MATERIAL", "CRITICAL"] as const;
export const materialityLevelSchema = z.enum(materialityLevels);
export type MaterialityLevel = z.infer<typeof materialityLevelSchema>;

const MATERIALITY_RANK: Record<MaterialityLevel, number> = {
  COSMETIC: 0,
  MINOR: 1,
  MATERIAL: 2,
  CRITICAL: 3,
};

export const fieldChangeKindSchema = z.enum(["added", "removed", "modified"]);
export type FieldChangeKind = z.infer<typeof fieldChangeKindSchema>;

export const fieldChangeSchema = z
  .object({
    field: z.string().trim().min(1).max(200),
    kind: fieldChangeKindSchema,
    before: z.unknown().optional(),
    after: z.unknown().optional(),
  })
  .strict();
export type FieldChange = z.infer<typeof fieldChangeSchema>;

/** Relationship endpoints added/removed between two snapshots ("TYPE:targetId"). */
export const relationshipDeltaSchema = z
  .object({
    added: z.array(z.string().trim().min(1).max(300)).max(200),
    removed: z.array(z.string().trim().min(1).max(300)).max(200),
  })
  .strict();
export type RelationshipDelta = z.infer<typeof relationshipDeltaSchema>;

export const emptyRelationshipDelta: RelationshipDelta = { added: [], removed: [] };

export const changeDetectionStatusSchema = z.enum(["OPEN", "CONFIRMED", "DISMISSED"]);
export type ChangeDetectionStatus = z.infer<typeof changeDetectionStatusSchema>;

/** AI-suggested classification; reviewable, never authoritative. */
export const aiClassificationSchema = z
  .object({
    materiality: materialityLevelSchema.optional(),
    category: changeCategorySchema.nullable().optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type AiClassification = z.infer<typeof aiClassificationSchema>;

export const changeDetectionResultSchema = z
  .object({
    entityType: z.string().trim().min(1).max(60).nullable(),
    entityId: idSchema.nullable(),
    materiality: materialityLevelSchema,
    category: changeCategorySchema.nullable(),
    fieldChanges: z.array(fieldChangeSchema).max(200),
    relationshipDelta: relationshipDeltaSchema,
    reasons: z.array(z.string().trim().min(1).max(500)).max(50),
  })
  .strict();
export type ChangeDetectionResult = z.infer<typeof changeDetectionResultSchema>;

export const changeDetectionDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    entityType: z.string().trim().min(1).max(60).nullable(),
    entityId: idSchema.nullable(),
    materiality: materialityLevelSchema,
    category: changeCategorySchema.nullable(),
    fieldChanges: z.array(fieldChangeSchema),
    relationshipDelta: relationshipDeltaSchema,
    aiClassification: aiClassificationSchema.nullable(),
    status: changeDetectionStatusSchema,
    createdBy: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type ChangeDetectionDto = z.infer<typeof changeDetectionDtoSchema>;

export const confirmDetectionInputSchema = z
  .object({
    // Optional reviewer override of the deterministic verdict.
    materiality: materialityLevelSchema.optional(),
    category: changeCategorySchema.nullable().optional(),
  })
  .strict();
export type ConfirmDetectionInput = z.infer<typeof confirmDetectionInputSchema>;

export const dismissDetectionInputSchema = z
  .object({
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
export type DismissDetectionInput = z.infer<typeof dismissDetectionInputSchema>;

// ---------------------------------------------------------------------------
// Pure diff + materiality engine
// ---------------------------------------------------------------------------

export type Snapshot = Record<string, unknown>;

/** Lowercase, collapse whitespace, strip punctuation — formatting only. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === "string" && typeof b === "string") {
    return normalizeText(a) === normalizeText(b);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    const sa = a
      .map((v) => JSON.stringify(v))
      .slice()
      .sort();
    const sb = b
      .map((v) => JSON.stringify(v))
      .slice()
      .sort();
    return sa.every((v, i) => v === sb[i]);
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Shallow top-level field diff between two recorded snapshots. */
export function diffSnapshots(before: Snapshot, after: Snapshot): FieldChange[] {
  const changes: FieldChange[] = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const field of keys) {
    const inBefore = field in before;
    const inAfter = field in after;
    if (inBefore && !inAfter) {
      changes.push({ field, kind: "removed", before: before[field] });
    } else if (!inBefore && inAfter) {
      changes.push({ field, kind: "added", after: after[field] });
    } else if (!valuesEqual(before[field], after[field])) {
      changes.push({ field, kind: "modified", before: before[field], after: after[field] });
    }
  }
  return changes;
}

/** Fields whose change always alters approved scope/behavior/commitments. */
const MATERIAL_FIELDS = new Set([
  "title",
  "question",
  "choice",
  "category",
  "selectedAlternativeId",
  "status",
  "statement",
  "outcome",
  "priority",
  "scope",
]);

/** Fields whose wording carries rationale but not commitment by itself. */
const TEXT_FIELDS = new Set(["description", "rationale", "summary", "notes", "content"]);

/** Field → change category inference (first match wins by severity). */
const FIELD_CATEGORY: Record<string, ChangeCategory> = {
  selectedAlternativeId: "TECHNICAL_DECISION",
  choice: "TECHNICAL_DECISION",
  question: "PRODUCT_STRATEGY",
  category: "PRODUCT_STRATEGY",
  title: "SCOPE",
  scope: "SCOPE",
  statement: "REQUIREMENT",
  outcome: "REQUIREMENT",
  priority: "PRIORITY",
  dueDate: "SCHEDULE",
  deadline: "SCHEDULE",
  startDate: "SCHEDULE",
  endDate: "SCHEDULE",
  ownerId: "RESOURCE",
  assigneeId: "RESOURCE",
  capacity: "RESOURCE",
  evidence: "EVIDENCE",
  status: "SCOPE",
};

export interface ClassifyChangeInput {
  entityType?: string | null;
  entityId?: string | null;
  fieldChanges: FieldChange[];
  relationshipDelta?: RelationshipDelta;
  /** Lifecycle/status carried by the before snapshot (e.g. "APPROVED"). */
  beforeStatus?: string | null;
}

/**
 * Deterministic materiality classification. Rules (highest wins):
 * CRITICAL — lifecycle leaves APPROVED, or an approved decision's
 * selected alternative/category changes.
 * MATERIAL — a material field changes (or is added/removed), or a
 * relationship is removed from an approved entity.
 * MINOR — meaningful text change, relationship added, other fields.
 * COSMETIC — only formatting-normalized-equal diffs reached here
 * (e.g. set-equal primitive arrays) or no changes at all.
 */
export function classifyChange(
  input: ClassifyChangeInput,
): Omit<ChangeDetectionResult, "entityType" | "entityId"> & {
  entityType: string | null;
  entityId: string | null;
} {
  const reasons: string[] = [];
  let level: MaterialityLevel = "COSMETIC";
  let category: ChangeCategory | null = null;
  const bump = (next: MaterialityLevel, reason: string, cat?: ChangeCategory) => {
    if (MATERIALITY_RANK[next] > MATERIALITY_RANK[level]) level = next;
    if (cat && MATERIALITY_RANK[next] >= MATERIALITY_RANK[level]) category = cat;
    reasons.push(reason);
  };
  const approved = (input.beforeStatus ?? "").toUpperCase() === "APPROVED";

  for (const change of input.fieldChanges) {
    const fieldCat = FIELD_CATEGORY[change.field];
    if (change.field === "status" && approved) {
      bump("CRITICAL", `status leaves APPROVED (${String(change.after ?? "∅")})`, "SCOPE");
      continue;
    }
    if (approved && (change.field === "selectedAlternativeId" || change.field === "category")) {
      bump("CRITICAL", `approved decision ${change.field} changed`, fieldCat);
      continue;
    }
    if (MATERIAL_FIELDS.has(change.field)) {
      bump("MATERIAL", `material field ${change.field} ${change.kind}`, fieldCat ?? "SCOPE");
      continue;
    }
    if (TEXT_FIELDS.has(change.field)) {
      const beforeText = typeof change.before === "string" ? change.before : "";
      const afterText = typeof change.after === "string" ? change.after : "";
      if (beforeText && afterText && normalizeText(beforeText) === normalizeText(afterText)) {
        bump("COSMETIC", `${change.field} formatting only`);
      } else {
        bump("MINOR", `${change.field} wording change`, fieldCat ?? "SCOPE");
      }
      continue;
    }
    bump("MINOR", `field ${change.field} ${change.kind}`, fieldCat);
  }

  const delta = input.relationshipDelta ?? emptyRelationshipDelta;
  if (delta.removed.length > 0) {
    bump(
      approved ? "MATERIAL" : "MINOR",
      `${delta.removed.length} relationship(s) removed`,
      "DEPENDENCY",
    );
  }
  if (delta.added.length > 0) {
    bump("MINOR", `${delta.added.length} relationship(s) added`, "DEPENDENCY");
  }

  if (input.fieldChanges.length === 0 && delta.added.length === 0 && delta.removed.length === 0) {
    reasons.push("no differences detected");
  }

  return {
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    materiality: level,
    category,
    fieldChanges: input.fieldChanges,
    relationshipDelta: delta,
    reasons,
  };
}

/** Convenience: diff two snapshots, then classify (optionally with a link delta). */
export function detectChange(input: {
  entityType?: string | null;
  entityId?: string | null;
  before: Snapshot;
  after: Snapshot;
  relationshipDelta?: RelationshipDelta;
  beforeStatus?: string | null;
}): ChangeDetectionResult {
  const fieldChanges = diffSnapshots(input.before, input.after);
  return classifyChange({
    entityType: input.entityType,
    entityId: input.entityId,
    fieldChanges,
    relationshipDelta: input.relationshipDelta,
    beforeStatus:
      input.beforeStatus ?? (typeof input.before.status === "string" ? input.before.status : null),
  });
}

/** Non-cosmetic detections are the ones entering the review queue. */
export function isQueueWorthy(result: Pick<ChangeDetectionResult, "materiality">): boolean {
  return result.materiality !== "COSMETIC";
}
