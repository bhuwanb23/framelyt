import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 2.6: agent runtime contracts.
// Steps are caller-supplied and validated here.
// 3.2.8: model tool-calling exists in the OpenAI-compatible adapter (mocked
// tests prove the wire shape). PLAN steps may name any tool below; writes
// still run only from an approved plan in AGENT mode.

export const agentModeSchema = z.enum(["ASK", "PLAN", "AGENT"]);
export type AgentMode = z.infer<typeof agentModeSchema>;

export const agentRunStateSchema = z.enum([
  "CREATED",
  "QUEUED",
  "RUNNING",
  "WAITING_FOR_APPROVAL",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);
export type AgentRunState = z.infer<typeof agentRunStateSchema>;

export const toolNameSchema = z.enum([
  "workspace.read",
  "project.read",
  "product_entity.search",
  "product_entity.read",
  "artifact.read",
  "artifact.create_draft",
  "artifact.update_draft",
  "knowledge.search",
  // 3.2.8: relationship reads, staged-change proposal, review submission,
  // and guarded read-only web research.
  "relationship.read",
  "change.propose",
  "workflow.submit_review",
  "web.search",
  "web.fetch_page",
  // 3.2.10: service-backed workspace operations. All create DRAFT state.
  "product_entity.create_draft",
  "requirement.propose",
  "evidence.link",
  "research_summary.create_draft",
  "task_candidates.propose",
  "plan.create_draft",
  // 3.4.8: Document Studio agent operations. Writes create drafts or
  // staged proposals only; approved documents are never edited directly.
  "document.create_draft",
  "document.read",
  "document.search",
  "document.generate_section",
  "document.propose_edit",
  "document.insert_block",
  "document.add_reference",
  "document.validate",
  "document.request_review",
  "document.export",
]);
export type ToolName = z.infer<typeof toolNameSchema>;

export const WRITE_TOOLS = [
  "artifact.create_draft",
  "artifact.update_draft",
  "change.propose",
  "workflow.submit_review",
  "product_entity.create_draft",
  "requirement.propose",
  "evidence.link",
  "research_summary.create_draft",
  "task_candidates.propose",
  "plan.create_draft",
  "document.create_draft",
  "document.generate_section",
  "document.propose_edit",
  "document.insert_block",
  "document.add_reference",
  "document.request_review",
] as const;
export type WriteToolName = (typeof WRITE_TOOLS)[number];

export const agentStepSchema = z.object({
  tool: toolNameSchema,
  input: z.record(z.string(), z.unknown()).default({}),
});
export type AgentStep = z.infer<typeof agentStepSchema>;

export const createAgentRunSchema = z
  .object({
    mode: agentModeSchema,
    prompt: z.string().trim().min(1).max(8000),
    // 3.2.13: explicit provider selection (validated for tool-calling
    // capability when either field is provided).
    provider: z.string().trim().min(1).max(60).optional(),
    model: z.string().trim().min(1).max(120).optional(),
    // 3.2.14: async creation idempotency. Repeating a create with the same
    // key returns the original run instead of starting a second execution.
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
    steps: z.array(agentStepSchema).min(1).max(10),
  })
  .strict();
export type CreateAgentRunInput = z.infer<typeof createAgentRunSchema>;

export const agentEventDtoSchema = z.object({
  id: idSchema,
  runId: idSchema,
  seq: z.number().int().min(1),
  type: z.enum(["STATE", "TOOL_CALL", "TOOL_RESULT", "ERROR"]),
  tool: toolNameSchema.nullable(),
  status: z.enum(["ok", "error", "skipped"]),
  message: z.string(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  createdAt: timestampSchema,
});
export type AgentEventDto = z.infer<typeof agentEventDtoSchema>;

export const agentRunDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  workspaceId: idSchema,
  mode: agentModeSchema,
  state: agentRunStateSchema,
  prompt: z.string(),
  provider: z.string().nullable(),
  model: z.string(),
  toolCallCount: z.number().int().min(0),
  error: z.string().nullable(),
  result: z.unknown(),
  events: z.array(agentEventDtoSchema),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type AgentRunDto = z.infer<typeof agentRunDtoSchema>;

export const agentRunSummarySchema = agentRunDtoSchema.omit({ events: true });
export type AgentRunSummaryDto = z.infer<typeof agentRunSummarySchema>;
