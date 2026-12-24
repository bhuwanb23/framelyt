import type { GraphProjection, GraphStateDiff } from "@onesource/shared";

/**
 * Graph State Comparison (3.12.14): deterministic diff over two projections
 * (current vs scenario, A vs B, current vs historical). Pure/read-only.
 * Categories follow the spec: added/removed/modified entity, added/removed/
 * changed relationship, changed status (status changes are also listed
 * inside modifiedNodes' changedFields). Named GraphStateDiff to avoid
 * colliding with the lean 3.12.1 interface-level graphDiffSchema.
 */
const NODE_FIELDS = [
  "kind",
  "title",
  "status",
  "depth",
  "stale",
  "evidenceCount",
  "hypothetical",
] as const;
const EDGE_FIELDS = [
  "sourceId",
  "targetId",
  "type",
  "provenance",
  "verificationStatus",
  "hypothetical",
] as const;

export function diffProjections(a: GraphProjection, b: GraphProjection): GraphStateDiff {
  const aNodes = new Map(a.nodes.map((n) => [n.id, n]));
  const bNodes = new Map(b.nodes.map((n) => [n.id, n]));
  const aEdges = new Map(a.edges.map((e) => [e.id, e]));
  const bEdges = new Map(b.edges.map((e) => [e.id, e]));

  const addedNodes = b.nodes.filter((n) => !aNodes.has(n.id));
  const removedNodes = a.nodes.filter((n) => !bNodes.has(n.id));
  const modifiedNodes: GraphStateDiff["modifiedNodes"] = [];
  const statusChanges: GraphStateDiff["statusChanges"] = [];
  for (const [id, before] of aNodes) {
    const after = bNodes.get(id);
    if (!after) continue;
    const changedFields = NODE_FIELDS.filter(
      (f) => (before as Record<string, unknown>)[f] !== (after as Record<string, unknown>)[f],
    );
    if (changedFields.length === 0) continue;
    modifiedNodes.push({ id, kind: after.kind, title: after.title, before, after, changedFields });
    if (before.status !== after.status) {
      statusChanges.push({ entityId: id, from: before.status, to: after.status });
    }
  }

  const addedEdges = b.edges.filter((e) => !aEdges.has(e.id));
  const removedEdges = a.edges.filter((e) => !bEdges.has(e.id));
  const modifiedEdges: GraphStateDiff["modifiedEdges"] = [];
  for (const [id, before] of aEdges) {
    const after = bEdges.get(id);
    if (!after) continue;
    const changedFields = EDGE_FIELDS.filter(
      (f) => (before as Record<string, unknown>)[f] !== (after as Record<string, unknown>)[f],
    );
    if (changedFields.length === 0) continue;
    modifiedEdges.push({ id, before, after, changedFields });
  }

  const byId = <T extends { id: string }>(x: T, y: T) => x.id.localeCompare(y.id);
  addedNodes.sort(byId);
  removedNodes.sort(byId);
  modifiedNodes.sort(byId);
  addedEdges.sort(byId);
  removedEdges.sort(byId);
  modifiedEdges.sort(byId);
  statusChanges.sort((x, y) => x.entityId.localeCompare(y.entityId));

  return {
    addedNodes,
    removedNodes,
    modifiedNodes,
    addedEdges,
    removedEdges,
    modifiedEdges,
    statusChanges,
    summary: {
      addedNodes: addedNodes.length,
      removedNodes: removedNodes.length,
      modifiedNodes: modifiedNodes.length,
      addedEdges: addedEdges.length,
      removedEdges: removedEdges.length,
      modifiedEdges: modifiedEdges.length,
      statusChanges: statusChanges.length,
    },
  };
}
