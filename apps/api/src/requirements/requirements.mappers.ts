import type {
  AcceptanceCriterion,
  Prioritization,
  RequirementDto,
  RequirementLifecycle,
  RequirementScope,
  RequirementType,
} from "@onesource/shared";

// Stage 3.8: ProductEntity (REQUIREMENT) row -> RequirementDto.
// Legacy rows (pre-3.8, e.g. from 3.7.16 conversion) may lack 3.8 fields;
// the mapper fills honest defaults so old rows stay readable.

export interface RequirementEntityRow {
  id: string;
  workspaceId: string;
  projectId: string;
  title: string;
  status: string;
  version: number;
  payloadJson: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export function parsePayload(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

const REQ_TYPES: RequirementType[] = [
  "BUSINESS",
  "USER",
  "FUNCTIONAL",
  "NONFUNCTIONAL",
  "TECHNICAL_CONSTRAINT",
  "COMPLIANCE",
  "INTEGRATION",
  "DATA",
];
const LIFECYCLES: RequirementLifecycle[] = [
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "SUPERSEDED",
  "ARCHIVED",
];
const SCOPES: RequirementScope[] = [
  "IN_SCOPE",
  "OUT_OF_SCOPE",
  "CANDIDATE",
  "DEFERRED",
  "UNDER_REVIEW",
];

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function criteriaArray(value: unknown): AcceptanceCriterion[] {
  if (!Array.isArray(value)) return [];
  const out: AcceptanceCriterion[] = [];
  for (const item of value) {
    if (item === null || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    if (typeof c.id !== "string" || typeof c.text !== "string") continue;
    out.push({
      id: c.id,
      format: c.format === "GIVEN_WHEN_THEN" ? "GIVEN_WHEN_THEN" : "CHECKLIST",
      text: c.text,
      status:
        c.status === "MET" || c.status === "WAIVED" || c.status === "PENDING"
          ? c.status
          : undefined,
      verificationMethod: pick(
        c.verificationMethod,
        ["TEST", "INSPECTION", "ANALYSIS", "DEMONSTRATION"] as const,
        "TEST",
      ),
    });
  }
  return out;
}

const PRIORITIZATION_METHODS = ["RICE", "ICE", "IMPACT_EFFORT", "CUSTOM"] as const;

function numOrUndef(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Defensive parse of the optional 3.8.13 prioritization block. */
export function parsePrioritization(value: unknown): Prioritization | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const p = value as Record<string, unknown>;
  if (
    typeof p.method !== "string" ||
    !(PRIORITIZATION_METHODS as readonly string[]).includes(p.method)
  ) {
    return undefined;
  }
  const out: Prioritization = { method: p.method as Prioritization["method"] };
  const reach = numOrUndef(p.reach);
  if (reach !== undefined) out.reach = reach;
  const impact = numOrUndef(p.impact);
  if (impact !== undefined) out.impact = impact;
  const confidence = numOrUndef(p.confidence);
  if (confidence !== undefined) out.confidence = confidence;
  const effort = numOrUndef(p.effort);
  if (effort !== undefined) out.effort = effort;
  const ease = numOrUndef(p.ease);
  if (ease !== undefined) out.ease = ease;
  const customScore = numOrUndef(p.customScore);
  if (customScore !== undefined) out.customScore = customScore;
  const score = numOrUndef(p.score);
  if (score !== undefined) out.score = score;
  if (typeof p.explanation === "string" && p.explanation.length > 0)
    out.explanation = p.explanation;
  return out;
}

/** Entity status column is only DRAFT|ACTIVE|ARCHIVED; lifecycle lives in the payload. */
export function lifecycleToEntityStatus(
  lifecycle: RequirementLifecycle,
): "DRAFT" | "ACTIVE" | "ARCHIVED" {
  if (lifecycle === "ARCHIVED") return "ARCHIVED";
  if (lifecycle === "APPROVED" || lifecycle === "SUPERSEDED") return "ACTIVE";
  return "DRAFT";
}

export function legacyLifecycle(status: string): RequirementLifecycle {
  if (status === "ACTIVE") return "APPROVED";
  if (status === "ARCHIVED") return "ARCHIVED";
  return "DRAFT";
}

export function toRequirementDto(row: RequirementEntityRow): RequirementDto {
  const p = parsePayload(row.payloadJson);
  return {
    id: row.id,
    key: typeof p.key === "string" ? p.key : "",
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    title: row.title,
    description: typeof p.statement === "string" ? p.statement : "",
    reqType: pick(p.reqType, REQ_TYPES, "FUNCTIONAL"),
    lifecycle: pick(p.lifecycle, LIFECYCLES, legacyLifecycle(row.status)),
    priority: pick(p.priority, ["MUST", "SHOULD", "COULD", "WONT"] as const, "SHOULD"),
    scope: pick(p.scope, SCOPES, "CANDIDATE"),
    prioritization: parsePrioritization(p.prioritization),
    parentId: stringOrNull(p.parentId),
    rationale: stringOrNull(p.rationale),
    businessObjective: stringOrNull(p.businessObjective),
    targetUser: stringOrNull(p.targetUser),
    ownerId: stringOrNull(p.ownerId),
    assignedReviewerId: stringOrNull(p.assignedReviewerId),
    releaseTarget: stringOrNull(p.releaseTarget),
    riskLevel:
      p.riskLevel === "LOW" || p.riskLevel === "MEDIUM" || p.riskLevel === "HIGH"
        ? p.riskLevel
        : undefined,
    verificationMethod:
      p.verificationMethod === "TEST" ||
      p.verificationMethod === "INSPECTION" ||
      p.verificationMethod === "ANALYSIS" ||
      p.verificationMethod === "DEMONSTRATION"
        ? p.verificationMethod
        : undefined,
    openQuestions: stringArray(p.openQuestions),
    origin: pick(p.origin, ["EXPLICIT", "INFERRED", "SUGGESTED"] as const, "EXPLICIT"),
    criteriaException: p.criteriaException === true,
    acceptanceCriteria: criteriaArray(p.acceptanceCriteria),
    entityStatus: row.status === "ACTIVE" || row.status === "ARCHIVED" ? row.status : "DRAFT",
    version: row.version,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Immutable snapshot stored in RequirementRevision.snapshotJson. */
export function snapshotOf(row: RequirementEntityRow): Record<string, unknown> {
  return {
    title: row.title,
    status: row.status,
    version: row.version,
    payload: parsePayload(row.payloadJson),
  };
}
