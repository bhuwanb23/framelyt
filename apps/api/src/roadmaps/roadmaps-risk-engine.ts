/**
 * Stage 3.9.14: deterministic roadmap risk detection (pure, no DB/AI).
 *
 * Consumes the roadmap item/edge graph plus computed schedule data,
 * capacity overloads, and requirement-link evidence, and emits stable
 * risk keys (`CATEGORY:subject`) so re-detection upserts idempotently
 * instead of appending duplicates. Every detected risk carries a
 * deterministic mitigation template; humans can later override it via
 * the risk review endpoints without changing the detection key.
 */

export type RoadmapRiskSeverity = "HIGH" | "MEDIUM" | "LOW";

export interface RiskEngineItem {
  id: string;
  title: string;
  itemType: string;
  planningStatus: string | null;
  ownerId: string | null;
  priority: number | null;
  estimateValue: number | null;
}

export interface RiskEngineEdge {
  /** The item that cannot start until the prerequisite finishes. */
  dependentId: string;
  prerequisiteId: string;
}

export interface RiskEngineConflict {
  itemId: string;
  kind: string;
  message: string;
}

export interface RiskOverAllocatedRow {
  userId: string;
  period: string;
  load: number;
  availability: number;
}

export interface RiskRequirementLink {
  itemId: string;
  requirementId: string;
  lifecycleStatus: string | null;
  hasDescription: boolean;
}

export interface DetectedRoadmapRisk {
  riskKey: string;
  category: string;
  severity: RoadmapRiskSeverity;
  title: string;
  message: string;
  evidenceItemIds: string[];
  evidenceRequirementIds: string[];
  mitigation: string;
}

export interface RiskStaleLink {
  itemId: string;
  requirementId: string;
  requirementTitle: string;
}

export interface RiskEngineInput {
  items: RiskEngineItem[];
  edges: RiskEngineEdge[];
  conflicts: RiskEngineConflict[];
  capacityWarnings: string[];
  overAllocated: RiskOverAllocatedRow[];
  requirementLinks: RiskRequirementLink[];
  /** Stage 3.9.17: IMPLEMENTS links older than the requirement's last change. */
  staleLinks: RiskStaleLink[];
  roadmapHypothetical: boolean;
  roadmapTitle: string;
}

const MITIGATIONS: Record<string, string> = {
  DEPENDENCY_BOTTLENECK:
    "Split this item into smaller deliverables or start dependent work in parallel so no single item gates the roadmap.",
  CAPACITY_OVERLOAD:
    "Rebalance assignments, defer lower-priority work, or add capacity for the overloaded period before committing dates.",
  UNESTIMATED_WORK:
    "Estimate this item (value + unit) so scheduling, capacity, and scenario math can reason about it.",
  UNCLEAR_REQUIREMENT:
    "Clarify and approve the linked requirement, or unlink the item until the requirement is actionable.",
  UNJUSTIFIED_SCOPE:
    "Link this item to a requirement/goal or remove it from the plan so the roadmap carries only justified scope.",
  SCHEDULE_CONFLICT:
    "Resolve the scheduling conflict: adjust estimates/dependencies or renegotiate the milestone or committed date.",
  MISSING_OWNERSHIP: "Assign an owner accountable for this item's delivery and decisions.",
  EXTERNAL_BLOCKER:
    "Name an owner for the blocking item and agree an external commitment date with the owning team.",
  UNVALIDATED_ASSUMPTION:
    "Validate the roadmap's assumptions with stakeholders before treating dates as commitments.",
  STALE_LINK:
    "Re-verify the item against the latest requirement version, then re-link or update the item to match.",
};

function mitigationFor(category: string): string {
  return MITIGATIONS[category] ?? "Review this risk and record a mitigation plan.";
}

export function computeRisks(input: RiskEngineInput): DetectedRoadmapRisk[] {
  const risks: DetectedRoadmapRisk[] = [];
  const byId = new Map(input.items.map((i) => [i.id, i]));

  const dependents = new Map<string, string[]>();
  for (const e of input.edges) {
    const list = dependents.get(e.prerequisiteId) ?? [];
    list.push(e.dependentId);
    dependents.set(e.prerequisiteId, list);
  }
  const downstreamClosure = (rootId: string): string[] => {
    const seen = new Set<string>();
    const stack = [...(dependents.get(rootId) ?? [])];
    while (stack.length > 0) {
      const current = stack.pop() as string;
      if (seen.has(current)) continue;
      seen.add(current);
      stack.push(...(dependents.get(current) ?? []));
    }
    return [...seen];
  };

  const reqLinksByItem = new Map<string, string[]>();
  const reqLinksByReq = new Map<string, RiskRequirementLink[]>();
  for (const l of input.requirementLinks) {
    const byItem = reqLinksByItem.get(l.itemId) ?? [];
    byItem.push(l.requirementId);
    reqLinksByItem.set(l.itemId, byItem);
    const byReq = reqLinksByReq.get(l.requirementId) ?? [];
    byReq.push(l);
    reqLinksByReq.set(l.requirementId, byReq);
  }

  for (const item of input.items) {
    const status = item.planningStatus ?? "PROPOSED";
    const downstream = downstreamClosure(item.id);
    const unestimated = item.estimateValue === null || item.estimateValue <= 0;

    if (downstream.length >= 3) {
      const severity: RoadmapRiskSeverity = unestimated || status === "BLOCKED" ? "HIGH" : "MEDIUM";
      risks.push({
        riskKey: `DEPENDENCY_BOTTLENECK:${item.id}`,
        category: "DEPENDENCY_BOTTLENECK",
        severity,
        title: `Dependency bottleneck: ${item.title}`,
        message: `"${item.title}" blocks ${downstream.length} downstream items; a delay here ripples across the roadmap.`,
        evidenceItemIds: [item.id, ...downstream.slice(0, 8)],
        evidenceRequirementIds: [],
        mitigation: mitigationFor("DEPENDENCY_BOTTLENECK"),
      });
    }

    if (unestimated && status !== "COMPLETED" && status !== "CANCELLED") {
      const severity: RoadmapRiskSeverity =
        (item.priority ?? 0) >= 500 ? "HIGH" : status === "IN_PROGRESS" ? "MEDIUM" : "LOW";
      risks.push({
        riskKey: `UNESTIMATED_WORK:${item.id}`,
        category: "UNESTIMATED_WORK",
        severity,
        title: `Unestimated work: ${item.title}`,
        message: `"${item.title}" has no estimate, so schedule and capacity analysis treats it as zero-duration.`,
        evidenceItemIds: [item.id],
        evidenceRequirementIds: [],
        mitigation: mitigationFor("UNESTIMATED_WORK"),
      });
    }

    if (
      (item.itemType === "FEATURE" || item.itemType === "DELIVERABLE") &&
      status === "PROPOSED" &&
      (reqLinksByItem.get(item.id) ?? []).length === 0
    ) {
      risks.push({
        riskKey: `UNJUSTIFIED_SCOPE:${item.id}`,
        category: "UNJUSTIFIED_SCOPE",
        severity: "LOW",
        title: `Scope without requirement: ${item.title}`,
        message: `"${item.title}" is proposed but linked to no requirement, so its value case is untraceable.`,
        evidenceItemIds: [item.id],
        evidenceRequirementIds: [],
        mitigation: mitigationFor("UNJUSTIFIED_SCOPE"),
      });
    }

    if (
      !item.ownerId &&
      (status === "PLANNED" || status === "IN_PROGRESS" || status === "BLOCKED")
    ) {
      risks.push({
        riskKey: `MISSING_OWNERSHIP:${item.id}`,
        category: "MISSING_OWNERSHIP",
        severity: "MEDIUM",
        title: `Missing owner: ${item.title}`,
        message: `"${item.title}" is ${status.toLowerCase()} but has no owner accountable for it.`,
        evidenceItemIds: [item.id],
        evidenceRequirementIds: [],
        mitigation: mitigationFor("MISSING_OWNERSHIP"),
      });
    }

    if (!item.ownerId && status !== "COMPLETED" && downstream.length > 0) {
      risks.push({
        riskKey: `EXTERNAL_BLOCKER:${item.id}`,
        category: "EXTERNAL_BLOCKER",
        severity: "MEDIUM",
        title: `Unowned blocker: ${item.title}`,
        message: `"${item.title}" blocks ${downstream.length} item(s) but has no owner; treat it as an external dependency risk.`,
        evidenceItemIds: [item.id, ...downstream.slice(0, 8)],
        evidenceRequirementIds: [],
        mitigation: mitigationFor("EXTERNAL_BLOCKER"),
      });
    }
  }

  for (const row of input.overAllocated) {
    const severity: RoadmapRiskSeverity =
      row.availability > 0 && row.load > row.availability * 2 ? "HIGH" : "MEDIUM";
    risks.push({
      riskKey: `CAPACITY_OVERLOAD:${row.userId}:${row.period}`,
      category: "CAPACITY_OVERLOAD",
      severity,
      title: `Capacity overload (${row.period})`,
      message: `Assignee ${row.userId} is loaded ${row.load} against ${row.availability} available in ${row.period}.`,
      evidenceItemIds: [],
      evidenceRequirementIds: [],
      mitigation: mitigationFor("CAPACITY_OVERLOAD"),
    });
  }
  for (const warning of input.capacityWarnings) {
    const period = warning.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "schedule";
    risks.push({
      riskKey: `CAPACITY_OVERLOAD:schedule:${period}`,
      category: "CAPACITY_OVERLOAD",
      severity: "MEDIUM",
      title: `Capacity infeasible (${period})`,
      message: warning,
      evidenceItemIds: [],
      evidenceRequirementIds: [],
      mitigation: mitigationFor("CAPACITY_OVERLOAD"),
    });
  }

  for (const [requirementId, links] of reqLinksByReq) {
    const first = links[0] as RiskRequirementLink;
    const unclear = first.lifecycleStatus !== "APPROVED" || !first.hasDescription;
    if (!unclear) continue;
    const itemIds = [...new Set(links.map((l) => l.itemId))];
    const urgent = itemIds.some((id) => {
      const s = byId.get(id)?.planningStatus ?? "PROPOSED";
      return s === "IN_PROGRESS" || s === "BLOCKED";
    });
    const reason =
      first.lifecycleStatus !== "APPROVED"
        ? `requirement is ${first.lifecycleStatus ?? "in draft"} (not approved)`
        : "requirement has no description";
    risks.push({
      riskKey: `UNCLEAR_REQUIREMENT:${requirementId}`,
      category: "UNCLEAR_REQUIREMENT",
      severity: urgent ? "HIGH" : "MEDIUM",
      title: "Unclear linked requirement",
      message: `Linked requirement ${requirementId} is unclear: ${reason}. It is referenced by ${itemIds.length} roadmap item(s).`,
      evidenceItemIds: itemIds,
      evidenceRequirementIds: [requirementId],
      mitigation: mitigationFor("UNCLEAR_REQUIREMENT"),
    });
  }

  for (const conflict of input.conflicts) {
    const item = byId.get(conflict.itemId);
    const severity: RoadmapRiskSeverity = conflict.kind === "DEPENDENCY_CYCLE" ? "MEDIUM" : "HIGH";
    risks.push({
      riskKey: `SCHEDULE_CONFLICT:${conflict.itemId}:${conflict.kind}`,
      category: "SCHEDULE_CONFLICT",
      severity,
      title: `Schedule conflict: ${item?.title ?? conflict.itemId}`,
      message: conflict.message,
      evidenceItemIds: [conflict.itemId],
      evidenceRequirementIds: [],
      mitigation: mitigationFor("SCHEDULE_CONFLICT"),
    });
  }

  for (const stale of input.staleLinks) {
    const item = byId.get(stale.itemId);
    risks.push({
      riskKey: `STALE_LINK:${stale.itemId}:${stale.requirementId}`,
      category: "STALE_LINK",
      severity: "MEDIUM",
      title: `Stale link: ${item?.title ?? stale.itemId}`,
      message: `"${item?.title ?? stale.itemId}" was linked to "${stale.requirementTitle}" before its latest change; the item may no longer match the requirement.`,
      evidenceItemIds: [stale.itemId],
      evidenceRequirementIds: [stale.requirementId],
      mitigation: mitigationFor("STALE_LINK"),
    });
  }

  if (input.roadmapHypothetical) {
    risks.push({
      riskKey: "UNVALIDATED_ASSUMPTION:roadmap",
      category: "UNVALIDATED_ASSUMPTION",
      severity: "MEDIUM",
      title: `Unvalidated assumptions: ${input.roadmapTitle}`,
      message: `Roadmap "${input.roadmapTitle}" is marked hypothetical; its dates rest on unvalidated assumptions.`,
      evidenceItemIds: [],
      evidenceRequirementIds: [],
      mitigation: mitigationFor("UNVALIDATED_ASSUMPTION"),
    });
  }

  return risks;
}
