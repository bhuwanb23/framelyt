import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.14 Cross-Studio Impact Analysis contracts + pure
 * traversal engine (blueprint §18).
 *
 * Relationship traversal identifies *candidates* for impact; it
 * does not prove every connected artifact requires modification.
 * Levels:
 * - DIRECT    — adjacent to a changed entity (depth 1, any direction)
 * - INDIRECT  — reachable through a dependency chain (depth ≥ 2)
 * - CONFIRMED — validated affected: a change-operation target, or
 *               reached via a SUPPORTED-verified relationship
 * - POTENTIAL — AI/semantic-inferred edge, requires human review
 * - UNRESOLVED— insufficient information (missing entity / truncated)
 */

export const impactLevels = ["DIRECT", "INDIRECT", "POTENTIAL", "CONFIRMED", "UNRESOLVED"] as const;
export const impactLevelSchema = z.enum(impactLevels);
export type ImpactLevel = z.infer<typeof impactLevelSchema>;

export const impactNodeSchema = z
  .object({
    entityId: idSchema,
    entityType: z.string().trim().min(1).max(60).nullable(),
    title: z.string().trim().max(500).nullable(),
    level: impactLevelSchema,
    depth: z.number().int().min(0).max(20),
    viaType: z.string().trim().min(1).max(60).nullable(),
    direction: z.enum(["OUTGOING", "INCOMING"]).nullable(),
    path: z.array(idSchema).max(25),
  })
  .strict();
export type ImpactNode = z.infer<typeof impactNodeSchema>;

export const impactConflictSchema = z
  .object({
    entityId: idSchema,
    viaType: z.string().trim().min(1).max(60),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export type ImpactConflict = z.infer<typeof impactConflictSchema>;

export const impactAnalysisReportSchema = z
  .object({
    changeRequestId: idSchema.nullable(),
    sourceEntityIds: z.array(idSchema).min(1).max(50),
    nodes: z.array(impactNodeSchema).max(1000),
    conflicts: z.array(impactConflictSchema).max(200),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(50),
    unknowns: z.array(z.string().trim().min(1).max(500)).max(50),
    truncated: z.boolean(),
    generatedAt: timestampSchema,
  })
  .strict();
export type ImpactAnalysisReport = z.infer<typeof impactAnalysisReportSchema>;

export const analyzeImpactInputSchema = z
  .object({
    // Optional free-text scope hint for the AI POTENTIAL pass (Wave B2).
    hint: z.string().trim().max(2000).optional(),
  })
  .strict();
export type AnalyzeImpactInput = z.infer<typeof analyzeImpactInputSchema>;

/** Persisted analysis state carried on the change-request DTO (Wave B2). */
export const impactAnalysisStateSchema = z.enum(["NOT_ANALYZED", "ANALYZED", "STALE"]);
export type ImpactAnalysisState = z.infer<typeof impactAnalysisStateSchema>;

// ---------------------------------------------------------------------------
// Pure traversal engine
// ---------------------------------------------------------------------------

export interface ImpactEdge {
  sourceId: string;
  targetId: string;
  type: string;
  verificationStatus?: string | null;
}

export interface TraverseImpactInput {
  /** Changed entities (change-operation targets / edited entities). */
  roots: string[];
  edges: ImpactEdge[];
  /** AI/semantic-suggested edges not present in the verified graph. */
  potentialEdges?: ImpactEdge[];
  /** Entities explicitly targeted by change operations → CONFIRMED. */
  confirmedIds?: string[];
  /** Entity metadata lookup; missing entries become UNRESOLVED. */
  entityInfo?: Map<string, { type: string | null; title: string | null }>;
  maxDepth?: number;
}

const CONFLICT_TYPES = new Set(["EXCLUDES", "CONSTRAINS", "BLOCKS"]);

export function traverseImpact(
  input: TraverseImpactInput,
): Omit<ImpactAnalysisReport, "generatedAt" | "changeRequestId"> {
  const maxDepth = Math.min(Math.max(input.maxDepth ?? 4, 1), 10);
  const info = input.entityInfo ?? new Map();
  const confirmed = new Set(input.confirmedIds ?? []);
  const unknowns: string[] = [];
  const rootSet = new Set(input.roots);

  const adjacency = new Map<
    string,
    Array<{ to: string; via: string; dir: "OUTGOING" | "INCOMING"; verified: boolean }>
  >();
  const link = (
    from: string,
    to: string,
    via: string,
    dir: "OUTGOING" | "INCOMING",
    verified: boolean,
  ) => {
    const list = adjacency.get(from) ?? [];
    list.push({ to, via, dir, verified });
    adjacency.set(from, list);
  };
  for (const e of input.edges) {
    const verified = (e.verificationStatus ?? "").toUpperCase() === "SUPPORTED";
    link(e.sourceId, e.targetId, e.type, "OUTGOING", verified);
    link(e.targetId, e.sourceId, e.type, "INCOMING", verified);
  }

  interface QueueItem {
    id: string;
    depth: number;
    via: string | null;
    dir: "OUTGOING" | "INCOMING" | null;
    path: string[];
    verifiedPath: boolean;
  }
  const nodes = new Map<string, ImpactNode>();
  const conflicts: ImpactConflict[] = [];
  const seen = new Set(input.roots);
  let truncated = false;
  const work: QueueItem[] = input.roots.map((id) => ({
    id,
    depth: 0,
    via: null,
    dir: null,
    path: [id],
    verifiedPath: false,
  }));

  while (work.length > 0) {
    const current = work.shift()!;
    if (current.depth > 0 && !nodes.has(current.id)) {
      const meta = info.get(current.id);
      const isConfirmed = confirmed.has(current.id) || current.verifiedPath;
      const level: ImpactLevel =
        !meta && info.size > 0
          ? "UNRESOLVED"
          : isConfirmed
            ? "CONFIRMED"
            : current.depth === 1
              ? "DIRECT"
              : "INDIRECT";
      if (level === "UNRESOLVED") unknowns.push(`entity ${current.id} details unavailable`);
      nodes.set(current.id, {
        entityId: current.id,
        entityType: meta?.type ?? null,
        title: meta?.title ?? null,
        level,
        depth: current.depth,
        viaType: current.via,
        direction: current.dir,
        path: current.path,
      });
      if (current.via && CONFLICT_TYPES.has(current.via)) {
        conflicts.push({
          entityId: current.id,
          viaType: current.via,
          reason: `reached via ${current.via} from changed entity`,
        });
      }
    }
    if (current.depth >= maxDepth) {
      if ((adjacency.get(current.id) ?? []).some((a) => !seen.has(a.to))) truncated = true;
      continue;
    }
    for (const edge of adjacency.get(current.id) ?? []) {
      if (seen.has(edge.to)) continue;
      seen.add(edge.to);
      work.push({
        id: edge.to,
        depth: current.depth + 1,
        via: edge.via,
        dir: edge.dir,
        path: [...current.path, edge.to],
        verifiedPath: current.verifiedPath || edge.verified,
      });
    }
  }

  // POTENTIAL layer: semantic edges not already covered by traversal.
  for (const e of input.potentialEdges ?? []) {
    const candidates = [
      { id: e.targetId, dir: "OUTGOING" as const },
      { id: e.sourceId, dir: "INCOMING" as const },
    ];
    for (const c of candidates) {
      if (!rootSet.has(c.id) && !nodes.has(c.id)) {
        const meta = info.get(c.id);
        nodes.set(c.id, {
          entityId: c.id,
          entityType: meta?.type ?? null,
          title: meta?.title ?? null,
          level: "POTENTIAL",
          depth: 1,
          viaType: e.type,
          direction: c.dir,
          path: [c.id],
        });
      }
    }
  }

  return {
    sourceEntityIds: input.roots,
    nodes: [...nodes.values()].filter((n) => !rootSet.has(n.entityId)),
    conflicts,
    assumptions: [
      "Traversal follows recorded relationships in both directions; reachability does not prove modification is required.",
      ...(input.potentialEdges?.length
        ? ["POTENTIAL nodes come from AI/semantic inference and need human review."]
        : []),
    ],
    unknowns,
    truncated,
  };
}
