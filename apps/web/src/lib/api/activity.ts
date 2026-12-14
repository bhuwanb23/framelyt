import { apiFetch } from "../api-client";

/** 3.1.2: bottom panel data. Read only. Every call is checked on the backend. */

export type ProjectEventRow = {
  id: string;
  type: string;
  title?: string;
  createdAt: string;
  [key: string]: unknown;
};

export type JobRow = {
  id: string;
  name?: string;
  status?: string;
  createdAt?: string;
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
