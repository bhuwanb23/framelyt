import type {
  BrainstormOutput,
  BrainstormPreviewInput,
  BulkCreateConceptsInput,
  ClarifyOutput,
  CompareInput,
  Concept,
  ConceptVariant,
  CreateBranchInput,
  CreateConceptInput,
  CreateIdeaInput,
  CreateVariantInput,
  Evaluation,
  ExploreOutput,
  ExplorePreviewInput,
  Idea,
  IdeaBranch,
  IdeaDetail,
  OverrideScoreInput,
  PriorityRanking,
  UpdateBranchInput,
  UpdateConceptInput,
  UpdateIdeaInput,
} from "@onesource/shared";
import { apiFetch } from "../api-client";

/** Stage 3.7: Ideation Studio API client. */

export function createIdea(projectId: string, input: CreateIdeaInput): Promise<Idea> {
  return apiFetch<Idea>(`/projects/${projectId}/ideas`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listIdeas(projectId: string): Promise<Idea[]> {
  return apiFetch<Idea[]>(`/projects/${projectId}/ideas`);
}

export function getIdeaDetail(ideaId: string): Promise<IdeaDetail> {
  return apiFetch<IdeaDetail>(`/ideas/${ideaId}`);
}

export function updateIdea(ideaId: string, input: UpdateIdeaInput): Promise<Idea> {
  return apiFetch<Idea>(`/ideas/${ideaId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function clarifyPreview(ideaId: string): Promise<ClarifyOutput> {
  return apiFetch<ClarifyOutput>(`/ideas/${ideaId}/clarify-preview`, { method: "POST" });
}

export function createConcept(ideaId: string, input: CreateConceptInput): Promise<Concept> {
  return apiFetch<Concept>(`/ideas/${ideaId}/concepts`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function bulkCreateConcepts(
  ideaId: string,
  input: BulkCreateConceptsInput,
): Promise<{ created: Concept[]; skippedTitles: string[] }> {
  return apiFetch<{ created: Concept[]; skippedTitles: string[] }>(
    `/ideas/${ideaId}/concepts/bulk`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function updateConcept(conceptId: string, input: UpdateConceptInput): Promise<Concept> {
  return apiFetch<Concept>(`/concepts/${conceptId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function explorePreview(ideaId: string, input: ExplorePreviewInput): Promise<ExploreOutput> {
  return apiFetch<ExploreOutput>(`/ideas/${ideaId}/explore-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function brainstormPreview(
  ideaId: string,
  input: BrainstormPreviewInput,
): Promise<BrainstormOutput> {
  return apiFetch<BrainstormOutput>(`/ideas/${ideaId}/brainstorm-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ── Wave C: branches, variants, evaluations ──

export function createBranch(ideaId: string, input: CreateBranchInput): Promise<IdeaBranch> {
  return apiFetch<IdeaBranch>(`/ideas/${ideaId}/branches`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listBranches(ideaId: string): Promise<IdeaBranch[]> {
  return apiFetch<IdeaBranch[]>(`/ideas/${ideaId}/branches`);
}

export function updateBranch(branchId: string, input: UpdateBranchInput): Promise<IdeaBranch> {
  return apiFetch<IdeaBranch>(`/branches/${branchId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function createVariant(
  conceptId: string,
  input: CreateVariantInput,
): Promise<ConceptVariant> {
  return apiFetch<ConceptVariant>(`/concepts/${conceptId}/variants`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listVariants(conceptId: string): Promise<ConceptVariant[]> {
  return apiFetch<ConceptVariant[]>(`/concepts/${conceptId}/variants`);
}

export function promoteVariant(variantId: string): Promise<Concept> {
  return apiFetch<Concept>(`/variants/${variantId}/promote`, { method: "POST" });
}

export function runChallenge(conceptId: string): Promise<Evaluation> {
  return apiFetch<Evaluation>(`/concepts/${conceptId}/challenge`, { method: "POST" });
}

export function runComparison(ideaId: string, input: CompareInput): Promise<Evaluation[]> {
  return apiFetch<Evaluation[]>(`/ideas/${ideaId}/compare`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listPriorities(ideaId: string): Promise<PriorityRanking[]> {
  return apiFetch<PriorityRanking[]>(`/ideas/${ideaId}/priorities`);
}

export function listEvaluations(conceptId: string, kind?: string): Promise<Evaluation[]> {
  const qs = kind ? `?kind=${encodeURIComponent(kind)}` : "";
  return apiFetch<Evaluation[]>(`/concepts/${conceptId}/evaluations${qs}`);
}

export function overrideScore(
  evaluationId: string,
  input: OverrideScoreInput,
): Promise<Evaluation> {
  return apiFetch<Evaluation>(`/evaluations/${evaluationId}/scores`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
