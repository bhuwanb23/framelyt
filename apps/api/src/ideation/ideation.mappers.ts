import type { Concept, ConceptVariant, Idea, IdeaBranch } from "@onesource/shared";

/**
 * Stage 3.7 row → DTO mapping. JSON columns are stored as strings in SQLite;
 * parsing is defensive (bad JSON degrades to empty, never throws mid-list).
 */

type Row = Record<string, unknown>;

function parseArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function strOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function toIdeaDto(row: Row): Idea {
  return {
    id: str(row.id),
    projectId: str(row.projectId),
    title: str(row.title),
    rawDescription: str(row.rawDescription),
    problemArea: strOrNull(row.problemArea),
    targetAudience: strOrNull(row.targetAudience),
    constraints: parseArray<string>(row.constraints),
    clarifications: parseArray<Idea["clarifications"][number]>(row.clarifications),
    status: row.status as Idea["status"],
    version: typeof row.version === "number" ? row.version : 1,
    createdById: strOrNull(row.createdById),
    createdAt: row.createdAt as Idea["createdAt"],
    updatedAt: row.updatedAt as Idea["updatedAt"],
  };
}

export function toConceptDto(row: Row): Concept {
  return {
    id: str(row.id),
    ideaId: str(row.ideaId),
    projectId: str(row.projectId),
    branchId: strOrNull(row.branchId),
    title: str(row.title),
    problem: str(row.problem),
    targetUsers: str(row.targetUsers),
    solution: str(row.solution),
    valueProposition: str(row.valueProposition),
    capabilities: parseArray<string>(row.capabilities),
    differentiation: str(row.differentiation),
    evidence: parseArray<Concept["evidence"][number]>(row.evidence),
    risks: parseArray<string>(row.risks),
    openQuestions: parseArray<string>(row.openQuestions),
    status: row.status as Concept["status"],
    version: typeof row.version === "number" ? row.version : 1,
    convertedArtifactId: strOrNull(row.convertedArtifactId),
    canvasArtifactId: strOrNull(row.canvasArtifactId),
    createdById: strOrNull(row.createdById),
    createdAt: row.createdAt as Concept["createdAt"],
    updatedAt: row.updatedAt as Concept["updatedAt"],
  };
}

export function toBranchDto(row: Row): IdeaBranch {
  return {
    id: str(row.id),
    ideaId: str(row.ideaId),
    title: str(row.title),
    summary: str(row.summary),
    status: row.status as IdeaBranch["status"],
    createdById: strOrNull(row.createdById),
    createdAt: row.createdAt as IdeaBranch["createdAt"],
    updatedAt: row.updatedAt as IdeaBranch["updatedAt"],
  };
}

export function toVariantDto(row: Row): ConceptVariant {
  return {
    id: str(row.id),
    conceptId: str(row.conceptId),
    title: str(row.title),
    positioning: str(row.positioning),
    description: str(row.description),
    status: row.status as ConceptVariant["status"],
    promotedConceptId: strOrNull(row.promotedConceptId),
    createdById: strOrNull(row.createdById),
    createdAt: row.createdAt as ConceptVariant["createdAt"],
    updatedAt: row.updatedAt as ConceptVariant["updatedAt"],
  };
}
