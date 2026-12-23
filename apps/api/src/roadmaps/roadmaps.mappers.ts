import {
  roadmapLineageSchema,
  roadmapPrioritizationSchema,
  roadmapTaskRefSchema,
  type RoadmapDto,
  type RoadmapItemDto,
  type RoadmapPlanningHorizon,
  type RoadmapPrioritization,
  type RoadmapTaskRef,
} from "@onesource/shared";

/**
 * Stage 3.9: ProductEntity row -> DTO mapping for ROADMAP / ROADMAP_ITEM.
 * Mirrors requirements.mappers.ts: payloadJson is a String column (JSON
 * text) parsed defensively; unknown/missing values fall back to defaults.
 */
export interface RoadmapEntityRow {
  id: string;
  workspaceId: string;
  projectId: string;
  type: string;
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
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function pickNullable<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const HORIZONS: RoadmapPlanningHorizon[] = ["QUARTER", "HALF_YEAR", "YEAR", "CUSTOM"];
const ITEM_TYPES = ["INITIATIVE", "FEATURE", "MILESTONE", "RELEASE", "DELIVERABLE"] as const;
const ITEM_STATUSES = [
  "PROPOSED",
  "PLANNED",
  "IN_PROGRESS",
  "BLOCKED",
  "COMPLETED",
  "CANCELLED",
] as const;

function readinessCriteria(value: unknown): RoadmapItemDto["readinessCriteria"] {
  if (!Array.isArray(value)) return [];
  const out: RoadmapItemDto["readinessCriteria"] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== "string" || typeof e.text !== "string") continue;
    out.push({ id: e.id, text: e.text, done: e.done === true });
  }
  return out.slice(0, 50);
}

function dtoBase(row: RoadmapEntityRow) {
  return {
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    entityStatus: row.status === "ACTIVE" || row.status === "ARCHIVED" ? row.status : "DRAFT",
    version: row.version,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  } as const;
}

export function toRoadmapDto(row: RoadmapEntityRow): RoadmapDto {
  const p = parsePayload(row.payloadJson);
  return {
    id: row.id,
    title: row.title,
    description: stringOrNull(p.description),
    planningHorizon: pickNullable(p.planningHorizon, HORIZONS),
    // Stage 3.9.18: payload lifecycle; legacy rows (pre-3.9.18) read ACTIVE
    // unless the entity itself is archived.
    lifecycleStatus: pick(
      p.lifecycleStatus,
      ["DRAFT", "IN_REVIEW", "APPROVED", "ACTIVE", "SUPERSEDED", "ARCHIVED"] as const,
      row.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE",
    ),
    lineage: lineageOf(p.lineage),
    ownerId: stringOrNull(p.ownerId),
    templateKey: stringOrNull(p.templateKey),
    ...dtoBase(row),
  } as RoadmapDto;
}

function lineageOf(value: unknown) {
  const parsed = roadmapLineageSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function taskRefsOf(value: unknown): RoadmapTaskRef[] {
  if (!Array.isArray(value)) return [];
  const parsed = roadmapTaskRefSchema.array().max(50).safeParse(value);
  return parsed.success ? parsed.data : [];
}

function prioritizationOf(value: unknown): RoadmapPrioritization | null {
  const parsed = roadmapPrioritizationSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function toRoadmapItemDto(
  row: RoadmapEntityRow,
  links: { dependencyIds: string[]; requirementIds: string[]; goalIds: string[] } = {
    dependencyIds: [],
    requirementIds: [],
    goalIds: [],
  },
): RoadmapItemDto {
  const p = parsePayload(row.payloadJson);
  return {
    id: row.id,
    roadmapId: typeof p.roadmapId === "string" ? p.roadmapId : "",
    parentId: stringOrNull(p.parentId),
    title: row.title,
    description: stringOrNull(p.description),
    itemType: pick(p.itemType, ITEM_TYPES, "FEATURE"),
    planningStatus: pick(p.planningStatus, ITEM_STATUSES, "PROPOSED"),
    priority: numberOrNull(p.priority),
    startDate: stringOrNull(p.startDate),
    endDate: stringOrNull(p.endDate),
    estimateValue: numberOrNull(p.estimateValue),
    estimateUnit: pickNullable(p.estimateUnit, ["HOURS", "PERSON_DAYS", "DAYS"] as const),
    ownerId: stringOrNull(p.ownerId),
    nowNextLater: pickNullable(p.nowNextLater, ["NOW", "NEXT", "LATER"] as const),
    targetDate: stringOrNull(p.targetDate),
    committedDate: stringOrNull(p.committedDate),
    dateConfidence: pickNullable(p.dateConfidence, ["LOW", "MEDIUM", "HIGH"] as const),
    dateApproved: p.dateApproved === true,
    readinessCriteria: readinessCriteria(p.readinessCriteria),
    prioritization: prioritizationOf(p.prioritization),
    taskRefs: taskRefsOf(p.taskRefs),
    dependencyIds: links.dependencyIds,
    requirementIds: links.requirementIds,
    goalIds: links.goalIds,
    ...dtoBase(row),
  } as RoadmapItemDto;
}

/** Immutable snapshot stored in RoadmapRevision.snapshotJson. */
export function snapshotOf(row: RoadmapEntityRow): Record<string, unknown> {
  return {
    title: row.title,
    status: row.status,
    version: row.version,
    payload: parsePayload(row.payloadJson),
  };
}

/** Entity status mirror for an item planning status. */
export function itemStatusToEntityStatus(planningStatus: string): string {
  if (planningStatus === "CANCELLED") return "ARCHIVED";
  if (planningStatus === "COMPLETED") return "ACTIVE";
  return "DRAFT";
}
