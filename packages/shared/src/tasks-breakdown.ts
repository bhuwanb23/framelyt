// Split from tasks.ts by the Validation & Refactor Sweep (S4, doc 180).
// Behavior-preserving; cross-section imports are explicit below.
import { z } from "zod";

import {
  ESTIMATE_UNIT_VALUES,
  TASK_PRIORITY_VALUES,
  TASK_SOURCE_KIND_VALUES,
  TASK_TYPE_VALUES,
  taskEstimateSchema,
  taskSourceLinkSchema,
} from "./tasks-core.js";
import type { EstimateUnit, TaskSourceKind, TaskSourceLink, TaskType } from "./tasks-core.js";
// --- Creation templates (3.10.4) -------------------------------------------
export interface TaskTemplate {
  id: string;
  label: string;
  type: TaskType;
  acceptanceCriteria: string[];
  estimate?: { value: number; unit: EstimateUnit; uncertain: boolean };
}

export const TASK_TEMPLATES: TaskTemplate[] = [
  {
    id: "feature",
    label: "Feature implementation",
    type: "FEATURE_IMPLEMENTATION",
    acceptanceCriteria: ["Acceptance criteria defined", "Verified with evidence"],
    estimate: { value: 16, unit: "HOURS", uncertain: true },
  },
  {
    id: "bug-fix",
    label: "Bug fix",
    type: "BUG_FIX",
    acceptanceCriteria: ["Reproduced", "Fix verified", "Regression covered"],
    estimate: { value: 4, unit: "HOURS", uncertain: true },
  },
  {
    id: "testing",
    label: "Testing / verification",
    type: "TESTING",
    acceptanceCriteria: ["Test evidence recorded", "Result recorded"],
  },
  {
    id: "documentation",
    label: "Documentation",
    type: "DOCUMENTATION",
    acceptanceCriteria: ["Document written", "Reviewed"],
    estimate: { value: 4, unit: "HOURS", uncertain: false },
  },
  {
    id: "research",
    label: "Research / investigation",
    type: "RESEARCH",
    acceptanceCriteria: ["Findings summarized", "Decision recorded"],
    estimate: { value: 8, unit: "HOURS", uncertain: true },
  },
  {
    id: "release",
    label: "Release preparation",
    type: "RELEASE_PREPARATION",
    acceptanceCriteria: ["Release checklist complete", "Rollback noted"],
  },
];

export function findTaskTemplate(id: string | undefined): TaskTemplate | undefined {
  return TASK_TEMPLATES.find((t) => t.id === id);
}

export function normalizeTaskTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.]+$/, "");
}

export const createFromArtifactRequestSchema = z.object({
  sourceKind: z.enum(
    TASK_SOURCE_KIND_VALUES.filter((k) => k !== "MANUAL") as [
      Exclude<TaskSourceKind, "MANUAL">,
      ...Exclude<TaskSourceKind, "MANUAL">[],
    ],
  ),
  sourceId: z.string().min(1),
  title: z.string().min(1).max(500).optional(),
  template: z.string().max(100).optional(),
  parentId: z.string().optional(),
  priority: z.enum(TASK_PRIORITY_VALUES).optional(),
});
export type CreateFromArtifactRequest = z.infer<typeof createFromArtifactRequestSchema>;

// --- AI decomposition (3.10.5) ----------------------------------------------
export const TASK_DECOMPOSITION_MARKER = "TASK_DECOMPOSITION_JSON_REQUEST";

export const decomposePreviewRequestSchema = z.object({
  sourceKind: z.enum(TASK_SOURCE_KIND_VALUES).optional(),
  sourceId: z.string().min(1).optional(),
  requirementText: z.string().min(1).max(10000).optional(),
  title: z.string().max(500).optional(),
});
export type DecomposePreviewRequest = z.infer<typeof decomposePreviewRequestSchema>;

export const taskDecompositionProposalSchema = z.object({
  title: z.string(),
  type: z.enum(TASK_TYPE_VALUES),
  estimate: taskEstimateSchema.optional(),
  acceptanceCriteria: z.array(z.string()),
  required: z.boolean(),
  uncertainEstimate: z.boolean(),
  duplicateOfKey: z.string().nullable(),
  notes: z.array(z.string()),
});
export type TaskDecompositionProposal = z.infer<typeof taskDecompositionProposalSchema>;

export const decomposeConfirmRequestSchema = z.object({
  proposals: z
    .array(
      z.object({
        title: z.string().min(1).max(500),
        type: z.enum(TASK_TYPE_VALUES).default("FEATURE_IMPLEMENTATION"),
        estimate: taskEstimateSchema.optional(),
        acceptanceCriteria: z.array(z.string().max(1000)).max(100).optional(),
        sourceLinks: z.array(taskSourceLinkSchema).max(50).optional(),
        required: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(100),
});
export type DecomposeConfirmRequest = z.infer<typeof decomposeConfirmRequestSchema>;

export interface DecompositionContext {
  sourceLink?: TaskSourceLink;
  existingOpen: { key: string; title: string; sourceLinks: TaskSourceLink[] }[];
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/**
 * Pure server-side validation of AI decomposition output (3.10.5):
 * invented owners/deadlines are stripped, uncertain estimates flagged,
 * duplicates against open tasks marked, required vs suggested preserved.
 * Never throws — unusable items are dropped with an assumption note.
 */
export function validateTaskDecomposition(
  raw: unknown,
  ctx: DecompositionContext,
): { proposals: TaskDecompositionProposal[]; assumptions: string[] } {
  const root = asRecord(raw);
  const items: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray(root.tasks)
      ? (root.tasks as unknown[])
      : [];
  const assumptions: string[] = [];
  const proposals: TaskDecompositionProposal[] = [];

  for (const item of items) {
    const r = asRecord(item);
    const title = str(r.title);
    if (!title) {
      assumptions.push("Dropped a proposed task without a title.");
      continue;
    }
    const notes: string[] = [];
    if (r.assigneeId ?? r.assignee ?? r.owner ?? r.ownerId) {
      notes.push("Ignored AI-invented owner (owners are assigned by humans).");
    }
    if (r.dueDate ?? r.deadline) {
      notes.push("Ignored AI-invented due date.");
    }
    const rawType = str(r.type);
    const type = (TASK_TYPE_VALUES as readonly string[]).includes(rawType ?? "")
      ? (rawType as TaskType)
      : "FEATURE_IMPLEMENTATION";

    const estValue = typeof r.estimateValue === "number" ? r.estimateValue : undefined;
    const estObj = asRecord(r.estimate);
    const value =
      estValue ?? (typeof estObj.value === "number" ? (estObj.value as number) : undefined);
    const unitRaw = str(r.estimateUnit) ?? str(estObj.unit);
    const unit = (ESTIMATE_UNIT_VALUES as readonly string[]).includes(unitRaw ?? "")
      ? (unitRaw as EstimateUnit)
      : "HOURS";
    const uncertain = r.estimateUncertain === true || estObj.uncertain === true || value == null;
    if (value == null) notes.push("No estimate proposed — marked uncertain.");
    else if (uncertain) notes.push("Estimate flagged uncertain by the proposer.");

    const criteria = Array.isArray(r.acceptanceCriteria)
      ? (r.acceptanceCriteria as unknown[]).filter((c): c is string => typeof c === "string")
      : [];

    let duplicateOfKey: string | null = null;
    const wanted = normalizeTaskTitle(title);
    for (const open of ctx.existingOpen) {
      if (normalizeTaskTitle(open.title) !== wanted) continue;
      const overlap =
        !ctx.sourceLink ||
        open.sourceLinks.some(
          (l) => l.kind === ctx.sourceLink!.kind && l.id === ctx.sourceLink!.id,
        );
      if (overlap) {
        duplicateOfKey = open.key;
        notes.push(`Duplicates open task ${open.key}.`);
        break;
      }
    }

    proposals.push({
      title,
      type,
      estimate: value != null ? { value, unit, uncertain } : undefined,
      acceptanceCriteria: criteria,
      required: r.required !== false,
      uncertainEstimate: uncertain,
      duplicateOfKey,
      notes,
    });
  }

  const hasVerification = proposals.some(
    (p) => p.type === "TESTING" || /verif|test/i.test(p.title),
  );
  if (!hasVerification) {
    assumptions.push("No verification task was proposed — add one before confirming.");
  }
  for (const p of proposals) assumptions.push(...p.notes);
  return { proposals, assumptions };
}
