// Stage 3.8.1.4: Requirements domain events (audit action names).

export const REQUIREMENT_EVENT = {
  created: "requirement.created",
  updated: "requirement.updated",
  submitted: "requirement.submitted",
  approved: "requirement.approved",
  rejected: "requirement.rejected",
  superseded: "requirement.superseded",
  archived: "requirement.archived",
  dependencyChanged: "requirement.dependency.changed",
  agentTool: "requirement.agent_tool",
} as const;

export type RequirementEventName = (typeof REQUIREMENT_EVENT)[keyof typeof REQUIREMENT_EVENT];

export const REQUIREMENT_EVENTS: RequirementEventName[] = [
  REQUIREMENT_EVENT.created,
  REQUIREMENT_EVENT.updated,
  REQUIREMENT_EVENT.submitted,
  REQUIREMENT_EVENT.approved,
  REQUIREMENT_EVENT.rejected,
  REQUIREMENT_EVENT.superseded,
  REQUIREMENT_EVENT.archived,
  REQUIREMENT_EVENT.dependencyChanged,
  REQUIREMENT_EVENT.agentTool,
];
