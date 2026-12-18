import type {
  CheckResearchMonitorResponse,
  CreateResearchArtifactsRequestInput,
  CreateResearchArtifactsResponse,
  CreateResearchMonitorRequestInput,
  GenerateResearchReportRequestInput,
  LinkFindingRequestInput,
  LinkFindingResponse,
  ResearchBranchSummary,
  ResearchMonitorDto,
  ResearchReportDto,
  SaveFindingsToBrainRequestInput,
  SaveFindingsToBrainResponse,
  ImportOpportunitiesResponse,
  UpdateResearchMonitorRequestInput,
  ResearchSessionDto,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

/**
 * 3.5.16–3.5.20: Research Studio extension endpoints (reports, brain bulk
 * integration, artifact workflows, monitors, branches). Sibling of
 * research.ts so neither file crosses the ~400-line limit.
 */

// --- 3.5.16 synthesis reports ---
export function generateResearchReport(
  sessionId: string,
  input: GenerateResearchReportRequestInput,
): Promise<ResearchReportDto> {
  return apiFetch<ResearchReportDto>(`/research/${sessionId}/reports`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listResearchReports(sessionId: string): Promise<ResearchReportDto[]> {
  return apiFetch<ResearchReportDto[]>(`/research/${sessionId}/reports`);
}

// --- 3.5.17 Product Brain integration ---
export function saveFindingsToBrain(
  sessionId: string,
  input: SaveFindingsToBrainRequestInput,
): Promise<SaveFindingsToBrainResponse> {
  return apiFetch<SaveFindingsToBrainResponse>(`/research/${sessionId}/findings/save-to-brain`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function linkFinding(
  sessionId: string,
  findingId: string,
  input: LinkFindingRequestInput,
): Promise<LinkFindingResponse> {
  return apiFetch<LinkFindingResponse>(`/research/${sessionId}/findings/${findingId}/link`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function importOpportunitiesToBrain(
  sessionId: string,
): Promise<ImportOpportunitiesResponse> {
  return apiFetch<ImportOpportunitiesResponse>(
    `/research/${sessionId}/opportunities/import-to-brain`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

// --- 3.5.18 research-to-artifact workflows ---
export function createResearchArtifacts(
  sessionId: string,
  input: CreateResearchArtifactsRequestInput,
): Promise<CreateResearchArtifactsResponse> {
  return apiFetch<CreateResearchArtifactsResponse>(`/research/${sessionId}/artifacts`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// --- 3.5.19 continuous monitors ---
export function listResearchMonitors(sessionId: string): Promise<ResearchMonitorDto[]> {
  return apiFetch<ResearchMonitorDto[]>(`/research/${sessionId}/monitors`);
}

export function createResearchMonitor(
  sessionId: string,
  input: CreateResearchMonitorRequestInput,
): Promise<ResearchMonitorDto> {
  return apiFetch<ResearchMonitorDto>(`/research/${sessionId}/monitors`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateResearchMonitor(
  sessionId: string,
  monitorId: string,
  input: UpdateResearchMonitorRequestInput,
): Promise<ResearchMonitorDto> {
  return apiFetch<ResearchMonitorDto>(`/research/${sessionId}/monitors/${monitorId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteResearchMonitor(sessionId: string, monitorId: string): Promise<void> {
  return apiFetch<void>(`/research/${sessionId}/monitors/${monitorId}`, { method: "DELETE" });
}

export function checkResearchMonitor(
  sessionId: string,
  monitorId: string,
): Promise<CheckResearchMonitorResponse> {
  return apiFetch<CheckResearchMonitorResponse>(
    `/research/${sessionId}/monitors/${monitorId}/check`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

// --- 3.5.20 lean branches ---
export function createResearchBranch(
  sessionId: string,
  title?: string,
): Promise<ResearchSessionDto> {
  return apiFetch<ResearchSessionDto>(`/research/${sessionId}/branches`, {
    method: "POST",
    body: JSON.stringify(title ? { title } : {}),
  });
}

export function listResearchBranches(sessionId: string): Promise<ResearchBranchSummary[]> {
  return apiFetch<ResearchBranchSummary[]>(`/research/${sessionId}/branches`);
}
