import type {
  GraphImpactReport,
  GraphProjection,
  GraphScenarioAppliedOp,
  GraphScenarioOp,
  GraphScenarioResult,
} from "@onesource/shared";
import { computeImpact } from "./graph-impact";

/**
 * Graph Scenario Simulation (3.12.13): applies hypothetical operations to a
 * cloned projection and recalculates structural impacts. Pure and read-only —
 * the canonical projection passed in is never mutated, and nothing is written
 * to the database. Scenarios exist only in the response (and client state),
 * so discarding one cannot affect approved product information.
 */
export function applyScenarioOps(
  base: GraphProjection,
  operations: GraphScenarioOp[],
): GraphScenarioResult {
  const nodes = new Map(base.nodes.map((n) => [n.id, { ...n }]));
  let edges = base.edges.map((e) => ({ ...e }));
  const appliedOps: GraphScenarioAppliedOp[] = [];
  const impacts: GraphImpactReport[] = [];

  const snapshot = (): GraphProjection => ({
    ...base,
    nodes: [...nodes.values()],
    edges: [...edges],
  });
  const patchNode = (entityId: string, patch: Partial<GraphProjection["nodes"][number]>) => {
    const node = nodes.get(entityId);
    if (node) nodes.set(entityId, { ...node, ...patch, hypothetical: true });
  };

  operations.forEach((op, index) => {
    switch (op.type) {
      case "REMOVE_ENTITY":
      case "REVERSE_DECISION": {
        // Impact is computed on the pre-op state: who would be affected.
        if (nodes.has(op.entityId)) {
          impacts.push(computeImpact(snapshot(), op.entityId, "REMOVE"));
        }
        nodes.delete(op.entityId);
        edges = edges.filter((e) => e.sourceId !== op.entityId && e.targetId !== op.entityId);
        appliedOps.push({
          index,
          type: op.type,
          entityId: op.entityId,
          summary:
            op.type === "REVERSE_DECISION"
              ? `Reverse decision ${op.entityId} (remove it and its relationships)`
              : `Remove entity ${op.entityId} and its relationships`,
        });
        break;
      }
      case "ADD_ENTITY": {
        nodes.set(op.node.id, { ...op.node, hypothetical: true });
        appliedOps.push({
          index,
          type: op.type,
          entityId: op.node.id,
          summary: `Add hypothetical ${op.node.kind} "${op.node.title}"`,
        });
        break;
      }
      case "ADD_RELATIONSHIP": {
        const id = `scenario:edge:${op.sourceId}->${op.targetId}:${op.relationshipType}`;
        if (!edges.some((e) => e.id === id)) {
          edges.push({
            id,
            sourceId: op.sourceId,
            targetId: op.targetId,
            type: op.relationshipType,
            provenance: "INFERRED",
            verificationStatus: "UNVERIFIED",
            hypothetical: true,
          });
        }
        appliedOps.push({
          index,
          type: op.type,
          summary: `Add hypothetical ${op.relationshipType} relationship ${op.sourceId} -> ${op.targetId}`,
        });
        break;
      }
      case "REMOVE_RELATIONSHIP": {
        edges = edges.filter((e) => e.id !== op.edgeId);
        appliedOps.push({
          index,
          type: op.type,
          summary: `Remove relationship ${op.edgeId}`,
        });
        break;
      }
      case "DELAY_MILESTONE": {
        if (nodes.has(op.entityId)) {
          impacts.push(computeImpact(snapshot(), op.entityId, "UPDATE"));
        }
        patchNode(op.entityId, {});
        appliedOps.push({
          index,
          type: op.type,
          entityId: op.entityId,
          summary: `Delay milestone ${op.entityId} by ${op.deltaDays} day(s) (hypothetical; schedule not stored on graph DTOs)`,
        });
        break;
      }
      case "REPLACE_APPROACH": {
        if (nodes.has(op.entityId)) {
          impacts.push(computeImpact(snapshot(), op.entityId, "UPDATE"));
        }
        patchNode(op.entityId, { title: op.title });
        appliedOps.push({
          index,
          type: op.type,
          entityId: op.entityId,
          summary: `Replace approach for ${op.entityId}: "${op.title}"`,
        });
        break;
      }
      case "MODIFY_SCOPE": {
        if (nodes.has(op.entityId)) {
          impacts.push(computeImpact(snapshot(), op.entityId, "UPDATE"));
        }
        patchNode(op.entityId, {
          ...(op.title !== undefined ? { title: op.title } : {}),
          ...(op.status !== undefined ? { status: op.status } : {}),
        });
        appliedOps.push({
          index,
          type: op.type,
          entityId: op.entityId,
          summary: `Modify scope of ${op.entityId}`,
        });
        break;
      }
    }
  });

  return { projection: snapshot(), appliedOps, impacts };
}
