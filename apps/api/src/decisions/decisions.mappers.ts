import {
  decisionAlternativeSchema,
  decisionCaptureProvenanceSchema,
  decisionCategorySchema,
  decisionKeySchema,
  decisionRationaleSectionsSchema,
  toDecisionLifecycleStatus,
  type DecisionAlternative,
  type DecisionCategory,
  type DecisionDto,
  type DecisionRationaleSections,
} from "@onesource/shared";

/**
 * Stage 3.11.2: DECISION entity row → DecisionDto mapping.
 * Defensive payload reads: legacy rows (pre-3.11) carry only
 * question/choice/rationale/decisionStatus and must keep resolving.
 */

export interface DecisionEntityRow {
  id: string;
  workspaceId: string;
  projectId: string;
  title: string;
  version: number;
  payloadJson: string;
  createdAt: Date;
  updatedAt: Date;
}

export function parsePayload(json: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

const str = (p: Record<string, unknown>, key: string): string | null =>
  typeof p[key] === "string" ? (p[key] as string) : null;

export function snapshotOf(row: DecisionEntityRow): Record<string, unknown> {
  return { title: row.title, version: row.version, payload: parsePayload(row.payloadJson) };
}

export interface DecisionSupersession {
  supersededById: string | null;
  supersedesIds: string[];
}

export function toDecisionDto(
  row: DecisionEntityRow,
  evidenceCount = 0,
  supersession: DecisionSupersession = { supersededById: null, supersedesIds: [] },
): DecisionDto {
  const p = parsePayload(row.payloadJson);
  const keyRaw = str(p, "decisionKey");
  const categoryParsed = decisionCategorySchema.safeParse(p.category);
  const sectionsParsed = decisionRationaleSectionsSchema.safeParse(p.rationaleSections);
  const alternativesParsed = decisionAlternativeSchema.array().safeParse(p.alternatives);
  const assumptions = Array.isArray(p.assumptions)
    ? (p.assumptions.filter((a) => typeof a === "string") as string[])
    : [];
  const reviewConditions = Array.isArray(p.reviewConditions)
    ? (p.reviewConditions.filter((a) => typeof a === "string") as string[])
    : [];
  return {
    id: row.id,
    decisionKey: keyRaw && decisionKeySchema.safeParse(keyRaw).success ? keyRaw : null,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    title: row.title,
    question: str(p, "question") ?? "",
    choice: str(p, "choice") ?? "",
    description: str(p, "description"),
    category: (categoryParsed.success ? categoryParsed.data : null) as DecisionCategory | null,
    status: toDecisionLifecycleStatus(
      (str(p, "lifecycleStatus") ?? str(p, "decisionStatus")) as never,
    ),
    selectedAlternativeId: str(p, "selectedAlternativeId"),
    rationale: str(p, "rationale") ?? "",
    rationaleSections: (sectionsParsed.success
      ? sectionsParsed.data
      : null) as DecisionRationaleSections | null,
    assumptions,
    alternatives: (alternativesParsed.success
      ? alternativesParsed.data
      : []) as DecisionAlternative[],
    ownerId: str(p, "ownerId"),
    reviewerId: str(p, "reviewerId"),
    approvedBy: str(p, "approvedBy"),
    reviewConditions,
    reviewDueAt: str(p, "reviewDueAt"),
    supersededByDecisionId: supersession.supersededById,
    supersedesDecisionIds: supersession.supersedesIds,
    capture: (() => {
      const parsed = decisionCaptureProvenanceSchema.safeParse({
        source: p.captureSource,
        classification: p.captureClassification,
        sourceRef: str(p, "captureSourceRef"),
      });
      return parsed.success ? parsed.data : null;
    })(),
    evidenceCount,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
