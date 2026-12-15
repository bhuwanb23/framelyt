import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type IngestRequestInput,
  type IngestResultDto,
  type SearchHitDto,
  type SearchRequestInput,
  type SearchResultDto,
  type WorkspaceSearchHitDto,
  type WorkspaceSearchRequestInput,
  type WorkspaceSearchResultDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Phase 2.4 knowledge engine.
 * Pipeline: validate, normalize, chunk, index rows, retrieve by keyword score.
 * SQLite has no full-text table here, so scoring runs in-process per project.
 * Postgres full-text and semantic search can replace the scorer later.
 */

interface ChunkDraft {
  chunkId: string;
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
  contentHash: string;
  text: string;
}

const DEFAULT_CHUNK_SIZE = 800;
const DEFAULT_OVERLAP = 100;

function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function makeChunkId(parts: {
  projectId: string;
  sourceKind: string;
  sourceId: string | null;
  sourceVersion: number;
  chunkIndex: number;
  contentHash: string;
}): string {
  const seed = [
    parts.projectId,
    parts.sourceKind,
    parts.sourceId ?? "",
    String(parts.sourceVersion),
    String(parts.chunkIndex),
    parts.contentHash,
  ].join("|");
  return sha(seed).slice(0, 32);
}

function normalize(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function chunkText(rawText: string, chunkSize: number, overlap: number): ChunkDraft[] {
  const text = normalize(rawText);
  const drafts: ChunkDraft[] = [];
  if (!text) return drafts;
  const step = Math.max(1, chunkSize - overlap);
  let index = 0;
  for (let start = 0; start < text.length; start += step) {
    const slice = text.slice(start, start + chunkSize);
    if (!slice.trim()) {
      if (start + chunkSize >= text.length) break;
      continue;
    }
    drafts.push({
      chunkId: "",
      chunkIndex: index,
      startOffset: start,
      endOffset: start + slice.length,
      contentHash: sha(slice),
      text: slice,
    });
    index += 1;
    if (start + chunkSize >= text.length) break;
  }
  return drafts;
}

function flattenEntityText(title: string, payloadJson: string): string {
  const payload = parseJsonSafe<Record<string, unknown>>(payloadJson, {});
  const values = Object.values(payload)
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim());
  return [title, ...values].filter(Boolean).join("\n\n");
}

function scoreText(query: string, text: string): number {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (terms.length === 0) return 0;
  const haystack = text.toLowerCase();
  let score = 0;
  for (const term of terms) {
    let from = 0;
    let count = 0;
    for (;;) {
      const hit = haystack.indexOf(term, from);
      if (hit < 0) break;
      count += 1;
      from = hit + term.length;
    }
    score += count * 2;
    if (haystack.includes(term)) score += 1;
  }
  if (terms.length > 1 && haystack.includes(query.toLowerCase())) score += 5;
  return score;
}

function makeSnippet(text: string, query: string, max = 240): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const lower = clean.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const found = lower.indexOf(term);
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  if (at < 0) return clean.slice(0, max);
  const start = Math.max(0, at - 60);
  const end = Math.min(clean.length, start + max);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end).trim()}${end < clean.length ? "…" : ""}`;
}

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const project = await prisma.project.findUnique({
    where: { id: entityId },
    select: { workspaceId: true },
  });
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "knowledge",
      entityId,
      workspaceId: project?.workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class KnowledgeService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadProjectForIngest(userId: string, projectId: string) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "ingest knowledge");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before ingestion.");
    }
    return project;
  }

  private async resolveSource(
    projectId: string,
    input: IngestRequestInput,
  ): Promise<{ title: string; sourceId: string | null; sourceVersion: number; text: string }> {
    if (input.sourceKind === "TEXT") {
      return {
        title: input.title ?? "",
        sourceId: null,
        sourceVersion: 0,
        text: input.text ?? "",
      };
    }
    if (input.sourceKind === "ARTIFACT") {
      const artifact = await prisma.artifact.findUnique({ where: { id: input.sourceId ?? "" } });
      if (!artifact || artifact.projectId !== projectId) {
        throw new NotFoundException("Artifact not found in this project");
      }
      if (artifact.status === "ARCHIVED") {
        throw new BadRequestException("This artifact is archived and cannot be ingested.");
      }
      const revision = await prisma.artifactRevision.findUnique({
        where: {
          artifactId_version: { artifactId: artifact.id, version: artifact.currentVersion },
        },
      });
      if (!revision) throw new NotFoundException("Current artifact revision not found");
      return {
        title: artifact.title,
        sourceId: artifact.id,
        sourceVersion: artifact.currentVersion,
        text: revision.content,
      };
    }
    const entity = await prisma.productEntity.findUnique({ where: { id: input.sourceId ?? "" } });
    if (!entity || entity.projectId !== projectId) {
      throw new NotFoundException("Entity not found in this project");
    }
    if (entity.status === "ARCHIVED") {
      throw new BadRequestException("This entity is archived and cannot be ingested.");
    }
    return {
      title: entity.title,
      sourceId: entity.id,
      sourceVersion: entity.version,
      text: flattenEntityText(entity.title, entity.payloadJson),
    };
  }

  async ingest(
    userId: string,
    projectId: string,
    input: IngestRequestInput,
  ): Promise<IngestResultDto> {
    const project = await this.loadProjectForIngest(userId, projectId);
    const source = await this.resolveSource(project.id, input);
    const drafts = chunkText(
      source.text,
      input.chunkSize ?? DEFAULT_CHUNK_SIZE,
      input.overlap ?? DEFAULT_OVERLAP,
    );
    for (const draft of drafts) {
      draft.chunkId = makeChunkId({
        projectId: project.id,
        sourceKind: input.sourceKind,
        sourceId: source.sourceId,
        sourceVersion: source.sourceVersion,
        chunkIndex: draft.chunkIndex,
        contentHash: draft.contentHash,
      });
    }
    const now = new Date();

    const existing = await prisma.knowledgeChunk.findMany({
      where: {
        projectId: project.id,
        sourceKind: input.sourceKind,
        sourceId: source.sourceId,
        sourceVersion: source.sourceVersion,
      },
      select: { chunkIndex: true, contentHash: true },
    });
    const sameHashes =
      existing.length === drafts.length &&
      drafts.every((draft) => {
        const row = existing.find((item) => item.chunkIndex === draft.chunkIndex);
        return row?.contentHash === draft.contentHash;
      });
    if (sameHashes && drafts.length > 0) {
      return {
        projectId: project.id,
        sourceKind: input.sourceKind,
        sourceId: source.sourceId,
        sourceTitle: source.title,
        sourceVersion: source.sourceVersion,
        chunkCount: drafts.length,
        duplicatesSkipped: true,
        totalChars: drafts.reduce((sum, draft) => sum + draft.text.length, 0),
        createdAt: now.toISOString(),
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.knowledgeChunk.deleteMany({
        where: {
          projectId: project.id,
          sourceKind: input.sourceKind,
          sourceId: source.sourceId,
          sourceVersion: source.sourceVersion,
        },
      });
      for (const draft of drafts) {
        await tx.knowledgeChunk.create({
          data: {
            id: draft.chunkId,
            projectId: project.id,
            sourceKind: input.sourceKind,
            sourceId: source.sourceId,
            sourceTitle: source.title,
            sourceVersion: source.sourceVersion,
            chunkIndex: draft.chunkIndex,
            startOffset: draft.startOffset,
            endOffset: draft.endOffset,
            contentHash: draft.contentHash,
            text: draft.text,
            createdBy: userId,
          },
        });
      }
    });

    await writeAudit(userId, "knowledge.ingested", project.id, {
      sourceKind: input.sourceKind,
      sourceId: source.sourceId,
      sourceVersion: source.sourceVersion,
      chunkCount: drafts.length,
    });

    return {
      projectId: project.id,
      sourceKind: input.sourceKind,
      sourceId: source.sourceId,
      sourceTitle: source.title,
      sourceVersion: source.sourceVersion,
      chunkCount: drafts.length,
      duplicatesSkipped: false,
      totalChars: drafts.reduce((sum, draft) => sum + draft.text.length, 0),
      createdAt: now.toISOString(),
    };
  }

  async search(
    userId: string,
    projectId: string,
    input: SearchRequestInput,
  ): Promise<SearchResultDto> {
    await this.authz.assertProjectAccess(userId, projectId);
    if (input.mode !== "keyword") {
      throw new BadRequestException(
        "Semantic and hybrid search need an embedding provider. Use keyword mode.",
      );
    }

    const rows = await prisma.knowledgeChunk.findMany({
      where: {
        projectId,
        ...(input.sourceKind ? { sourceKind: input.sourceKind } : {}),
        ...(input.version !== undefined ? { sourceVersion: input.version } : {}),
      },
      take: 1000,
    });

    const currentVersions = new Map<string, number>();
    for (const row of rows) {
      const key = `${row.sourceKind}|${row.sourceId ?? ""}`;
      const current = currentVersions.get(key) ?? row.sourceVersion;
      currentVersions.set(key, Math.max(current, row.sourceVersion));
    }

    const hits: SearchHitDto[] = [];
    for (const row of rows) {
      if (
        input.version === undefined &&
        row.sourceVersion !== currentVersions.get(`${row.sourceKind}|${row.sourceId ?? ""}`)
      ) {
        continue;
      }
      // Deleted-content exclusion: skip chunks whose source is now gone or archived.
      if (row.sourceKind === "ARTIFACT" && row.sourceId) {
        const artifact = await prisma.artifact.findUnique({
          where: { id: row.sourceId },
          select: { status: true, projectId: true },
        });
        if (!artifact || artifact.status === "ARCHIVED" || artifact.projectId !== projectId)
          continue;
      }
      if (row.sourceKind === "ENTITY" && row.sourceId) {
        const entity = await prisma.productEntity.findUnique({
          where: { id: row.sourceId },
          select: { status: true, projectId: true },
        });
        if (!entity || entity.status === "ARCHIVED" || entity.projectId !== projectId) continue;
      }
      const score = scoreText(input.query, row.text);
      if (score <= 0) continue;
      hits.push({
        chunkId: row.id,
        score,
        text: row.text,
        sourceKind: row.sourceKind as SearchHitDto["sourceKind"],
        sourceId: row.sourceId,
        sourceTitle: row.sourceTitle,
        sourceVersion: row.sourceVersion,
        chunkIndex: row.chunkIndex,
        startOffset: row.startOffset,
        endOffset: row.endOffset,
        contentHash: row.contentHash,
      });
    }
    hits.sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex);

    return {
      projectId,
      mode: input.mode,
      hits: hits.slice(0, input.limit),
    };
  }

  /**
   * 3.1.7: workspace-wide keyword search for the IDE.
   * Searches live projects, artifacts, and entities plus ingested knowledge
   * chunks. Authorization runs first; outsiders get 404 and learn nothing.
   * A live hit is dropped when a knowledge hit for the same record exists.
   */
  async searchWorkspace(
    userId: string,
    workspaceId: string,
    input: WorkspaceSearchRequestInput,
  ): Promise<WorkspaceSearchResultDto> {
    await this.authz.assertWorkspaceAccess(userId, workspaceId);
    if (input.mode !== "keyword") {
      throw new BadRequestException(
        "Semantic and hybrid search need an embedding provider. Use keyword mode.",
      );
    }
    const projects = await prisma.project.findMany({
      where: {
        workspaceId,
        status: { not: "ARCHIVED" },
        ...(input.projectId ? { id: input.projectId } : {}),
      },
      select: { id: true, name: true, description: true, status: true },
    });
    if (input.projectId && projects.length === 0) {
      throw new NotFoundException("Project not found in this workspace");
    }
    const projectIds = projects.map((project) => project.id);
    const projectNames = new Map(projects.map((project) => [project.id, project.name]));
    const hits: WorkspaceSearchHitDto[] = [];
    const wants = (kind: WorkspaceSearchHitDto["kind"]): boolean =>
      !input.kind || input.kind === kind;

    if (wants("project")) {
      for (const project of projects) {
        const score = scoreText(input.query, `${project.name}\n${project.description ?? ""}`);
        if (score <= 0) continue;
        hits.push({
          kind: "project",
          id: project.id,
          projectId: project.id,
          projectName: project.name,
          title: project.name,
          score,
          snippet: makeSnippet(project.description ?? project.name, input.query),
          status: project.status,
          version: 0,
          entityType: null,
          sourceKind: null,
          sourceId: null,
          sourcePreview: null,
        });
      }
    }

    if (projectIds.length > 0 && wants("artifact")) {
      const artifacts = await prisma.artifact.findMany({
        where: { projectId: { in: projectIds }, status: { not: "ARCHIVED" } },
        select: { id: true, projectId: true, title: true, status: true, currentVersion: true },
      });
      for (const artifact of artifacts) {
        const revision = await prisma.artifactRevision.findUnique({
          where: {
            artifactId_version: { artifactId: artifact.id, version: artifact.currentVersion },
          },
          select: { content: true },
        });
        const score =
          scoreText(input.query, artifact.title) * 3 +
          scoreText(input.query, revision?.content ?? "");
        if (score <= 0) continue;
        hits.push({
          kind: "artifact",
          id: artifact.id,
          projectId: artifact.projectId,
          projectName: projectNames.get(artifact.projectId) ?? null,
          title: artifact.title,
          score,
          snippet: makeSnippet(revision?.content ?? artifact.title, input.query),
          status: artifact.status,
          version: artifact.currentVersion,
          entityType: null,
          sourceKind: "ARTIFACT",
          sourceId: artifact.id,
          sourcePreview: null,
        });
      }
    }

    if (projectIds.length > 0 && wants("entity")) {
      const entities = await prisma.productEntity.findMany({
        where: {
          projectId: { in: projectIds },
          status: { not: "ARCHIVED" },
          ...(input.entityType ? { type: input.entityType } : {}),
        },
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          version: true,
          type: true,
          payloadJson: true,
        },
      });
      for (const entity of entities) {
        const flat = flattenEntityText(entity.title, entity.payloadJson);
        const score = scoreText(input.query, entity.title) * 3 + scoreText(input.query, flat);
        if (score <= 0) continue;
        const refs = await prisma.sourceReference.findMany({
          where: { entityId: entity.id },
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { excerpt: true, sourceLocation: true },
        });
        const ref = refs[0];
        hits.push({
          kind: "entity",
          id: entity.id,
          projectId: entity.projectId,
          projectName: projectNames.get(entity.projectId) ?? null,
          title: entity.title,
          score,
          snippet: makeSnippet(flat, input.query),
          status: entity.status,
          version: entity.version,
          entityType: entity.type,
          sourceKind: "ENTITY",
          sourceId: entity.id,
          sourcePreview: ref ? (ref.excerpt ?? ref.sourceLocation).slice(0, 400) : null,
        });
      }
    }

    if (projectIds.length > 0 && wants("knowledge")) {
      const rows = await prisma.knowledgeChunk.findMany({
        where: { projectId: { in: projectIds } },
        take: 5000,
      });
      const currents = new Map<string, number>();
      for (const row of rows) {
        const key = `${row.projectId}|${row.sourceKind}|${row.sourceId ?? ""}`;
        currents.set(key, Math.max(currents.get(key) ?? row.sourceVersion, row.sourceVersion));
      }
      const covered = new Set(
        hits
          .filter((hit) => hit.kind === "artifact" || hit.kind === "entity")
          .map((hit) => `${hit.projectId}|${hit.kind.toUpperCase()}|${hit.id}`),
      );
      for (const row of rows) {
        const key = `${row.projectId}|${row.sourceKind}|${row.sourceId ?? ""}`;
        if (row.sourceVersion !== currents.get(key)) continue;
        if (row.sourceKind === "ARTIFACT" && row.sourceId) {
          const artifact = await prisma.artifact.findUnique({
            where: { id: row.sourceId },
            select: { status: true, projectId: true },
          });
          if (!artifact || artifact.status === "ARCHIVED" || artifact.projectId !== row.projectId)
            continue;
        }
        if (row.sourceKind === "ENTITY" && row.sourceId) {
          const entity = await prisma.productEntity.findUnique({
            where: { id: row.sourceId },
            select: { status: true, projectId: true, type: true },
          });
          if (!entity || entity.status === "ARCHIVED" || entity.projectId !== row.projectId)
            continue;
          if (input.entityType && entity.type !== input.entityType) continue;
        }
        const score = scoreText(input.query, row.text);
        if (score <= 0) continue;
        if (covered.has(key)) continue;
        hits.push({
          kind: "knowledge",
          id: row.id,
          projectId: row.projectId,
          projectName: projectNames.get(row.projectId) ?? null,
          title: row.sourceTitle || "Knowledge note",
          score,
          snippet: makeSnippet(row.text, input.query),
          status: "ACTIVE",
          version: row.sourceVersion,
          entityType: null,
          sourceKind: row.sourceKind as WorkspaceSearchHitDto["sourceKind"],
          sourceId: row.sourceId,
          sourcePreview: null,
        });
      }
    }

    hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    return { workspaceId, mode: input.mode, hits: hits.slice(0, input.limit) };
  }
}
