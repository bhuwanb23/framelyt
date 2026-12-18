import type { CanvasType } from "./types.js";
import type { CanvasConversionKind } from "./ai.js";
import type { DocumentType } from "../documents.js";

/**
 * 3.6.13 visual-to-artifact conversion registry (pure data). Each kind
 * maps a canvas shape to the Document type its draft becomes; the
 * API engine (canvas-conversion.service) reads the same registry, so
 * the web Convert menu and the server can never disagree on what a
 * mind map converts to. Sticky clusters convert from any canvas when
 * the selection is sticky notes (selection-driven, not type-driven).
 */

export interface CanvasConversionDefinition {
  kind: CanvasConversionKind;
  title: string;
  description: string;
  documentType: DocumentType;
  /** Canvas types this conversion applies to (empty = selection-driven). */
  sourceCanvasTypes: readonly CanvasType[];
  /** Guidance appended to the generation prompt for this conversion. */
  guidance: string;
}

export const CANVAS_CONVERSIONS: readonly CanvasConversionDefinition[] = [
  {
    kind: "FEATURE_LIST",
    title: "Feature list",
    description: "Turn a mind map into a structured feature list document.",
    documentType: "FEATURE_SPEC",
    sourceCanvasTypes: ["MIND_MAP"],
    guidance:
      "List features hierarchically from the mind-map branches; keep each branch as a feature heading.",
  },
  {
    kind: "USER_STORIES",
    title: "User stories",
    description: "Turn a user flow into user stories in As-a/I-want/So-that form.",
    documentType: "USER_STORIES",
    sourceCanvasTypes: ["USER_FLOW", "USER_JOURNEY", "FLOWCHART"],
    guidance: "Write one user story per flow step or journey stage, with acceptance criteria.",
  },
  {
    kind: "FUNCTIONAL_REQUIREMENTS",
    title: "Functional requirements",
    description: "Turn a process diagram into functional requirements.",
    documentType: "FEATURE_SPEC",
    sourceCanvasTypes: ["PROCESS_MAP", "FLOWCHART"],
    guidance: "Express each process step as a testable functional requirement.",
  },
  {
    kind: "OPPORTUNITY_ASSESSMENT",
    title: "Opportunity assessment",
    description: "Turn an opportunity tree into an opportunity assessment.",
    documentType: "BUSINESS_CASE",
    sourceCanvasTypes: ["OPPORTUNITY_TREE"],
    guidance: "Assess each opportunity branch: evidence, impact, confidence, and next step.",
  },
  {
    kind: "TECH_SPEC",
    title: "Technical specification draft",
    description: "Turn an architecture diagram into a technical specification draft.",
    documentType: "TECHNICAL_SPEC",
    sourceCanvasTypes: ["ARCHITECTURE"],
    guidance: "Describe each component, its responsibilities, and its connections as interfaces.",
  },
  {
    kind: "ROADMAP_CANDIDATES",
    title: "Roadmap candidates",
    description: "Turn a dependency graph into roadmap candidates ordered by dependency.",
    documentType: "RELEASE_PLAN",
    sourceCanvasTypes: ["DEPENDENCY_GRAPH"],
    guidance: "Order candidates so dependencies come before dependents; flag blockers explicitly.",
  },
  {
    kind: "RESEARCH_THEMES",
    title: "Research themes",
    description: "Turn a sticky-note cluster into research themes with supporting notes.",
    documentType: "RESEARCH_REPORT",
    sourceCanvasTypes: [],
    guidance: "Group the notes into themes; list the supporting notes under each theme verbatim.",
  },
  {
    kind: "IMPROVEMENT_OPPORTUNITIES",
    title: "Improvement opportunities",
    description: "Turn a journey map into product improvement opportunities.",
    documentType: "PRODUCT_BRIEF",
    sourceCanvasTypes: ["USER_JOURNEY"],
    guidance:
      "For each journey stage name the pain point and the improvement opportunity it implies.",
  },
];

export function getCanvasConversion(
  kind: CanvasConversionKind,
): CanvasConversionDefinition | undefined {
  return CANVAS_CONVERSIONS.find((c) => c.kind === kind);
}

export function conversionKindsForCanvasType(canvasType: string): CanvasConversionDefinition[] {
  return CANVAS_CONVERSIONS.filter((c) => c.sourceCanvasTypes.includes(canvasType as CanvasType));
}

/** Selection-driven kinds (sticky clusters) are offered on any canvas. */
export const SELECTION_CONVERSION_KINDS: readonly CanvasConversionKind[] = ["RESEARCH_THEMES"];
