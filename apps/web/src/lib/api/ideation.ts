import type {
  ClarifyOutput,
  CreateIdeaInput,
  Idea,
  IdeaDetail,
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
