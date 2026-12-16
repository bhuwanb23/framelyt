import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { agentModeSchema } from "./agent.js";
import { contextHistoryMessageSchema, contextSourceSchema } from "./context.js";
import { usageSchema } from "./ai.js";

// Phase 3.2.1: AI chat contracts. One endpoint, three modes.
// ASK is built in 3.2.1. PLAN and AGENT extend this shape in 3.2.5/3.2.6.

export const chatModeSchema = agentModeSchema;
export type ChatMode = z.infer<typeof chatModeSchema>;

export const chatMessageRoleSchema = z.enum(["user", "assistant", "tool"]);
export type ChatMessageRole = z.infer<typeof chatMessageRoleSchema>;

export const uncertaintyLevelSchema = z.enum(["low", "medium", "high"]);
export type UncertaintyLevel = z.infer<typeof uncertaintyLevelSchema>;

export const sendChatRequestSchema = z
  .object({
    mode: chatModeSchema,
    prompt: z.string().trim().min(1).max(8000),
    // 3.2.2: explicit title when this send creates the conversation.
    title: z.string().trim().min(1).max(120).optional(),
    conversationId: idSchema.optional(),
    selectedEntityIds: z.array(idSchema).max(20).optional(),
    selectedArtifactId: idSchema.optional(),
    history: z.array(contextHistoryMessageSchema).max(50).optional(),
  })
  .strict();
export type SendChatRequestInput = z.infer<typeof sendChatRequestSchema>;

export const chatConversationDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  workspaceId: idSchema,
  title: z.string(),
  // 3.2.2: last mode used in this conversation. Turns inside keep their own mode.
  mode: chatModeSchema,
  archivedAt: timestampSchema.nullable(),
  parentId: idSchema.nullable(),
  messageCount: z.number().int().min(0),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ChatConversationDto = z.infer<typeof chatConversationDtoSchema>;

// 3.2.5: Plan Mode structure. Each step is a small contract: what to do,
// what it depends on, which tools it needs, what it outputs, its risks,
// how we know it is done, and an effort estimate with uncertainty.
export const planEffortSchema = z.object({
  estimate: z.string().trim().min(1).max(80),
  uncertainty: uncertaintyLevelSchema,
});
export type PlanEffort = z.infer<typeof planEffortSchema>;

export const chatPlanStepSchema = z.object({
  id: z.string().trim().min(1).max(40),
  objective: z.string().trim().min(1).max(400),
  dependencies: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  requiredTools: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
  expectedOutput: z.string().trim().min(1).max(500),
  risks: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  completionCondition: z.string().trim().min(1).max(500),
  effort: planEffortSchema,
  // Arguments for the primary tool when the approved plan is sent to Agent.
  toolInput: z.record(z.string(), z.unknown()).optional(),
});
export type ChatPlanStep = z.infer<typeof chatPlanStepSchema>;

export const chatPlanSchema = z.object({
  summary: z.string().trim().max(1000).optional(),
  assumptions: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  risks: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  steps: z.array(chatPlanStepSchema).min(1).max(10),
});
export type ChatPlan = z.infer<typeof chatPlanSchema>;

export const chatPlanStatusSchema = z.enum(["PROPOSED", "APPROVED", "DISCARDED"]);
export type ChatPlanStatus = z.infer<typeof chatPlanStatusSchema>;

export const updatePlanRequestSchema = z.object({ plan: chatPlanSchema }).strict();
export type UpdatePlanRequestInput = z.infer<typeof updatePlanRequestSchema>;

export const chatMessageDtoSchema = z.object({
  id: idSchema,
  conversationId: idSchema,
  role: chatMessageRoleSchema,
  mode: chatModeSchema,
  content: z.string(),
  runId: idSchema.nullable(),
  sources: z.array(contextSourceSchema),
  uncertainty: uncertaintyLevelSchema,
  plan: chatPlanSchema.nullable(),
  // 3.2.5: PROPOSED until a person approves or discards the plan.
  planStatus: chatPlanStatusSchema.nullable().optional(),
  // 3.2.2: structured blocks, tool-call refs, execution metadata.
  blocks: z.array(z.record(z.string(), z.unknown())),
  toolCalls: z.array(z.record(z.string(), z.unknown())),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: timestampSchema,
});
export type ChatMessageDto = z.infer<typeof chatMessageDtoSchema>;

export const sendChatResponseSchema = z.object({
  conversation: chatConversationDtoSchema,
  userMessage: chatMessageDtoSchema,
  assistantMessage: chatMessageDtoSchema,
  provider: z.string(),
  model: z.string(),
  usage: usageSchema,
});
export type SendChatResponse = z.infer<typeof sendChatResponseSchema>;

// 3.2.2: conversation management contracts.

export const createConversationSchema = z
  .object({
    projectId: idSchema,
    title: z.string().trim().min(1).max(120).optional(),
  })
  .strict();
export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export const updateConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    archived: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.title !== undefined || value.archived !== undefined, {
    message: "Nothing to update",
  });
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;

export const conversationDetailSchema = z.object({
  conversation: chatConversationDtoSchema,
  messages: z.array(chatMessageDtoSchema),
});
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;
