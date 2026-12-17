import type { ArtifactDto, ProductEntityDto, ProductEntityType } from "@onesource/shared";
import { apiFetch } from "../api-client";

/**
 * 3.2.15: conversation-to-workspace saves and selected-text conversions.
 * Everything here creates DRAFT state through the same member+ endpoints
 * the 3.2.10 agent tools use (artifacts/entities services). The server
 * enforces permission (viewers get 403) and strict per-type payloads;
 * these helpers only compose payloads and attach a source reference so
 * the saved item stays linked to the chat message it came from.
 */

export type SaveSource = {
  conversationId?: string;
  messageId: string;
};

function firstLineTitle(text: string, fallback: string): string {
  const line = text
    .split("\n")
    .map((item) => item.trim())
    .find(Boolean);
  const base = (line ?? fallback).replace(/^#+\s*/, "");
  return base.length > 280 ? `${base.slice(0, 277)}…` : base || fallback;
}

function sourceLocation(source: SaveSource): string {
  const where = source.conversationId
    ? `Assistant message ${source.messageId} in conversation ${source.conversationId}`
    : `Assistant message ${source.messageId}`;
  return `Framelyt chat: ${where}`.slice(0, 300);
}

function sourceLine(source: SaveSource): string {
  return source.conversationId
    ? `Source: Framelyt assistant message ${source.messageId} in conversation ${source.conversationId}.`
    : `Source: Framelyt assistant message ${source.messageId}.`;
}

async function createEntityDraft(
  projectId: string,
  type: ProductEntityType,
  title: string,
  payload: Record<string, string>,
): Promise<ProductEntityDto> {
  return apiFetch<ProductEntityDto>(`/projects/${projectId}/entities`, {
    method: "POST",
    body: JSON.stringify({ type, title: title.slice(0, 300), status: "DRAFT", payload }),
  });
}

async function attachChatSource(
  entityId: string,
  source: SaveSource,
  excerpt: string,
): Promise<void> {
  await apiFetch(`/entities/${entityId}/sources`, {
    method: "POST",
    body: JSON.stringify({
      sourceLocation: sourceLocation(source),
      excerpt: excerpt.slice(0, 4000),
      verificationStatus: "UNVERIFIED",
    }),
  });
}

/** Save an assistant answer as a DRAFT document in the workspace. */
export async function saveMessageAsDocument(
  projectId: string,
  text: string,
  source: SaveSource,
): Promise<ArtifactDto> {
  const title = firstLineTitle(text, "Assistant response");
  return apiFetch<ArtifactDto>(`/projects/${projectId}/artifacts`, {
    method: "POST",
    body: JSON.stringify({
      type: "DOCUMENT",
      title,
      contentFormat: "TEXT",
      content: `${text.trim()}\n\n---\n${sourceLine(source)}`.slice(0, 200_000),
      status: "DRAFT",
    }),
  });
}

/** Save an assistant answer as a DRAFT product insight (evidence summary). */
export async function saveMessageAsInsight(
  projectId: string,
  text: string,
  source: SaveSource,
): Promise<ProductEntityDto> {
  const entity = await createEntityDraft(projectId, "INSIGHT", firstLineTitle(text, "Insight"), {
    evidenceSummary: text.trim().slice(0, 4000),
  });
  await attachChatSource(entity.id, source, text);
  return entity;
}

/** Save an assistant answer as a DRAFT requirement proposal. */
export async function saveMessageAsRequirement(
  projectId: string,
  text: string,
  source: SaveSource,
): Promise<ProductEntityDto> {
  const statement = text.trim().slice(0, 4000);
  const entity = await createEntityDraft(
    projectId,
    "REQUIREMENT",
    firstLineTitle(statement, "Requirement"),
    { statement },
  );
  await attachChatSource(entity.id, source, text);
  return entity;
}

/** Record an assistant answer in the decision log as a DRAFT DECISION. */
export async function saveMessageAsDecision(
  projectId: string,
  text: string,
  source: SaveSource,
): Promise<ProductEntityDto> {
  const choice = text.trim().slice(0, 4000);
  const entity = await createEntityDraft(
    projectId,
    "DECISION",
    firstLineTitle(choice, "Decision from chat"),
    {
      question: "What did the assistant recommend, and should we adopt it?",
      choice,
      rationale: sourceLine(source),
      decisionStatus: "PROPOSED",
    },
  );
  await attachChatSource(entity.id, source, text);
  return entity;
}

/**
 * 3.2.15 selected-text conversion: turn selected text into ONE DRAFT
 * requirement. Never a silent canonical write — the requirement lands as
 * a draft a human reviews/approves like any other entity.
 */
export async function convertSelectionToRequirement(
  projectId: string,
  selectedText: string,
): Promise<ProductEntityDto> {
  const statement = selectedText.trim().slice(0, 4000);
  return createEntityDraft(projectId, "REQUIREMENT", firstLineTitle(statement, "Requirement"), {
    statement,
  });
}

/**
 * 3.2.15 selected-text conversion: propose DRAFT task candidates. The
 * selection is split line-by-line (deterministic, no invented tasks):
 * each non-empty line becomes one candidate, capped at 10 like the
 * 3.2.10 task_candidates.propose tool.
 */
export async function createTaskCandidatesFromSelection(
  projectId: string,
  selectedText: string,
): Promise<ProductEntityDto[]> {
  const lines = selectedText
    .split("\n")
    .map((line) => line.trim().replace(/^[-*•]\s*/, ""))
    .filter(Boolean)
    .slice(0, 10);
  const created: ProductEntityDto[] = [];
  for (const line of lines) {
    created.push(
      await createEntityDraft(projectId, "TASK", firstLineTitle(line, "Task candidate"), {
        description: line.slice(0, 4000),
      }),
    );
  }
  return created;
}
