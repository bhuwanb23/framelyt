import type { AgentEventDto, AgentRunDto, CreateAgentRunInput } from "@onesource/shared";
import { apiFetch } from "../api-client";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export function startAgentRun(projectId: string, input: CreateAgentRunInput): Promise<AgentRunDto> {
  return apiFetch<AgentRunDto>(`/projects/${projectId}/agent-runs/async`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getAgentRun(runId: string): Promise<AgentRunDto> {
  return apiFetch<AgentRunDto>(`/agent-runs/${runId}`);
}

export function cancelAgentRun(runId: string): Promise<AgentRunDto> {
  return apiFetch<AgentRunDto>(`/agent-runs/${runId}/cancel`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function streamAgentEvents(
  runId: string,
  onEvent: (event: AgentEventDto) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/agent-runs/${runId}/stream`, {
    credentials: "include",
    headers: { Accept: "text/event-stream" },
    signal,
  });
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? "Could not connect to the agent event stream");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const data = frame
          .split("\n")
          .find((line) => line.startsWith("data:"))
          ?.slice("data:".length)
          .trim();
        if (!data) continue;
        onEvent(JSON.parse(data) as AgentEventDto);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** Compatibility helper for callers that need one read-only project run. */
export function runAsk(projectId: string): Promise<AgentRunDto> {
  return apiFetch<AgentRunDto>(`/projects/${projectId}/agent-runs`, {
    method: "POST",
    body: JSON.stringify({
      mode: "ASK",
      prompt: "Read the project",
      steps: [{ tool: "project.read", input: {} }],
    }),
  });
}
