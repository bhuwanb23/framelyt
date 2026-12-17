import type {
  AgentRunDto,
  ChatContextSummaryDto,
  ChatStreamCancelDto,
  ChatStreamEventDto,
  ChatConversationDto,
  ChatMessageDto,
  ChatPlan,
  ConversationDetail,
  ConversationMemoryDto,
  DeleteConversationMemoryDto,
  InspectContextRequestInput,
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

/**
 * 3.2.9: start a streaming turn. Returns the placeholder pair immediately;
 * generation continues server-side and is followed with streamChatEvents.
 */
export function startChatStream(
  projectId: string,
  input: SendChatRequestInput,
  signal?: AbortSignal,
): Promise<SendChatResponse> {
  return apiFetch<SendChatResponse>(`/projects/${projectId}/chat/stream`, {
    method: "POST",
    body: JSON.stringify(input),
    signal,
  });
}

/** 3.2.9: cancel an in-flight generation. Partial text is kept server-side. */
export function cancelChatStream(
  projectId: string,
  messageId: string,
): Promise<ChatStreamCancelDto> {
  return apiFetch<ChatStreamCancelDto>(`/projects/${projectId}/chat/messages/${messageId}/cancel`, {
    method: "POST",
  });
}

/**
 * 3.2.9: follow one assistant message stream over SSE. Replays persisted
 * events after `after` and resolves when the stream completes. Reconnect
 * by calling again with the last seen seq — the server dedupes by seq.
 */
export async function streamChatEvents(
  projectId: string,
  messageId: string,
  options: {
    after?: number;
    signal?: AbortSignal;
    onEvent: (event: ChatStreamEventDto) => void;
  },
): Promise<void> {
  const query = options.after !== undefined ? `?after=${options.after}` : "";
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";
  const res = await fetch(
    `${apiBase}/projects/${projectId}/chat/messages/${messageId}/stream${query}`,
    { headers: { Accept: "text/event-stream" }, credentials: "include", signal: options.signal },
  );
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new Error(detail || `Stream failed (${res.status}).`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handleFrame = (frame: string): void => {
    const dataLines = frame
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) return;
    try {
      options.onEvent(JSON.parse(dataLines.join("\n")) as ChatStreamEventDto);
    } catch {
      // A malformed frame is skipped; the next poll/replay resyncs by seq.
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // SSE frames end with a blank line (CRLF or LF depending on the server).
    let match = buffer.match(/\r\n\r\n|\n\n/);
    while (match) {
      handleFrame(buffer.slice(0, match.index));
      buffer = buffer.slice((match.index ?? 0) + match[0].length);
      match = buffer.match(/\r\n\r\n|\n\n/);
    }
  }
  if (buffer.trim()) handleFrame(buffer);
}

/** 3.2.7: pre-send context inspection. No model call, nothing persisted. */
// 3.2.12: conversation memory diagnostics + controls (non-authoritative summary).
export function getConversationMemory(conversationId: string): Promise<ConversationMemoryDto> {
  return apiFetch<ConversationMemoryDto>(`/conversations/${conversationId}/memory`);
}

export function refreshConversationMemory(conversationId: string): Promise<ConversationMemoryDto> {
  return apiFetch<ConversationMemoryDto>(`/conversations/${conversationId}/memory/refresh`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function deleteConversationMemory(
  conversationId: string,
): Promise<DeleteConversationMemoryDto> {
  return apiFetch<DeleteConversationMemoryDto>(`/conversations/${conversationId}/memory`, {
    method: "DELETE",
  });
}

export function previewContext(
  projectId: string,
  input: InspectContextRequestInput,
): Promise<ChatContextSummaryDto> {
  return apiFetch<ChatContextSummaryDto>(`/projects/${projectId}/chat/context-preview`, {
    method: "POST",
    body: JSON.stringify(input),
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
