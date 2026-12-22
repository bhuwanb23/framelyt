/**
 * Stage 3.9.1: roadmap domain events (audit actions). Values are the audit
 * `action` strings written by the API services, mirroring
 * `REQUIREMENT_EVENT` from the 3.8 requirements domain.
 */
export const ROADMAP_EVENT = {
  created: "roadmap.created",
  updated: "roadmap.updated",
  approved: "roadmap.approved",
  itemCreated: "roadmap.item.created",
  itemUpdated: "roadmap.item.updated",
  milestoneChanged: "roadmap.milestone.changed",
  scenarioCreated: "roadmap.scenario.created",
  dependencyChanged: "roadmap.dependency.changed",
} as const;

export type RoadmapEvent = (typeof ROADMAP_EVENT)[keyof typeof ROADMAP_EVENT];
