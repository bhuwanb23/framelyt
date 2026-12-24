import type {
  GraphNodeDto,
  GraphProjection,
  GraphSuggestion,
  GraphSuggestionKind,
  RelationshipType,
} from "@onesource/shared";

/**
 * Stage 3.12.12: deterministic missing-link discovery over a projection.
 *
 * Rules (first, before any AI narration — the ai-core
 * RELATIONSHIP_SUGGESTION_REQUEST branch only phrases these):
 *  - UNLINKED_TASK_REQUIREMENT: tasks with no IMPLEMENTS edge and
 *    requirements with no implementers, matched by title-token overlap.
 *  - MILESTONE_WITHOUT_TASKS: milestones with no incident task edge.
 *  - REQUIREMENT_WITHOUT_EVIDENCE: requirements with evidenceCount 0,
 *    matched to an insight (else decision) evidence source.
 *  - STALE_LINK: edges whose verificationStatus is STALE (review prompts;
 *    accepting acknowledges, never writes).
 * Every suggested link respects the RelationshipsService RULES pairings for
 * its source kind, so acceptance through createRelationship can succeed.
 * Pure + deterministic: same projection in, same suggestions out.
 */

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "from",
  "into",
  "are",
  "must",
]);

function tokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t)),
  );
}

function overlap(a: string, b: string): string[] {
  const bt = tokens(b);
  return [...tokens(a)].filter((t) => bt.has(t)).sort();
}

type SuggestionBase = Omit<GraphSuggestion, "narration">;

export function computeSuggestions(projection: GraphProjection): SuggestionBase[] {
  const out: SuggestionBase[] = [];
  const seenKeys = new Set<string>();
  const nodesById = new Map(projection.nodes.map((n) => [n.id, n]));
  const byKind = (kind: string) => projection.nodes.filter((n) => n.kind === kind);
  const hasEdge = (sourceId: string, targetId: string, type?: string) =>
    projection.edges.some(
      (e) => e.sourceId === sourceId && e.targetId === targetId && (!type || e.type === type),
    );

  const push = (
    kind: GraphSuggestionKind,
    source: GraphNodeDto,
    target: GraphNodeDto,
    type: RelationshipType,
    confidence: number,
    evidence: string[],
    keyOverride?: string,
  ) => {
    const key = keyOverride ?? `${kind}:${source.id}>${target.id}:${type}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    out.push({
      key,
      kind,
      sourceId: source.id,
      sourceTitle: source.title,
      sourceKind: source.kind,
      targetId: target.id,
      targetTitle: target.title,
      targetKind: target.kind,
      type,
      confidence,
      evidence,
    });
  };

  const tasks = byKind("TASK");
  const requirements = byKind("REQUIREMENT");
  const implementersOf = new Map<string, number>();
  for (const e of projection.edges) {
    if (e.type === "IMPLEMENTS") {
      implementersOf.set(e.targetId, (implementersOf.get(e.targetId) ?? 0) + 1);
    }
  }
  const taskImplements = (taskId: string) =>
    projection.edges.some((e) => e.sourceId === taskId && e.type === "IMPLEMENTS");

  const byOverlapDesc = (focus: GraphNodeDto) => (x: GraphNodeDto, y: GraphNodeDto) =>
    overlap(y.title, focus.title).length - overlap(x.title, focus.title).length ||
    x.title.localeCompare(y.title) ||
    x.id.localeCompare(y.id);

  // Tasks implementing nothing -> best requirement.
  for (const task of tasks) {
    if (taskImplements(task.id) || requirements.length === 0) continue;
    const best = [...requirements].sort(
      (x, y) =>
        overlap(y.title, task.title).length - overlap(x.title, task.title).length ||
        (implementersOf.get(x.id) ?? 0) - (implementersOf.get(y.id) ?? 0) ||
        x.title.localeCompare(y.title) ||
        x.id.localeCompare(y.id),
    )[0] as GraphNodeDto;
    const ov = overlap(task.title, best.title);
    push(
      "UNLINKED_TASK_REQUIREMENT",
      task,
      best,
      "IMPLEMENTS",
      ov.length > 0 ? Math.min(0.9, 0.55 + ov.length * 0.15) : 0.4,
      [
        ov.length > 0
          ? `Titles share ${ov.map((t) => `"${t}"`).join(", ")}.`
          : "Task implements nothing yet.",
        `"${best.title}" has ${implementersOf.get(best.id) ?? 0} implementing task(s).`,
      ],
    );
  }

  // Requirements with no implementers -> best idle task.
  for (const req of requirements) {
    if ((implementersOf.get(req.id) ?? 0) > 0) continue;
    const idle = tasks.filter((t) => !taskImplements(t.id));
    if (idle.length === 0) continue;
    const best = [...idle].sort(byOverlapDesc(req))[0] as GraphNodeDto;
    const ov = overlap(best.title, req.title);
    push(
      "UNLINKED_TASK_REQUIREMENT",
      best,
      req,
      "IMPLEMENTS",
      ov.length > 0 ? Math.min(0.9, 0.55 + ov.length * 0.15) : 0.4,
      [
        `"${req.title}" has no implementing tasks.`,
        ov.length > 0
          ? `Titles share ${ov.map((t) => `"${t}"`).join(", ")}.`
          : "No title overlap found.",
      ],
    );
  }

  // Milestones with no linked tasks.
  for (const milestone of byKind("MILESTONE")) {
    const linked = projection.edges.some(
      (e) =>
        (e.sourceId === milestone.id && nodesById.get(e.targetId)?.kind === "TASK") ||
        (e.targetId === milestone.id && nodesById.get(e.sourceId)?.kind === "TASK"),
    );
    if (linked || tasks.length === 0) continue;
    const best = [...tasks].sort(byOverlapDesc(milestone))[0] as GraphNodeDto;
    const ov = overlap(best.title, milestone.title);
    push("MILESTONE_WITHOUT_TASKS", best, milestone, "RELATES_TO", ov.length > 0 ? 0.6 : 0.35, [
      `"${milestone.title}" has no linked tasks.`,
      ov.length > 0
        ? `Titles share ${ov.map((t) => `"${t}"`).join(", ")}.`
        : "No title overlap found.",
    ]);
  }

  // Requirements without evidence -> insight (else decision) source.
  const evidenceSources = [...byKind("INSIGHT"), ...byKind("DECISION")];
  for (const req of requirements) {
    if (req.evidenceCount > 0 || evidenceSources.length === 0) continue;
    const candidates = [...evidenceSources]
      .filter((c) => !hasEdge(req.id, c.id, "SUPPORTED_BY"))
      .sort(byOverlapDesc(req));
    const best = candidates[0];
    if (!best) continue;
    const ov = overlap(best.title, req.title);
    push("REQUIREMENT_WITHOUT_EVIDENCE", req, best, "SUPPORTED_BY", ov.length > 0 ? 0.65 : 0.45, [
      `"${req.title}" has no evidence attached.`,
      ov.length > 0
        ? `Titles share ${ov.map((t) => `"${t}"`).join(", ")}.`
        : `Closest available ${best.kind.toLowerCase()} source.`,
    ]);
  }

  // Stale edges as review prompts.
  for (const e of projection.edges) {
    if (e.verificationStatus !== "STALE") continue;
    const source = nodesById.get(e.sourceId);
    const target = nodesById.get(e.targetId);
    if (!source || !target) continue;
    push(
      "STALE_LINK",
      source,
      target,
      e.type,
      0.85,
      [
        `${e.type} link is marked STALE and should be re-verified.`,
        `"${source.title}" -> "${target.title}".`,
      ],
      `STALE_LINK:${e.id}`,
    );
  }

  const kindOrder: GraphSuggestionKind[] = [
    "UNLINKED_TASK_REQUIREMENT",
    "MILESTONE_WITHOUT_TASKS",
    "REQUIREMENT_WITHOUT_EVIDENCE",
    "STALE_LINK",
  ];
  out.sort(
    (a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) || a.key.localeCompare(b.key),
  );
  return out;
}
