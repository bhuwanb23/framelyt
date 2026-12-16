import type {
  AgentRunDto,
  ChatConversationDto,
  ChatMessageDto,
  ChatPlan,
  ConversationDetail,
  ModelsResponse,
  SendChatRequestInput,
  SendChatResponse,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

/**
 * 3.2.2: conversation management client. Server history is the source of
 * truth. The browser keeps only the active conversation id, never text.
 */

export function createConversation(
  projectId: string,
  title?: string,
): Promise<ChatConversationDto> {
  return apiFetch<ChatConversationDto>("/conversations", {
    method: "POST",
    body: JSON.stringify(title ? { projectId, title } : { projectId }),
  });
}

export function listConversations(
  projectId: string,
  options?: { limit?: number; archived?: boolean; q?: string },
): Promise<ChatConversationDto[]> {
  const params = new URLSearchParams();
  if (options?.limit !== undefined) params.set("limit", String(options.limit));
  if (options?.archived) params.set("archived", "true");
  if (options?.q) params.set("q", options.q);
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<ChatConversationDto[]>(`/projects/${projectId}/conversations${suffix}`);
}

export function getConversation(conversationId: string): Promise<ConversationDetail> {
  return apiFetch<ConversationDetail>(`/conversations/${conversationId}`);
}

export function listConversationMessages(
  conversationId: string,
  limit?: number,
): Promise<ChatMessageDto[]> {
  const suffix = limit !== undefined ? `?limit=${limit}` : "";
  return apiFetch<ChatMessageDto[]>(`/conversations/${conversationId}/messages${suffix}`);
}

export function updateConversation(
  conversationId: string,
  patch: { title?: string; archived?: boolean },
): Promise<ChatConversationDto> {
  return apiFetch<ChatConversationDto>(`/conversations/${conversationId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function deleteConversation(conversationId: string): Promise<{ id: string; deleted: true }> {
  return apiFetch<{ id: string; deleted: true }>(`/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

/** 3.2.3: real model list for the panel selector. Server still picks the active provider until 3.2.13. */
export function listModels(): Promise<ModelsResponse> {
  return apiFetch<ModelsResponse>("/ai/models");
}

export function sendChat(
  projectId: string,
  input: SendChatRequestInput,
  signal?: AbortSignal,
): Promise<SendChatResponse> {
  return apiFetch<SendChatResponse>(`/projects/${projectId}/chat`, {
    method: "POST",
    body: JSON.stringify(input),
    signal,
  });
}

// 3.2.5: Plan Mode actions. Edit resets an approved plan to PROPOSED.
export function updatePlan(messageId: string, plan: ChatPlan): Promise<ChatMessageDto> {
  return apiFetch<ChatMessageDto>(`/messages/${messageId}/plan`, {
    method: "PATCH",
    body: JSON.stringify({ plan }),
  });
}

export function approvePlan(messageId: string): Promise<ChatMessageDto> {
  return apiFetch<ChatMessageDto>(`/messages/${messageId}/plan/approve`, { method: "POST" });
}

export function discardPlan(messageId: string): Promise<ChatMessageDto> {
  return apiFetch<ChatMessageDto>(`/messages/${messageId}/plan/discard`, { method: "POST" });
}

export function executePlan(messageId: string): Promise<AgentRunDto> {
  return apiFetch<AgentRunDto>(`/messages/${messageId}/plan/execute`, { method: "POST" });
}
