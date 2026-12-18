import type {
  CreateResearchFindingInput,
  CreateResearchRequestInput,
  CreateResearchSourceInput,
  ResearchFinding,
  ResearchConnectorInfo,
  ResearchPlanDto,
  ResearchPlanEditRequestInput,
  ResearchRunDto,
  ResearchSessionDetail,
  ResearchSource,
  UpdateResearchRequestInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

/** 3.5.2/3.5.3: Research Studio API client. */

export function createResearchSession(
  projectId: string,
  input: CreateResearchRequestInput,
): Promise<ResearchSessionDetail> {
  return apiFetch<ResearchSessionDetail>(`/projects/${projectId}/research`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listResearchSessions(projectId: string): Promise<ResearchSessionDetail[]> {
  return apiFetch<ResearchSessionDetail[]>(`/projects/${projectId}/research`);
}

export function getResearchSession(sessionId: string): Promise<ResearchSessionDetail> {
  return apiFetch<ResearchSessionDetail>(`/research/${sessionId}`);
}

export function updateResearchSession(
  sessionId: string,
  input: UpdateResearchRequestInput,
): Promise<ResearchSessionDetail> {
  return apiFetch<ResearchSessionDetail>(`/research/${sessionId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function planResearchSession(sessionId: string): Promise<ResearchPlanDto> {
  return apiFetch<ResearchPlanDto>(`/research/${sessionId}/plan`, { method: "POST" });
}

export function editResearchPlan(
  sessionId: string,
  input: ResearchPlanEditRequestInput,
): Promise<ResearchPlanDto> {
  return apiFetch<ResearchPlanDto>(`/research/${sessionId}/plan`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function listResearchConnectors(): Promise<ResearchConnectorInfo[]> {
  return apiFetch<ResearchConnectorInfo[]>("/research/connectors");
}

export function createResearchRun(sessionId: string): Promise<ResearchRunDto> {
  return apiFetch<ResearchRunDto>(`/research/${sessionId}/runs`, { method: "POST" });
}

export function listResearchRuns(sessionId: string): Promise<ResearchRunDto[]> {
  return apiFetch<ResearchRunDto[]>(`/research/${sessionId}/runs`);
}

export function listResearchSources(sessionId: string): Promise<ResearchSource[]> {
  return apiFetch<ResearchSource[]>(`/research/${sessionId}/sources`);
}

export function addResearchSource(
  sessionId: string,
  input: CreateResearchSourceInput,
): Promise<ResearchSource> {
  return apiFetch<ResearchSource>(`/research/${sessionId}/sources`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listResearchFindings(sessionId: string): Promise<ResearchFinding[]> {
  return apiFetch<ResearchFinding[]>(`/research/${sessionId}/findings`);
}

export function addResearchFinding(
  sessionId: string,
  input: CreateResearchFindingInput,
): Promise<ResearchFinding> {
  return apiFetch<ResearchFinding>(`/research/${sessionId}/findings`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function saveFindingToBrain(sessionId: string, findingId: string): Promise<ResearchFinding> {
  return apiFetch<ResearchFinding>(`/research/${sessionId}/findings/${findingId}/save-to-brain`, {
    method: "POST",
  });
}
