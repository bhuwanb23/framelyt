import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { agentModeSchema } from "./agent.js";
import { contextHistoryMessageSchema, contextSourceSchema } from "./context.js";
import { usageSchema } from "./ai.js";

// Phase 3.2.1: AI chat contracts. One endpoint, three modes.
// ASK is built in 3.2.1. PLAN and AGENT extend this shape in 3.2.5/3.2.6.

export const chatModeSchema = agentModeSchema;
export type ChatMode = z.infer<typeof chatModeSchema>;

export const chatMessageRoleSchema = z.enum(["user", "assistant"]);
export type ChatMessageRole = z.infer<typeof chatMessageRoleSchema>;

export const uncertaintyLevelSchema = z.enum(["low", "medium", "high"]);
export type UncertaintyLevel = z.infer<typeof uncertaintyLevelSchema>;

export const sendChatRequestSchema = z
  .object({
    mode: chatModeSchema,
    prompt: z.string().trim().min(1).max(8000),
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
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ChatConversationDto = z.infer<typeof chatConversationDtoSchema>;

export const chatPlanStepSchema = z.object({
  tool: z.string(),
  input: z.record(z.string(), z.unknown()).default({}),
});
export type ChatPlanStep = z.infer<typeof chatPlanStepSchema>;

export const chatMessageDtoSchema = z.object({
  id: idSchema,
  conversationId: idSchema,
  role: chatMessageRoleSchema,
  mode: chatModeSchema,
  content: z.string(),
  runId: idSchema.nullable(),
  sources: z.array(contextSourceSchema),
  uncertainty: uncertaintyLevelSchema,
  plan: z.array(chatPlanStepSchema).nullable(),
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
