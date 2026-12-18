import type {
  AcquireResearchSourceRequestInput,
  CreateResearchClaimInput,
  CreateResearchFindingInput,
  CreateResearchRequestInput,
  CreateResearchSourceInput,
  CompetitorAnalysisDto,
  CustomerAnalysisDto,
  CompetitorCompare,
  OpportunityAnalysisDto,
  CriticAnalysisDto,
  TechnicalAnalysisDto,
  VerificationAnalysisDto,
  ExtractResearchClaimsResult,
  MarketAnalysisDto,
  ResearchClaim,
  ResearchClaimHistoryEntry,
  ResearchConnectorInfo,
  ResearchEvidenceRepository,
  ResearchFinding,
  ResearchPlanDto,
  ResearchPlanEditRequestInput,
  ResearchRunDto,
  ResearchRunStep,
  ResearchSessionDetail,
  ResearchSource,
  ResearchSourceComparison,
  ReviewResearchClaimInput,
  UpdateResearchClaimInput,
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

/** 3.5.8: bounded stepwise runtime execution. */
export function executeResearchRunStep(
  sessionId: string,
  runId: string,
): Promise<{ run: ResearchRunDto; step: ResearchRunStep | null }> {
  return apiFetch<{ run: ResearchRunDto; step: ResearchRunStep | null }>(
    `/research/${sessionId}/runs/${runId}/step`,
    { method: "POST" },
  );
}

export function executeResearchRun(sessionId: string, runId: string): Promise<ResearchRunDto> {
  return apiFetch<ResearchRunDto>(`/research/${sessionId}/runs/${runId}/execute`, {
    method: "POST",
  });
}

export function pauseResearchRun(sessionId: string, runId: string): Promise<ResearchRunDto> {
  return apiFetch<ResearchRunDto>(`/research/${sessionId}/runs/${runId}/pause`, {
    method: "POST",
  });
}

export function resumeResearchRun(sessionId: string, runId: string): Promise<ResearchRunDto> {
  return apiFetch<ResearchRunDto>(`/research/${sessionId}/runs/${runId}/resume`, {
    method: "POST",
  });
}

export function cancelResearchRun(sessionId: string, runId: string): Promise<ResearchRunDto> {
  return apiFetch<ResearchRunDto>(`/research/${sessionId}/runs/${runId}/cancel`, {
    method: "POST",
  });
}

export function listResearchRunSteps(sessionId: string, runId: string): Promise<ResearchRunStep[]> {
  return apiFetch<ResearchRunStep[]>(`/research/${sessionId}/runs/${runId}/steps`);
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

/** 3.5.6: source acquisition pipeline. */
export function acquireResearchSource(
  sessionId: string,
  input: AcquireResearchSourceRequestInput,
): Promise<{ source: ResearchSource; deduplicated: boolean }> {
  return apiFetch<{ source: ResearchSource; deduplicated: boolean }>(
    `/research/${sessionId}/sources/acquire`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/** 3.5.7: evidence repository. */
export function getResearchEvidence(sessionId: string): Promise<ResearchEvidenceRepository> {
  return apiFetch<ResearchEvidenceRepository>(`/research/${sessionId}/evidence`);
}

export function extractSourceClaims(
  sessionId: string,
  sourceId: string,
): Promise<ExtractResearchClaimsResult> {
  return apiFetch<ExtractResearchClaimsResult>(
    `/research/${sessionId}/sources/${sourceId}/extract-claims`,
    { method: "POST" },
  );
}

export function addResearchClaim(
  sessionId: string,
  input: CreateResearchClaimInput,
): Promise<ResearchClaim> {
  return apiFetch<ResearchClaim>(`/research/${sessionId}/claims`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateResearchClaim(
  sessionId: string,
  claimId: string,
  input: UpdateResearchClaimInput,
): Promise<ResearchClaim> {
  return apiFetch<ResearchClaim>(`/research/${sessionId}/claims/${claimId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function reviewResearchClaim(
  sessionId: string,
  claimId: string,
  input: ReviewResearchClaimInput,
): Promise<ResearchClaim> {
  return apiFetch<ResearchClaim>(`/research/${sessionId}/claims/${claimId}/review`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getClaimHistory(
  sessionId: string,
  claimId: string,
): Promise<ResearchClaimHistoryEntry[]> {
  return apiFetch<ResearchClaimHistoryEntry[]>(`/research/${sessionId}/claims/${claimId}/history`);
}

export function compareResearchSources(
  sessionId: string,
  sourceIds: string[],
): Promise<ResearchSourceComparison> {
  return apiFetch<ResearchSourceComparison>(
    `/research/${sessionId}/sources/compare?ids=${encodeURIComponent(sourceIds.join(","))}`,
  );
}

/** 3.5.9: lean market engine snapshots. */
export function generateMarketAnalysis(sessionId: string): Promise<MarketAnalysisDto> {
  return apiFetch<MarketAnalysisDto>(`/research/${sessionId}/market-analysis`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listMarketAnalyses(sessionId: string): Promise<MarketAnalysisDto[]> {
  return apiFetch<MarketAnalysisDto[]>(`/research/${sessionId}/market-analysis`);
}

/** 3.5.10: lean competitor engine snapshots + on-demand diff. */
export function generateCompetitorAnalysis(sessionId: string): Promise<CompetitorAnalysisDto> {
  return apiFetch<CompetitorAnalysisDto>(`/research/${sessionId}/competitor-analysis`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listCompetitorAnalyses(sessionId: string): Promise<CompetitorAnalysisDto[]> {
  return apiFetch<CompetitorAnalysisDto[]>(`/research/${sessionId}/competitor-analysis`);
}

/** 3.5.11: customer engine snapshots. */
export function generateCustomerAnalysis(sessionId: string): Promise<CustomerAnalysisDto> {
  return apiFetch<CustomerAnalysisDto>(`/research/${sessionId}/customer-analysis`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listCustomerAnalyses(sessionId: string): Promise<CustomerAnalysisDto[]> {
  return apiFetch<CustomerAnalysisDto[]>(`/research/${sessionId}/customer-analysis`);
}

/** 3.5.12: opportunity engine snapshots. */
export function generateOpportunityAnalysis(sessionId: string): Promise<OpportunityAnalysisDto> {
  return apiFetch<OpportunityAnalysisDto>(`/research/${sessionId}/opportunity-analysis`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listOpportunityAnalyses(sessionId: string): Promise<OpportunityAnalysisDto[]> {
  return apiFetch<OpportunityAnalysisDto[]>(`/research/${sessionId}/opportunity-analysis`);
}

/** 3.5.13: technical feasibility snapshots. */
export function generateTechnicalAnalysis(sessionId: string): Promise<TechnicalAnalysisDto> {
  return apiFetch<TechnicalAnalysisDto>(`/research/${sessionId}/technical-analysis`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listTechnicalAnalyses(sessionId: string): Promise<TechnicalAnalysisDto[]> {
  return apiFetch<TechnicalAnalysisDto[]>(`/research/${sessionId}/technical-analysis`);
}

/** 3.5.14: deterministic verification snapshots (no model involved). */
export function runVerification(sessionId: string): Promise<VerificationAnalysisDto> {
  return apiFetch<VerificationAnalysisDto>(`/research/${sessionId}/verification`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listVerifications(sessionId: string): Promise<VerificationAnalysisDto[]> {
  return apiFetch<VerificationAnalysisDto[]>(`/research/${sessionId}/verification`);
}

/** 3.5.15: critic challenge snapshots. */
export function generateCriticAnalysis(sessionId: string): Promise<CriticAnalysisDto> {
  return apiFetch<CriticAnalysisDto>(`/research/${sessionId}/critic`, {
    method: "POST",
    body: JSON.stringify({ runId: null }),
  });
}

export function listCriticAnalyses(sessionId: string): Promise<CriticAnalysisDto[]> {
  return apiFetch<CriticAnalysisDto[]>(`/research/${sessionId}/critic`);
}

export function compareCompetitorAnalyses(
  sessionId: string,
  fromId: string,
  toId: string,
): Promise<CompetitorCompare> {
  return apiFetch<CompetitorCompare>(
    `/research/${sessionId}/competitor-analysis/compare?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}`,
  );
}
