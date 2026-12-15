import type { AgentRunDto, AgentRunSummaryDto, AgentStep, JobRecord } from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.1.2: bottom panel data. Read only. Every call is checked on the backend. */

export type { JobRecord };

/** The API returns the shared JobRecord. One shape, no second copy. */
export type JobRow = JobRecord;

export type ProjectEventRow = {
  id: string;
  type: string;
  title?: string;
  createdAt: string;
  [key: string]: unknown;
};

export function listProjectEvents(projectId: string): Promise<ProjectEventRow[]> {
  return apiFetch<ProjectEventRow[]>(`/projects/${projectId}/events`);
}

export function listJobs(): Promise<JobRow[]> {
  return apiFetch<JobRow[]>("/jobs");
}

export function getApiHealth(): Promise<{ status: string; timestamp: string }> {
  return apiFetch("/health/ready");
}

// 3.1.10: status center data. Runs, full diagnostics, job submit/retry.

export type DiagnosticsRow = {
  status: string;
  checks: Record<string, string>;
  queue: string;
  timestamp: string;
};

export function listProjectRuns(projectId: string): Promise<AgentRunSummaryDto[]> {
  return apiFetch<AgentRunSummaryDto[]>(`/projects/${projectId}/agent-runs`);
}

export function getRunDetail(runId: string): Promise<AgentRunDto> {
  return apiFetch<AgentRunDto>(`/agent-runs/${runId}`);
}

export function retryAgentRun(run: AgentRunDto | AgentRunSummaryDto): Promise<AgentRunDto> {
  const steps: AgentStep[] = [];
  const events = "events" in run ? run.events : [];
  for (const event of events) {
    if (event.type !== "TOOL_CALL" || !event.tool) continue;
    const input =
      event.input && typeof event.input === "object" && !Array.isArray(event.input)
        ? (event.input as Record<string, unknown>)
        : {};
    steps.push({ tool: event.tool, input });
  }
  if (steps.length === 0) steps.push({ tool: "project.read", input: {} });
  return apiFetch<AgentRunDto>(`/projects/${run.projectId}/agent-runs/async`, {
    method: "POST",
    body: JSON.stringify({ mode: run.mode, prompt: run.prompt, steps }),
  });
}

export function getDiagnostics(): Promise<DiagnosticsRow> {
  return apiFetch<DiagnosticsRow>("/health/diagnostics");
}

export function submitDiagnosticPing(): Promise<JobRecord> {
  return apiFetch<JobRecord>("/jobs/diagnostic", { method: "POST", body: JSON.stringify({}) });
}

export function retryJob(job: JobRecord): Promise<JobRecord> {
  const path = job.type === "diagnostic.fail" ? "/jobs/diagnostic-fail" : "/jobs/diagnostic";
  const payload =
    job.payload && typeof job.payload === "object" && !Array.isArray(job.payload)
      ? (job.payload as Record<string, unknown>)
      : {};
  return apiFetch<JobRecord>(path, { method: "POST", body: JSON.stringify(payload) });
}
