import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.19 conflict, drift & staleness contracts.
 *
 * Detection is deterministic reference/version logic over the
 * recorded project graph. Findings land in a review queue
 * (OPEN → ACKNOWLEDGED → RESOLVED); detection NEVER rewrites the
 * artifacts it flags.
 */

export const driftKindSchema = z.enum([
  "STALE_REFERENCE",
  "EXCLUDED_ITEM_IN_ROADMAP",
  "ACTIVE_TASK_ON_SUPERSEDED",
  "CONTRADICTORY_APPROVALS",
]);
export type DriftKind = z.infer<typeof driftKindSchema>;

export const driftFindingStatusSchema = z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]);
export type DriftFindingStatus = z.infer<typeof driftFindingStatusSchema>;

export const driftFindingSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    kind: driftKindSchema,
    status: driftFindingStatusSchema,
    summary: z.string().trim().min(1).max(1000),
    entityIds: z.array(idSchema).max(50),
    decisionIds: z.array(idSchema).max(50),
    detail: z.record(z.unknown()),
    detectedAt: timestampSchema,
    resolvedAt: timestampSchema.nullable(),
    resolvedBy: idSchema.nullable(),
  })
  .strict();
export type DriftFinding = z.infer<typeof driftFindingSchema>;

export interface DriftDecisionFact {
  id: string;
  title: string;
  lifecycleStatus: string;
}
export interface DriftRequirementFact {
  id: string;
  title: string;
  scope: string;
}
export interface DriftRoadmapItemFact {
  id: string;
  title: string;
  planningStatus?: string;
}
export interface DriftTaskFact {
  id: string;
  title: string;
  status: string;
}
export interface DriftEdgeFact {
  sourceId: string;
  targetId: string;
  type: string;
}

export interface DriftInput {
  decisions: DriftDecisionFact[];
  requirements: DriftRequirementFact[];
  roadmapItems: DriftRoadmapItemFact[];
  tasks: DriftTaskFact[];
  edges: DriftEdgeFact[];
}

export interface DriftFindingDraft {
  kind: DriftKind;
  summary: string;
  entityIds: string[];
  decisionIds: string[];
  detail: Record<string, unknown>;
}

function isStaleDecision(d: DriftDecisionFact): boolean {
  return d.lifecycleStatus === "SUPERSEDED" || d.lifecycleStatus === "REJECTED";
}

/**
 * Pure detector set. Each rule is a deterministic graph check:
 * 1. CONTRADICTORY_APPROVALS — EXCLUDES edge between two APPROVED decisions.
 * 2. ACTIVE_TASK_ON_SUPERSEDED — non-archived TASK linked to a SUPERSEDED decision.
 * 3. EXCLUDED_ITEM_IN_ROADMAP — roadmap item linked to an OUT_OF_SCOPE requirement.
 * 4. STALE_REFERENCE — REQUIREMENT linked to a SUPERSEDED/REJECTED decision.
 */
export function detectDrift(input: DriftInput): DriftFindingDraft[] {
  const decisions = new Map(input.decisions.map((d) => [d.id, d]));
  const requirements = new Map(input.requirements.map((r) => [r.id, r]));
  const items = new Map(input.roadmapItems.map((i) => [i.id, i]));
  const tasks = new Map(input.tasks.map((t) => [t.id, t]));
  const drafts: DriftFindingDraft[] = [];
  const seen = new Set<string>();

  const pairKey = (ids: string[]) => [...ids].sort().join("|");
  const push = (draft: DriftFindingDraft) => {
    const key = `${draft.kind}:${pairKey(draft.entityIds)}:${pairKey(draft.decisionIds)}`;
    if (seen.has(key)) return;
    seen.add(key);
    drafts.push(draft);
  };

  for (const edge of input.edges) {
    const aDecision = decisions.get(edge.sourceId);
    const bDecision = decisions.get(edge.targetId);

    // 1. Contradictory approvals.
    if (
      edge.type === "EXCLUDES" &&
      aDecision &&
      bDecision &&
      aDecision.lifecycleStatus === "APPROVED" &&
      bDecision.lifecycleStatus === "APPROVED"
    ) {
      push({
        kind: "CONTRADICTORY_APPROVALS",
        summary: `Approved decisions "${aDecision.title}" and "${bDecision.title}" exclude each other`,
        entityIds: [aDecision.id, bDecision.id],
        decisionIds: [aDecision.id, bDecision.id],
        detail: { relationshipType: edge.type },
      });
      continue;
    }

    // 3. Excluded requirement still present in a roadmap (no decision
    // endpoint involved — check before any decision requirement).
    const reqEnd = requirements.get(edge.sourceId) ?? requirements.get(edge.targetId);
    const itemEnd = items.get(edge.sourceId) ?? items.get(edge.targetId);
    if (
      reqEnd &&
      itemEnd &&
      reqEnd.scope === "OUT_OF_SCOPE" &&
      itemEnd.planningStatus !== "CANCELLED"
    ) {
      push({
        kind: "EXCLUDED_ITEM_IN_ROADMAP",
        summary: `Roadmap item "${itemEnd.title}" includes out-of-scope requirement "${reqEnd.title}"`,
        entityIds: [itemEnd.id, reqEnd.id],
        decisionIds: [],
        detail: { relationshipType: edge.type, scope: reqEnd.scope },
      });
      continue;
    }

    const decision = aDecision ?? bDecision;
    const otherId = aDecision ? edge.targetId : edge.sourceId;
    if (!decision) continue;

    // 2. Active task on a superseded decision.
    const task = tasks.get(otherId);
    if (task && decision.lifecycleStatus === "SUPERSEDED" && task.status !== "ARCHIVED") {
      push({
        kind: "ACTIVE_TASK_ON_SUPERSEDED",
        summary: `Task "${task.title}" is still ${task.status.toLowerCase()} after its decision "${decision.title}" was superseded`,
        entityIds: [task.id],
        decisionIds: [decision.id],
        detail: { taskStatus: task.status, relationshipType: edge.type },
      });
      continue;
    }

    // 4. Stale requirement reference to a superseded/rejected decision.
    const requirement = requirements.get(otherId);
    if (requirement && isStaleDecision(decision)) {
      push({
        kind: "STALE_REFERENCE",
        summary: `Requirement "${requirement.title}" still references ${decision.lifecycleStatus.toLowerCase()} decision "${decision.title}"`,
        entityIds: [requirement.id],
        decisionIds: [decision.id],
        detail: { decisionStatus: decision.lifecycleStatus, relationshipType: edge.type },
      });
      continue;
    }
  }

  return drafts;
}
