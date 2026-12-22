import type {
  AssumptionsOutput,
  Assumption,
  AttachEvidenceInput,
  BrainstormOutput,
  BrainstormPreviewInput,
  BulkCreateAssumptionsInput,
  BulkCreateConceptsInput,
  BulkCreateExperimentsInput,
  ClarifyOutput,
  CompareInput,
  Concept,
  ConceptVariant,
  ConvertApplyInput,
  ConvertPreview,
  ConvertPreviewInput,
  ConvertResult,
  CreateAssumptionInput,
  CreateBranchInput,
  CreateConceptInput,
  CreateExperimentInput,
  CreateHypothesisInput,
  CreateIdeaInput,
  CreateVariantInput,
  Evaluation,
  EvidenceHealthItem,
  Experiment,
  ExploreOutput,
  ExplorePreviewInput,
  Hypothesis,
  Idea,
  IdeaBranch,
  IdeaDetail,
  LaunchResearchInput,
  OverrideScoreInput,
  PriorityRanking,
  RemoveEvidenceInput,
  UpdateAssumptionInput,
  UpdateBranchInput,
  UpdateConceptInput,
  UpdateExperimentInput,
  UpdateHypothesisInput,
  UpdateIdeaInput,
  ValidationPlanOutput,
  ValidationPreviewInput,
  VisualizeConceptInput,
  ActivityItem,
  ConceptDecision,
  CreateCommentInput,
  CreateDecisionInput,
  IdeationComment,
  RevisionDiffItem,
  RevisionSummary,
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

// ── Wave D: assumptions, hypotheses, experiments ──

export function createAssumptionForConcept(
  conceptId: string,
  input: CreateAssumptionInput,
): Promise<Assumption> {
  return apiFetch<Assumption>(`/concepts/${conceptId}/assumptions`, {
    method: "POST",
    body: JSON.stringify({ ...input, conceptId }),
  });
}

export function bulkCreateAssumptions(
  conceptId: string,
  input: BulkCreateAssumptionsInput,
): Promise<Assumption[]> {
  return apiFetch<Assumption[]>(`/concepts/${conceptId}/assumptions/bulk`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listAssumptions(conceptId: string): Promise<Assumption[]> {
  return apiFetch<Assumption[]>(`/concepts/${conceptId}/assumptions`);
}

export function updateAssumption(id: string, input: UpdateAssumptionInput): Promise<Assumption> {
  return apiFetch<Assumption>(`/assumptions/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function assumptionsPreview(conceptId: string): Promise<AssumptionsOutput> {
  return apiFetch<AssumptionsOutput>(`/concepts/${conceptId}/assumptions-preview`, {
    method: "POST",
  });
}

export function createHypothesis(
  conceptId: string,
  input: CreateHypothesisInput,
): Promise<Hypothesis> {
  return apiFetch<Hypothesis>(`/concepts/${conceptId}/hypotheses`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listHypotheses(conceptId: string): Promise<Hypothesis[]> {
  return apiFetch<Hypothesis[]>(`/concepts/${conceptId}/hypotheses`);
}

export function updateHypothesis(id: string, input: UpdateHypothesisInput): Promise<Hypothesis> {
  return apiFetch<Hypothesis>(`/hypotheses/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function createExperiment(
  conceptId: string,
  input: CreateExperimentInput,
): Promise<Experiment> {
  return apiFetch<Experiment>(`/concepts/${conceptId}/experiments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function bulkCreateExperiments(
  conceptId: string,
  input: BulkCreateExperimentsInput,
): Promise<Experiment[]> {
  return apiFetch<Experiment[]>(`/concepts/${conceptId}/experiments/bulk`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listExperiments(conceptId: string): Promise<Experiment[]> {
  return apiFetch<Experiment[]>(`/concepts/${conceptId}/experiments`);
}

export function updateExperiment(id: string, input: UpdateExperimentInput): Promise<Experiment> {
  return apiFetch<Experiment>(`/experiments/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function validationPreview(
  conceptId: string,
  input: ValidationPreviewInput,
): Promise<ValidationPlanOutput> {
  return apiFetch<ValidationPlanOutput>(`/concepts/${conceptId}/validation-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ── Wave E: canvas, evidence, research launch, conversion ──

export function attachEvidence(conceptId: string, input: AttachEvidenceInput): Promise<Concept> {
  return apiFetch<Concept>(`/concepts/${conceptId}/evidence`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function removeEvidence(conceptId: string, input: RemoveEvidenceInput): Promise<Concept> {
  return apiFetch<Concept>(`/concepts/${conceptId}/evidence/remove`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function evidenceHealth(conceptId: string): Promise<EvidenceHealthItem[]> {
  return apiFetch<EvidenceHealthItem[]>(`/concepts/${conceptId}/evidence-health`);
}

export function visualizeConcept(
  conceptId: string,
  input: VisualizeConceptInput,
): Promise<{ artifactId: string; canvasId: string; concept: Concept }> {
  return apiFetch<{ artifactId: string; canvasId: string; concept: Concept }>(
    `/concepts/${conceptId}/visualize`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function launchResearchSession(
  ideaId: string,
  input: LaunchResearchInput,
): Promise<{ sessionId: string; title: string }> {
  return apiFetch<{ sessionId: string; title: string }>(`/ideas/${ideaId}/research-session`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function convertPreview(
  conceptId: string,
  input: ConvertPreviewInput,
): Promise<ConvertPreview> {
  return apiFetch<ConvertPreview>(`/concepts/${conceptId}/convert-preview`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function convertConcept(
  conceptId: string,
  input: ConvertApplyInput,
): Promise<ConvertResult> {
  return apiFetch<ConvertResult>(`/concepts/${conceptId}/convert`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ── Wave F: history, decisions, comments, activity ──

export function listIdeaRevisions(ideaId: string): Promise<RevisionSummary[]> {
  return apiFetch<RevisionSummary[]>(`/ideas/${ideaId}/revisions`);
}

export function listConceptRevisions(conceptId: string): Promise<RevisionSummary[]> {
  return apiFetch<RevisionSummary[]>(`/concepts/${conceptId}/revisions`);
}

export function diffIdeaRevisions(
  ideaId: string,
  from: number,
  to: number,
): Promise<RevisionDiffItem[]> {
  return apiFetch<RevisionDiffItem[]>(`/ideas/${ideaId}/revisions/${from}/diff/${to}`);
}

export function diffConceptRevisions(
  conceptId: string,
  from: number,
  to: number,
): Promise<RevisionDiffItem[]> {
  return apiFetch<RevisionDiffItem[]>(`/concepts/${conceptId}/revisions/${from}/diff/${to}`);
}

export function restoreIdeaRevision(ideaId: string, version: number): Promise<Idea> {
  return apiFetch<Idea>(`/ideas/${ideaId}/revisions/${version}/restore`, { method: "POST" });
}

export function restoreConceptRevision(conceptId: string, version: number): Promise<Concept> {
  return apiFetch<Concept>(`/concepts/${conceptId}/revisions/${version}/restore`, {
    method: "POST",
  });
}

export function createDecision(
  conceptId: string,
  input: CreateDecisionInput,
): Promise<ConceptDecision> {
  return apiFetch<ConceptDecision>(`/concepts/${conceptId}/decisions`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listConceptDecisions(conceptId: string): Promise<ConceptDecision[]> {
  return apiFetch<ConceptDecision[]>(`/concepts/${conceptId}/decisions`);
}

export function listIdeaActivity(ideaId: string): Promise<ActivityItem[]> {
  return apiFetch<ActivityItem[]>(`/ideas/${ideaId}/activity`);
}

export function listIdeaComments(ideaId: string): Promise<IdeationComment[]> {
  return apiFetch<IdeationComment[]>(`/ideas/${ideaId}/comments`);
}

export function createIdeaComment(
  ideaId: string,
  input: CreateCommentInput,
): Promise<IdeationComment> {
  return apiFetch<IdeationComment>(`/ideas/${ideaId}/comments`, {
    method: "POST",
    body: JSON.stringify({ ...input, ideaId }),
  });
}

export function resolveComment(commentId: string, resolve: boolean): Promise<IdeationComment> {
  return apiFetch<IdeationComment>(`/comments/${commentId}/resolve?resolve=${resolve}`, {
    method: "PATCH",
  });
}
