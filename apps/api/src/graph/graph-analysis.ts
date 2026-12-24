import {
  GRAPH_HUB_MIN_DEGREE,
  type GraphAnalysis,
  type GraphEdgeDto,
  type GraphFinding,
  type GraphProjection,
} from "@onesource/shared";

/**
 * Stage 3.12.9: dependency analysis over a capped GraphProjection.
 *
 * Pure and deterministic: all findings derive from the projection DTOs the
 * query engine already authorized (no second DB walk; Changes
 * ImpactService.analyse() remains the per-entity change-impact walker and
 * shares this module's dependency-type vocabulary: BLOCKS for blocking
 * chains, DEPENDS_ON for critical-path candidates).
 *
 * Scheduling honesty (spec 3.12.9): CRITICAL_PATH_CANDIDATE reports chain
 * length only — duration/scheduling data does not exist in the graph, so no
 * delivery-criticality conclusion is drawn.
 */

const BLOCKER_EDGE_TYPES = new Set(["BLOCKS"]);
const DEPENDENCY_EDGE_TYPES = new Set(["DEPENDS_ON"]);
const CYCLE_EDGE_TYPES = new Set(["BLOCKS", "DEPENDS_ON"]);
const MAX_FINDINGS_PER_KIND = 10;
const MAX_DFS_STEPS = 5000;

type Adjacency = Map<string, Array<{ to: string; edgeId: string }>>;

function buildAdjacency(edges: GraphEdgeDto[], types: Set<string>): Adjacency {
  const adj: Adjacency = new Map();
  for (const e of edges) {
    if (!types.has(e.type)) continue;
    const list = adj.get(e.sourceId) ?? [];
    list.push({ to: e.targetId, edgeId: e.id });
    adj.set(e.sourceId, list);
  }
  return adj;
}

function dependentsOfReverse(adj: Adjacency, start: string): Set<string> {
  const reverse: Map<string, string[]> = new Map();
  for (const [from, outs] of adj) {
    for (const { to } of outs) {
      const list = reverse.get(to) ?? [];
      list.push(from);
      reverse.set(to, list);
    }
  }
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.pop() as string;
    for (const prev of reverse.get(cur) ?? []) {
      if (!seen.has(prev)) {
        seen.add(prev);
        queue.push(prev);
      }
    }
  }
  seen.delete(start);
  return seen;
}

type ChainPath = { entityIds: string[]; edgeIds: string[] };

/** Maximal simple paths with at least `minEdges` edges (step-budgeted DFS). */
function maximalPaths(adj: Adjacency, minEdges: number): ChainPath[] {
  const incoming = new Set<string>();
  for (const outs of adj.values()) for (const { to } of outs) incoming.add(to);

  const found = new Map<string, ChainPath>();
  let steps = 0;
  const dfs = (node: string, path: string[], edgeIds: string[], visited: Set<string>) => {
    if (steps > MAX_DFS_STEPS) return;
    steps += 1;
    const outs = (adj.get(node) ?? []).filter((o) => !visited.has(o.to));
    if (outs.length === 0) {
      if (edgeIds.length >= minEdges && !incoming.has(path[0] as string)) {
        found.set(path.join(">"), { entityIds: [...path], edgeIds: [...edgeIds] });
      }
      return;
    }
    for (const out of outs) {
      visited.add(out.to);
      path.push(out.to);
      edgeIds.push(out.edgeId);
      dfs(out.to, path, edgeIds, visited);
      path.pop();
      edgeIds.pop();
      visited.delete(out.to);
    }
  };
  for (const start of adj.keys()) {
    dfs(start, [start], [], new Set([start]));
    if (steps > MAX_DFS_STEPS) break;
  }
  return [...found.values()].sort(
    (a, b) =>
      b.edgeIds.length - a.edgeIds.length ||
      a.entityIds.join(">").localeCompare(b.entityIds.join(">")),
  );
}

/** Nodes that can reach themselves following dependency edges (cycle members). */
function cycleNodes(adj: Adjacency, edges: GraphEdgeDto[], types: Set<string>): string[] {
  const members = new Set<string>();
  for (const e of edges) {
    if (types.has(e.type) && e.sourceId === e.targetId) members.add(e.sourceId);
  }
  for (const start of adj.keys()) {
    const seen = new Set<string>([start]);
    const queue = [start];
    let steps = 0;
    while (queue.length > 0 && steps <= MAX_DFS_STEPS) {
      const cur = queue.shift() as string;
      steps += 1;
      for (const { to } of adj.get(cur) ?? []) {
        if (to === start) members.add(start);
        if (!seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
  }
  return [...members].sort();
}

/** A relationship whose endpoint is archived/missing in canonical data (3.12.19). */
export interface BrokenReferenceInput {
  edgeId: string;
  sourceId: string;
  targetId: string;
  type: string;
  missingEndpoint: "source" | "target" | "both";
}

export interface AnalyzeGraphOptions {
  /** 3.12.19 quality findings on top of the 3.12.9 seven kinds. Default off. */
  extended?: boolean;
  payloads?: Map<string, Record<string, unknown>>;
  brokenReferences?: BrokenReferenceInput[];
  bottleneckMinDependents?: number;
}

export const GRAPH_BOTTLENECK_MIN_DEPENDENTS = 5;

export function analyzeGraph(
  projection: GraphProjection,
  options: AnalyzeGraphOptions = {},
): GraphAnalysis {
  const titles = new Map(projection.nodes.map((n) => [n.id, n.title]));
  const title = (id: string) => titles.get(id) ?? id;
  const edgesByEndpoint = new Map(projection.edges.map((e) => [e.id, e]));
  const findings: GraphFinding[] = [];

  const degree = new Map<string, number>();
  for (const n of projection.nodes) degree.set(n.id, 0);
  for (const e of projection.edges) {
    degree.set(e.sourceId, (degree.get(e.sourceId) ?? 0) + 1);
    if (e.targetId !== e.sourceId) degree.set(e.targetId, (degree.get(e.targetId) ?? 0) + 1);
  }

  // Blocking chains: maximal BLOCKS paths of >= 2 edges.
  const blockerAdj = buildAdjacency(projection.edges, BLOCKER_EDGE_TYPES);
  for (const chain of maximalPaths(blockerAdj, 2).slice(0, MAX_FINDINGS_PER_KIND)) {
    findings.push({
      kind: "BLOCKER_CHAIN",
      severity: chain.edgeIds.length >= 3 ? "HIGH" : "MEDIUM",
      entityIds: chain.entityIds,
      edgeIds: chain.edgeIds,
      message: `Blocking chain: ${chain.entityIds.map(title).join(" → ")}.`,
      metrics: { chainLength: chain.edgeIds.length },
    });
  }

  // Critical-path candidates: longest DEPENDS_ON chains (length only).
  const dependencyAdj = buildAdjacency(projection.edges, DEPENDENCY_EDGE_TYPES);
  for (const chain of maximalPaths(dependencyAdj, 2).slice(0, MAX_FINDINGS_PER_KIND)) {
    const head = chain.entityIds[chain.entityIds.length - 1] as string;
    findings.push({
      kind: "CRITICAL_PATH_CANDIDATE",
      severity: chain.edgeIds.length >= 4 ? "HIGH" : "MEDIUM",
      entityIds: chain.entityIds,
      edgeIds: chain.edgeIds,
      message: `Longest dependency chain (${chain.edgeIds.length} links, no scheduling data): ${chain.entityIds.map(title).join(" → ")}.`,
      metrics: {
        chainLength: chain.edgeIds.length,
        dependents: dependentsOfReverse(dependencyAdj, head).size,
      },
    });
  }

  // Dependency cycles over BLOCKS + DEPENDS_ON.
  const cycleMembers = cycleNodes(
    buildAdjacency(projection.edges, CYCLE_EDGE_TYPES),
    projection.edges,
    CYCLE_EDGE_TYPES,
  );
  if (cycleMembers.length > 0) {
    const memberSet = new Set(cycleMembers);
    findings.push({
      kind: "DEPENDENCY_CYCLE",
      severity: "HIGH",
      entityIds: cycleMembers,
      edgeIds: projection.edges
        .filter(
          (e) =>
            CYCLE_EDGE_TYPES.has(e.type) && memberSet.has(e.sourceId) && memberSet.has(e.targetId),
        )
        .map((e) => e.id),
      message: `Dependency cycle among: ${cycleMembers.map(title).join(", ")}.`,
    });
  }

  // Structure findings in projection order (deterministic).
  for (const node of projection.nodes) {
    const d = degree.get(node.id) ?? 0;
    if (d === 0) {
      findings.push({
        kind: "ORPHAN",
        severity: "LOW",
        entityIds: [node.id],
        edgeIds: [],
        message: `"${node.title}" (${node.kind}) has no relationships.`,
      });
    }
    if (d >= GRAPH_HUB_MIN_DEGREE) {
      findings.push({
        kind: "HIGHLY_CONNECTED",
        severity: d >= GRAPH_HUB_MIN_DEGREE * 2 ? "HIGH" : "MEDIUM",
        entityIds: [node.id],
        edgeIds: projection.edges
          .filter((e) => e.sourceId === node.id || e.targetId === node.id)
          .map((e) => e.id),
        message: `"${node.title}" (${node.kind}) is a hub with ${d} relationships.`,
        metrics: { degree: d },
      });
    }
    if ((node.kind === "REQUIREMENT" || node.kind === "DECISION") && node.evidenceCount === 0) {
      findings.push({
        kind: "COVERAGE_GAP",
        severity: node.kind === "REQUIREMENT" ? "MEDIUM" : "LOW",
        entityIds: [node.id],
        edgeIds: [],
        message: `"${node.title}" (${node.kind}) has no evidence attached.`,
      });
    }
  }

  // Stale links, one finding per STALE edge (mirrors roadmap stale-link shape).
  for (const e of projection.edges) {
    if (e.verificationStatus !== "STALE") continue;
    const edge = edgesByEndpoint.get(e.id) as GraphEdgeDto;
    findings.push({
      kind: "STALE_LINK",
      severity: "MEDIUM",
      entityIds: [edge.sourceId, edge.targetId],
      edgeIds: [edge.id],
      message: `Stale ${edge.type} link: "${title(edge.sourceId)}" → "${title(edge.targetId)}".`,
    });
  }

  // 3.12.19 extended quality findings (health path only). The default
  // 3.12.9 analysis output above is unchanged when `extended` is off.
  if (options.extended) {
    const kindById = new Map(projection.nodes.map((n) => [n.id, n.kind]));
    const connectedToKind = (nodeId: string, kind: string) =>
      projection.edges.some(
        (e) =>
          (e.sourceId === nodeId && kindById.get(e.targetId) === kind) ||
          (e.targetId === nodeId && kindById.get(e.sourceId) === kind),
      );
    for (const node of projection.nodes) {
      if (node.kind === "TASK" && !connectedToKind(node.id, "REQUIREMENT")) {
        findings.push({
          kind: "TASK_WITHOUT_REQUIREMENT",
          severity: "MEDIUM",
          entityIds: [node.id],
          edgeIds: [],
          message: `"${node.title}" (TASK) is not linked to any REQUIREMENT.`,
        });
      }
      if (node.kind === "ROADMAP_ITEM" && !connectedToKind(node.id, "GOAL")) {
        findings.push({
          kind: "ROADMAP_ITEM_WITHOUT_GOAL",
          severity: "MEDIUM",
          entityIds: [node.id],
          edgeIds: [],
          message: `"${node.title}" (ROADMAP_ITEM) is not linked to any GOAL.`,
        });
      }
      if (node.kind === "DECISION" && options.payloads) {
        const rationale = options.payloads.get(node.id)?.rationale;
        if (typeof rationale !== "string" || rationale.trim().length === 0) {
          findings.push({
            kind: "DECISION_WITHOUT_RATIONALE",
            severity: "MEDIUM",
            entityIds: [node.id],
            edgeIds: [],
            message: `"${node.title}" (DECISION) has no recorded rationale.`,
          });
        }
      }
    }
    const threshold = options.bottleneckMinDependents ?? GRAPH_BOTTLENECK_MIN_DEPENDENTS;
    const depAdj = buildAdjacency(projection.edges, CYCLE_EDGE_TYPES);
    const bottlenecks = projection.nodes
      .map((node) => ({ node, dependents: dependentsOfReverse(depAdj, node.id).size }))
      .filter((x) => x.dependents >= threshold)
      .sort((a, b) => b.dependents - a.dependents || a.node.id.localeCompare(b.node.id))
      .slice(0, MAX_FINDINGS_PER_KIND);
    for (const { node, dependents } of bottlenecks) {
      findings.push({
        kind: "BOTTLENECK",
        severity: dependents >= threshold * 2 ? "HIGH" : "MEDIUM",
        entityIds: [node.id],
        edgeIds: projection.edges
          .filter(
            (e) =>
              (e.sourceId === node.id || e.targetId === node.id) && CYCLE_EDGE_TYPES.has(e.type),
          )
          .map((e) => e.id),
        message: `"${node.title}" (${node.kind}) has ${dependents} transitive dependents — change impact concentrates here.`,
        metrics: { dependents },
      });
    }
    let inferredCount = 0;
    for (const e of projection.edges) {
      if (inferredCount >= MAX_FINDINGS_PER_KIND) break;
      if (e.provenance === "INFERRED" && e.verificationStatus === "UNVERIFIED") {
        inferredCount++;
        findings.push({
          kind: "UNREVIEWED_INFERRED",
          severity: "LOW",
          entityIds: [e.sourceId, e.targetId],
          edgeIds: [e.id],
          message: `Inferred ${e.type} link is still unverified: "${title(e.sourceId)}" → "${title(e.targetId)}".`,
        });
      }
    }
    for (const b of (options.brokenReferences ?? []).slice(0, MAX_FINDINGS_PER_KIND)) {
      findings.push({
        kind: "BROKEN_REFERENCE",
        severity: "HIGH",
        entityIds: [b.sourceId, b.targetId],
        edgeIds: [b.edgeId],
        message: `Broken ${b.type} reference: ${b.missingEndpoint} endpoint is archived or missing ("${title(b.sourceId)}" → "${title(b.targetId)}").`,
      });
    }
  }

  const kindOrder = [
    "BLOCKER_CHAIN",
    "CRITICAL_PATH_CANDIDATE",
    "DEPENDENCY_CYCLE",
    "HIGHLY_CONNECTED",
    "ORPHAN",
    "STALE_LINK",
    "COVERAGE_GAP",
    "TASK_WITHOUT_REQUIREMENT",
    "DECISION_WITHOUT_RATIONALE",
    "ROADMAP_ITEM_WITHOUT_GOAL",
    "BROKEN_REFERENCE",
    "BOTTLENECK",
    "UNREVIEWED_INFERRED",
  ];
  findings.sort(
    (a, b) =>
      kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
      a.entityIds.join(",").localeCompare(b.entityIds.join(",")),
  );

  return {
    findings,
    nodeCount: projection.nodes.length,
    edgeCount: projection.edges.length,
  };
}
