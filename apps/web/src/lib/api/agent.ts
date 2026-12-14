import type { AgentRunDto } from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.1.1: agent runs only through the Stage 2.6 runtime. Ask is read-only here. */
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
