import type { RoadmapTemplateDefinition, RoadmapTemplateKey } from "@onesource/shared";

/**
 * Stage 3.9.4: built-in roadmap templates. A template is deterministic
 * scaffolding (items + hierarchy + horizon) applied through the normal
 * create services — titles are starting points the user edits freely.
 * Custom templates (saved per project) live in the roadmap_templates table
 * and share this definition shape.
 */
export const BUILTIN_ROADMAP_TEMPLATES: Record<RoadmapTemplateKey, RoadmapTemplateDefinition> = {
  NOW_NEXT_LATER: {
    items: [
      { title: "Now", itemType: "INITIATIVE", nowNextLater: "NOW" },
      { title: "Next", itemType: "INITIATIVE", nowNextLater: "NEXT" },
      { title: "Later", itemType: "INITIATIVE", nowNextLater: "LATER" },
    ],
  },
  QUARTERLY: {
    planningHorizon: "YEAR",
    items: [
      { title: "Q1", itemType: "INITIATIVE" },
      { title: "Q2", itemType: "INITIATIVE" },
      { title: "Q3", itemType: "INITIATIVE" },
      { title: "Q4", itemType: "INITIATIVE" },
    ],
  },
  MVP: {
    planningHorizon: "QUARTER",
    items: [
      { title: "MVP scope", itemType: "INITIATIVE" },
      { title: "MVP Alpha", itemType: "MILESTONE", parentIndex: 0 },
      { title: "MVP Beta", itemType: "MILESTONE", parentIndex: 0 },
    ],
  },
  RELEASE: {
    items: [
      { title: "Release 1.0", itemType: "RELEASE" },
      { title: "Release 1.1", itemType: "RELEASE" },
    ],
  },
  GOAL_BASED: {
    items: [
      { title: "Grow adoption", itemType: "INITIATIVE" },
      { title: "Launch MVP", itemType: "INITIATIVE" },
      { title: "Scale the platform", itemType: "INITIATIVE" },
    ],
  },
  FEATURE: {
    items: [
      { title: "Core features", itemType: "INITIATIVE" },
      { title: "Feature A", itemType: "FEATURE", parentIndex: 0 },
      { title: "Feature B", itemType: "FEATURE", parentIndex: 0 },
    ],
  },
  TECHNOLOGY: {
    items: [
      { title: "Tech foundations", itemType: "INITIATIVE" },
      { title: "Platform hardening", itemType: "FEATURE", parentIndex: 0 },
      { title: "Developer experience", itemType: "FEATURE", parentIndex: 0 },
    ],
  },
  EXPERIMENT: {
    items: [
      { title: "Experiments", itemType: "INITIATIVE" },
      { title: "Experiment backlog", itemType: "FEATURE", parentIndex: 0 },
    ],
  },
  PRODUCT_LAUNCH: {
    items: [
      { title: "Launch", itemType: "INITIATIVE" },
      { title: "Private beta", itemType: "MILESTONE", parentIndex: 0 },
      { title: "Public launch", itemType: "RELEASE", parentIndex: 0 },
    ],
  },
};
