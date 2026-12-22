import type { CanvasDocument } from "./connection.js";
import type { CanvasRendererType, CanvasType } from "./types.js";
import type { CanvasTemplateSummary } from "./template.js";
import {
  buildDecisionTree,
  buildProcessFlow,
  buildUserFlow,
  buildUserJourney,
} from "./templates-flows.js";
import {
  buildArchitecture,
  buildDependencyMap,
  buildServiceBlueprint,
  buildStakeholderMap,
} from "./templates-maps.js";
import {
  buildExperienceMap,
  buildImpactEffortMatrix,
  buildMindMap,
  buildOpportunityTree,
} from "./templates-strategy.js";

/**
 * 3.6.7 template registry. Twelve pure builders (flows, maps,
 * strategy) returning validated CanvasDocuments via the shared
 * 3.6.4 layout. The API instantiates by id through the same
 * validated save path as user edits; the web gallery imports this
 * registry directly for instant previews (same code, same output).
 */
export interface CanvasTemplateDefinition {
  id: string;
  title: string;
  description: string;
  canvasType: CanvasType;
  rendererType: CanvasRendererType;
  build: () => CanvasDocument;
}

export const CANVAS_TEMPLATES: CanvasTemplateDefinition[] = [
  {
    id: "user-journey",
    title: "User journey",
    description: "Lifecycle stages from discovery to advocacy, with emotion notes.",
    canvasType: "USER_JOURNEY",
    rendererType: "STRUCTURED_SVG",
    build: buildUserJourney,
  },
  {
    id: "user-flow",
    title: "User flow",
    description: "Screen-to-screen flow with a decision branch and recovery loop.",
    canvasType: "USER_FLOW",
    rendererType: "STRUCTURED_SVG",
    build: buildUserFlow,
  },
  {
    id: "process-flow",
    title: "Process flow",
    description: "Operational process with review, rework loop, and publish step.",
    canvasType: "PROCESS_MAP",
    rendererType: "STRUCTURED_SVG",
    build: buildProcessFlow,
  },
  {
    id: "decision-tree",
    title: "Decision tree",
    description: "Branching decisions from a root question to terminal outcomes.",
    canvasType: "FLOWCHART",
    rendererType: "STRUCTURED_SVG",
    build: buildDecisionTree,
  },
  {
    id: "feature-dependency-map",
    title: "Feature dependency map",
    description: "Features and platforms ordered by what they depend on.",
    canvasType: "DEPENDENCY_GRAPH",
    rendererType: "STRUCTURED_SVG",
    build: buildDependencyMap,
  },
  {
    id: "product-architecture",
    title: "Product architecture",
    description: "Client, gateway, services, and data stores in layered order.",
    canvasType: "ARCHITECTURE",
    rendererType: "STRUCTURED_SVG",
    build: buildArchitecture,
  },
  {
    id: "stakeholder-map",
    title: "Stakeholder map",
    description: "The product at the center, surrounded by its stakeholders.",
    canvasType: "CUSTOM",
    rendererType: "STRUCTURED_SVG",
    build: buildStakeholderMap,
  },
  {
    id: "service-blueprint",
    title: "Service blueprint",
    description: "Customer actions over frontstage, backstage, and support lanes.",
    canvasType: "CUSTOM",
    rendererType: "STRUCTURED_SVG",
    build: buildServiceBlueprint,
  },
  {
    id: "opportunity-solution-tree",
    title: "Opportunity solution tree",
    description: "Outcome → opportunities → solutions, Teresa Torres style.",
    canvasType: "OPPORTUNITY_TREE",
    rendererType: "STRUCTURED_SVG",
    build: buildOpportunityTree,
  },
  {
    id: "customer-experience-map",
    title: "Customer experience map",
    description: "Stages, actions, and emotion notes across the lifecycle.",
    canvasType: "USER_JOURNEY",
    rendererType: "STRUCTURED_SVG",
    build: buildExperienceMap,
  },
  {
    id: "mind-map",
    title: "Mind map",
    description: "A central idea with branches and subtopics, arranged radially.",
    canvasType: "MIND_MAP",
    rendererType: "STRUCTURED_SVG",
    build: buildMindMap,
  },
  {
    id: "impact-effort-matrix",
    title: "Impact–effort matrix",
    description: "Ideas plotted by impact against effort in four quadrants.",
    canvasType: "CUSTOM",
    rendererType: "STRUCTURED_SVG",
    build: buildImpactEffortMatrix,
  },
];

export function getCanvasTemplate(id: string): CanvasTemplateDefinition | undefined {
  return CANVAS_TEMPLATES.find((template) => template.id === id);
}

export function canvasTemplateSummaries(): CanvasTemplateSummary[] {
  return CANVAS_TEMPLATES.map(({ id, title, description, canvasType, rendererType }) => ({
    id,
    title,
    description,
    canvasType,
    rendererType,
  }));
}
