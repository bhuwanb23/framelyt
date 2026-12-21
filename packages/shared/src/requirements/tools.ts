import { z } from "zod";
import { agentModeSchema } from "../agent.js";
import { idSchema } from "../schemas.js";
import {
  acceptanceCriterionSchema,
  requirementDtoSchema,
  requirementLifecycleSchema,
  requirementPrioritySchema,
  requirementScopeSchema,
  requirementTypeSchema,
} from "./core.js";
import {
  dedupeKindSchema,
  dependencyTypeSchema,
  requirementDependenciesSchema,
  requirementQualityFindingSchema,
} from "./intelligence.js";

// Stage 3.8.14: AI agent requirements operations. Tool contracts on the
// existing Ask/Plan/Agent runtime modes — Ask reads only, Plan proposes,
// Agent writes drafts/proposals only. Every call is audited server-side;
// nothing an agent does mutates approved state directly.

// ---- inputs (validated per tool) ----

const emptyInput = z.object({}).strict();

export const requirementSearchToolInputSchema = z
  .object({
    query: z.string().trim().max(300).optional(),
    scope: requirementScopeSchema.optional(),
    lifecycle: requirementLifecycleSchema.optional(),
    reqType: requirementTypeSchema.optional(),
  })
  .strict();

export const requirementReadToolInputSchema = z.object({ requirementId: idSchema }).strict();

const shortText = z.string().trim().min(1).max(300);
const longText = z.string().trim().min(1).max(4000);

export const requirementCreateDraftToolInputSchema = z
  .object({
    title: shortText,
    description: longText,
    reqType: requirementTypeSchema.optional(),
    rationale: z.string().trim().max(4000).optional(),
    parentId: idSchema.nullable().optional(),
  })
  .strict();

export const requirementProposeUpdateToolInputSchema = z
  .object({
    requirementId: idSchema,
    title: shortText.optional(),
    description: longText.optional(),
    rationale: z.string().trim().max(4000).nullable().optional(),
    scope: requirementScopeSchema.optional(),
    priority: requirementPrioritySchema.nullable().optional(),
  })
  .strict();

export const requirementIdToolInputSchema = z.object({ requirementId: idSchema }).strict();

export const requirementProposeRelationshipToolInputSchema = z
  .object({
    requirementId: idSchema,
    targetId: idSchema,
    type: dependencyTypeSchema,
    explanation: z.string().trim().max(1000).optional(),
  })
  .strict();

export const requirementRequestReviewToolInputSchema = z
  .object({
    requirementId: idSchema,
    rationale: z.string().trim().max(1000).optional(),
  })
  .strict();

export const REQUIREMENT_TOOL_INPUT_SCHEMAS = {
  "requirement.search": requirementSearchToolInputSchema,
  "requirement.read": requirementReadToolInputSchema,
  "requirement.create_draft": requirementCreateDraftToolInputSchema,
  "requirement.propose_update": requirementProposeUpdateToolInputSchema,
  "requirement.generate_criteria": requirementIdToolInputSchema,
  "requirement.analyze_quality": requirementIdToolInputSchema,
  "requirement.detect_duplicates": emptyInput,
  "requirement.detect_conflicts": emptyInput,
  "requirement.get_dependencies": requirementIdToolInputSchema,
  "requirement.propose_relationship": requirementProposeRelationshipToolInputSchema,
  "requirement.request_review": requirementRequestReviewToolInputSchema,
} as const;

export const REQUIREMENT_TOOL_NAMES = [
  "requirement.search",
  "requirement.read",
  "requirement.create_draft",
  "requirement.propose_update",
  "requirement.generate_criteria",
  "requirement.analyze_quality",
  "requirement.detect_duplicates",
  "requirement.detect_conflicts",
  "requirement.get_dependencies",
  "requirement.propose_relationship",
  "requirement.request_review",
] as const;
export type RequirementToolName = (typeof REQUIREMENT_TOOL_NAMES)[number];
export const requirementToolNameSchema = z.enum(REQUIREMENT_TOOL_NAMES);

/** Raw tool-call envelope; `input` is validated per tool by the service. */
export const requirementToolCallSchema = z
  .object({
    tool: requirementToolNameSchema,
    mode: agentModeSchema,
    input: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type RequirementToolCall = z.infer<typeof requirementToolCallSchema>;

// ---- results ----

export const requirementToolPairSchema = z
  .object({
    aKey: z.string(),
    bKey: z.string(),
    aTitle: z.string(),
    bTitle: z.string(),
    kind: dedupeKindSchema,
    confidence: z.number().min(0).max(1),
    similarity: z.number().min(0).max(1),
    explanation: z.string(),
  })
  .strict();
export type RequirementToolPair = z.infer<typeof requirementToolPairSchema>;

const proposalPatchSchema = z
  .object({
    title: z.string().optional(),
    description: z.string().optional(),
    rationale: z.string().nullable().optional(),
    scope: requirementScopeSchema.optional(),
    priority: requirementPrioritySchema.nullable().optional(),
  })
  .strict();

function envelope<T extends z.ZodTypeAny>(tool: RequirementToolName, result: T) {
  return z
    .object({ tool: z.literal(tool), mode: agentModeSchema, applied: z.boolean(), result })
    .strict();
}

export const requirementToolResultSchema = z.discriminatedUnion("tool", [
  envelope(
    "requirement.search",
    z.object({ requirements: z.array(requirementDtoSchema) }).strict(),
  ),
  envelope("requirement.read", z.object({ requirement: requirementDtoSchema }).strict()),
  envelope("requirement.create_draft", z.object({ requirement: requirementDtoSchema }).strict()),
  envelope(
    "requirement.propose_update",
    z.object({ requirement: requirementDtoSchema, proposal: proposalPatchSchema }).strict(),
  ),
  envelope(
    "requirement.generate_criteria",
    z
      .object({
        criteria: z.array(acceptanceCriterionSchema),
        requirement: requirementDtoSchema,
      })
      .strict(),
  ),
  envelope(
    "requirement.analyze_quality",
    z
      .object({
        findings: z.array(requirementQualityFindingSchema),
        deterministicCount: z.number().int().min(0),
        aiCount: z.number().int().min(0),
        summary: z.string(),
      })
      .strict(),
  ),
  envelope(
    "requirement.detect_duplicates",
    z.object({ pairs: z.array(requirementToolPairSchema) }).strict(),
  ),
  envelope(
    "requirement.detect_conflicts",
    z.object({ pairs: z.array(requirementToolPairSchema) }).strict(),
  ),
  envelope(
    "requirement.get_dependencies",
    z.object({ dependencies: requirementDependenciesSchema }).strict(),
  ),
  envelope(
    "requirement.propose_relationship",
    z
      .object({
        proposal: z
          .object({
            sourceKey: z.string(),
            targetKey: z.string(),
            type: dependencyTypeSchema,
            explanation: z.string().nullable(),
          })
          .strict(),
      })
      .strict(),
  ),
  envelope("requirement.request_review", z.object({ requirement: requirementDtoSchema }).strict()),
]);
export type RequirementToolResult = z.infer<typeof requirementToolResultSchema>;
