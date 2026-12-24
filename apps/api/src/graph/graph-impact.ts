import type { GraphImpactChangeType, GraphImpactReport, GraphProjection } from "@onesource/shared";

/**
 * Stage 3.12.10: simulated change-consequence payload over a projection.
 *
 * Pure BFS from the simulated entity (both directions, cycle-safe). Direct
 * neighbors reached over a SUPPORTED edge are CONFIRMED; everything else —
 * including all transitive consequences — is INFERRED, mirroring
 * Changes ImpactService's "certain is always false" honesty for propagated
 * effects. Read-only: this module computes a report, never writes.
 */
export function computeImpact(
  projection: GraphProjection,
  entityId: string,
  changeType: GraphImpactChangeType,
): GraphImpactReport {
  const nodesById = new Map(projection.nodes.map((n) => [n.id, n]));
  const adjacency = new Map<string, GraphProjection["edges"]>();
  for (const e of projection.edges) {
    const out = adjacency.get(e.sourceId) ?? [];
    out.push(e);
    adjacency.set(e.sourceId, out);
    const inc = adjacency.get(e.targetId) ?? [];
    inc.push(e);
    adjacency.set(e.targetId, inc);
  }

  type Parent = { via: GraphProjection["edges"][number]; from: string };
  const parent = new Map<string, Parent>();
  const depthOf = new Map<string, number>([[entityId, 0]]);
  let frontier = [entityId];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const e of adjacency.get(id) ?? []) {
        const other = e.sourceId === id ? e.targetId : e.sourceId;
        if (depthOf.has(other) || !nodesById.has(other)) continue;
        depthOf.set(other, (depthOf.get(id) ?? 0) + 1);
        parent.set(other, { via: e, from: id });
        next.push(other);
      }
    }
    frontier = next;
  }

  const pathTypes = (id: string): string[] => {
    const types: string[] = [];
    let cur: string | undefined = id;
    while (cur && cur !== entityId) {
      const step = parent.get(cur);
      if (!step) break;
      types.unshift(step.via.type);
      cur = step.from;
    }
    return types;
  };

  const affectedNodes: GraphImpactReport["affectedNodes"] = [];
  const affectedEdgeIds: string[] = [];
  const staleEdgeIds: string[] = [];
  for (const [id, depth] of depthOf) {
    if (id === entityId) continue;
    const node = nodesById.get(id);
    const step = parent.get(id);
    if (!node || !step) continue;
    affectedEdgeIds.push(step.via.id);
    if (step.via.verificationStatus === "STALE") staleEdgeIds.push(step.via.id);
    const viaTypes = pathTypes(id);
    const direct = depth === 1;
    affectedNodes.push({
      entityId: id,
      kind: node.kind,
      title: node.title,
      depth,
      direct,
      viaTypes: viaTypes as GraphImpactReport["affectedNodes"][number]["viaTypes"],
      certainty: direct && step.via.verificationStatus === "SUPPORTED" ? "CONFIRMED" : "INFERRED",
      reason: direct
        ? `Directly linked by ${step.via.type} to the simulated entity.`
        : `Reached via ${viaTypes.join(" → ")} at depth ${depth}.`,
    });
  }
  affectedNodes.sort(
    (a, b) =>
      a.depth - b.depth || a.title.localeCompare(b.title) || a.entityId.localeCompare(b.entityId),
  );

  const directCount = affectedNodes.filter((n) => n.direct).length;
  return {
    entityId,
    changeType,
    affectedNodes,
    affectedEdgeIds: [...new Set(affectedEdgeIds)].sort(),
    staleEdgeIds: [...new Set(staleEdgeIds)].sort(),
    summary: {
      direct: directCount,
      transitive: affectedNodes.length - directCount,
      total: affectedNodes.length,
    },
  };
}
