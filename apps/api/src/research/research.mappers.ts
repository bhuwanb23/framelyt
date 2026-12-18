import { parseJsonSafe } from "@onesource/shared";
import type {
  ResearchCapability,
  ResearchClaim,
  ResearchClaimHistoryEntry,
  ResearchClaimHistoryAction,
  ResearchClaimStatus,
  ResearchFinding,
  ResearchSource,
} from "@onesource/shared";

/** 3.5.6: pure text helpers for the source acquisition pipeline. */

export type SourceRow = {
  id: string;
  sessionId: string;
  kind: string;
  url: string | null;
  title: string;
  publisher: string | null;
  author: string | null;
  publishedAt: Date | null;
  retrievedAt: Date;
  contentHash: string;
  trust: string;
  excerpt: string | null;
  knowledgeSourceId: string | null;
  originalUrl: string | null;
  canonicalUrl: string | null;
  contentType: string | null;
  extractionStatus: string;
  sourceVersion: number;
  snapshot: string | null;
  knowledgeChunkCount: number;
  injectionFlagsJson: string;
  createdBy: string;
  createdAt: Date;
};

export type EvidenceRow = {
  sourceId: string;
  claimId: string | null;
  excerpt: string | null;
};

export type FindingRow = {
  id: string;
  sessionId: string;
  capability: string;
  statement: string;
  status: string;
  notes: string | null;
  brainEntityId: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  evidence?: EvidenceRow[];
};

export type ClaimRow = {
  id: string;
  sessionId: string;
  sourceId: string;
  text: string;
  quote: string | null;
  status: string;
  origin: string;
  normalizedText: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

export type ClaimHistoryRow = {
  id: string;
  claimId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  actorId: string;
  createdAt: Date;
};

export function toSourceDto(row: SourceRow): ResearchSource {
  const flags = parseJsonSafe<string[]>(row.injectionFlagsJson, []);
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind as ResearchSource["kind"],
    url: row.url,
    title: row.title,
    publisher: row.publisher,
    author: row.author,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    retrievedAt: row.retrievedAt.toISOString(),
    contentHash: row.contentHash,
    trust: row.trust as ResearchSource["trust"],
    excerpt: row.excerpt,
    knowledgeSourceId: row.knowledgeSourceId,
    originalUrl: row.originalUrl ?? row.url ?? null,
    canonicalUrl: row.canonicalUrl ?? row.url ?? null,
    contentType: row.contentType ?? null,
    extractionStatus: row.extractionStatus as ResearchSource["extractionStatus"],
    sourceVersion: row.sourceVersion ?? 1,
    snapshot: row.snapshot ?? null,
    knowledgeChunkCount: row.knowledgeChunkCount ?? 0,
    injectionFlags: Array.isArray(flags) ? flags.filter((f) => typeof f === "string") : [],
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toFindingDto(row: FindingRow): ResearchFinding {
  const evidence = row.evidence ?? [];
  const sourceIds = [...new Set(evidence.map((e) => e.sourceId))];
  const claimIds = [
    ...new Set(evidence.map((e) => e.claimId).filter((id): id is string => typeof id === "string")),
  ];
  return {
    id: row.id,
    sessionId: row.sessionId,
    capability: row.capability as ResearchCapability,
    statement: row.statement,
    status: row.status as ResearchFinding["status"],
    sourceIds,
    claimIds,
    notes: row.notes,
    brainEntityId: row.brainEntityId,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toClaimDto(row: ClaimRow): ResearchClaim {
  return {
    id: row.id,
    sessionId: row.sessionId,
    sourceId: row.sourceId,
    text: row.text,
    quote: row.quote,
    status: row.status as ResearchClaimStatus,
    origin: row.origin as ResearchClaim["origin"],
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toClaimHistoryDto(row: ClaimHistoryRow): ResearchClaimHistoryEntry {
  return {
    id: row.id,
    claimId: row.claimId,
    action: row.action as ResearchClaimHistoryAction,
    fromStatus: (row.fromStatus as ResearchClaimStatus | null) ?? null,
    toStatus: (row.toStatus as ResearchClaimStatus | null) ?? null,
    note: row.note,
    actorId: row.actorId,
    createdAt: row.createdAt.toISOString(),
  };
}
