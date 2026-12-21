import type {
  ActivityItem,
  Assumption,
  Concept,
  ConceptDecision,
  ConceptVariant,
  Evaluation,
  Experiment,
  Hypothesis,
  Idea,
  IdeaBranch,
  IdeationComment,
  RevisionSummary,
} from "@onesource/shared";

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

export function toEvaluationDto(row: Row): Evaluation {
  return {
    id: str(row.id),
    conceptId: str(row.conceptId),
    kind: row.kind as Evaluation["kind"],
    criteria: parseArray<string>(row.criteria),
    findings: parseArray<Evaluation["findings"][number]>(row.findings),
    scores: parseArray<Evaluation["scores"][number]>(row.scores),
    summary: str(row.summary),
    createdById: strOrNull(row.createdById),
    createdAt: row.createdAt as Evaluation["createdAt"],
  };
}

export function toAssumptionDto(row: Row): Assumption {
  return {
    id: str(row.id),
    conceptId: strOrNull(row.conceptId),
    ideaId: strOrNull(row.ideaId),
    statement: str(row.statement),
    category: strOrNull(row.category),
    status: row.status as Assumption["status"],
    version: typeof row.version === "number" ? row.version : 1,
    createdAt: row.createdAt as Assumption["createdAt"],
    updatedAt: row.updatedAt as Assumption["updatedAt"],
  };
}

export function toHypothesisDto(row: Row): Hypothesis {
  return {
    id: str(row.id),
    conceptId: str(row.conceptId),
    statement: str(row.statement),
    successMetric: strOrNull(row.successMetric),
    status: row.status as Hypothesis["status"],
    version: typeof row.version === "number" ? row.version : 1,
    createdAt: row.createdAt as Hypothesis["createdAt"],
    updatedAt: row.updatedAt as Hypothesis["updatedAt"],
  };
}

export function toExperimentDto(row: Row): Experiment {
  return {
    id: str(row.id),
    conceptId: str(row.conceptId),
    hypothesisId: strOrNull(row.hypothesisId),
    title: str(row.title),
    method: str(row.method),
    successMetric: str(row.successMetric),
    effort: str(row.effort),
    risk: str(row.risk),
    status: row.status as Experiment["status"],
    learning: strOrNull(row.learning),
    version: typeof row.version === "number" ? row.version : 1,
    createdAt: row.createdAt as Experiment["createdAt"],
    updatedAt: row.updatedAt as Experiment["updatedAt"],
  };
}

export function toRevisionSummaryDto(row: Row): RevisionSummary {
  return {
    id: str(row.id),
    subjectKind: row.subjectKind as RevisionSummary["subjectKind"],
    subjectId: str(row.subjectId),
    version: typeof row.version === "number" ? row.version : 1,
    createdById: strOrNull(row.createdById),
    createdAt: row.createdAt as RevisionSummary["createdAt"],
  };
}

export function toDecisionDto(row: Row): ConceptDecision {
  return {
    id: str(row.id),
    conceptId: str(row.conceptId),
    ideaId: str(row.ideaId),
    outcome: row.outcome as ConceptDecision["outcome"],
    rationale: str(row.rationale),
    decidedById: strOrNull(row.decidedById),
    createdAt: row.createdAt as ConceptDecision["createdAt"],
  };
}

export function toCommentDto(row: Row): IdeationComment {
  return {
    id: str(row.id),
    ideaId: strOrNull(row.ideaId),
    conceptId: strOrNull(row.conceptId),
    parentId: strOrNull(row.parentId),
    authorId: strOrNull(row.authorId),
    body: str(row.body),
    mentions: parseArray<string>(row.mentions),
    resolvedAt: (row.resolvedAt as IdeationComment["resolvedAt"]) ?? null,
    createdAt: row.createdAt as IdeationComment["createdAt"],
    updatedAt: row.updatedAt as IdeationComment["updatedAt"],
  };
}

export function toActivityDto(row: Row): ActivityItem {
  return {
    id: str(row.id),
    action: str(row.action),
    entity: str(row.entity),
    entityId: str(row.entityId),
    actorId: strOrNull(row.actorId),
    createdAt: row.createdAt as ActivityItem["createdAt"],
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
