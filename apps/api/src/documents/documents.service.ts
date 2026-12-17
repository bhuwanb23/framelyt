import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  artifactStatusForDocument,
  collectCitations,
  collectEmbeds,
  collectReferences,
  emptyProseMirrorDocString,
  parseProseMirrorDoc,
  proseMirrorNodeText,
  validateBlockIds,
  type ArtifactDto,
  type CitationResolutionDto,
  type CreateDocumentInput,
  type DocumentDto,
  type DocumentReferenceResolutionDto,
  type DocumentStatus,
  type DocumentSummaryDto,
  type DocumentType,
  type DuplicateDocumentInput,
  type EmbedResolutionDto,
  type LabelVersionRequestInput,
  type LabelVersionResultDto,
  type ProseMirrorNodeLike,
  type UpdateDocumentInput,
} from "@onesource/shared";
import { ArtifactsService } from "../artifacts/artifacts.service.js";
import { AuthorizationService } from "../common/authorization.service.js";

type DocumentRow = {
  id: string;
  artifactId: string;
  documentType: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * 3.4.2: Document Studio domain service. A Document is metadata 1:1 with
 * an Artifact; content, revisions, restore, duplicate/archive, and
 * approvals all stay in the Artifact Engine (ADR-3.4-1). This service
 * only adds document types/statuses, ProseMirror validation, and the
 * derived artifact-status sync (ADR-3.4-3).
 */
@Injectable()
export class DocumentsService {
  constructor(
    @Inject(ArtifactsService) private readonly artifacts: ArtifactsService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
  ) {}

  private validateContent(content: string): void {
    const doc = parseProseMirrorDoc(content);
    if (!doc) {
      throw new BadRequestException(
        'Document content must be ProseMirror JSON ({"type":"doc","content":[...]}).',
      );
    }
    const issues = validateBlockIds(doc);
    if (issues.length > 0) {
      throw new BadRequestException(issues.join(" "));
    }
    // 3.4.9/3.4.11: reference and embed blocks must point somewhere.
    const walk = (node: ProseMirrorNodeLike): void => {
      if (node.type === "reference") {
        const entityId = node.attrs?.entityId;
        if (typeof entityId !== "string" || entityId.trim() === "") {
          issues.push("Reference blocks must link an entity (entityId).");
        }
      }
      if (node.type === "embeddedArtifact") {
        const artifactId = node.attrs?.artifactId;
        if (typeof artifactId !== "string" || artifactId.trim() === "") {
          issues.push("Embedded artifact blocks must reference an artifact (artifactId).");
        }
      }
      for (const child of node.content ?? []) walk(child);
    };
    walk(doc);
    if (issues.length > 0) {
      throw new BadRequestException(issues.join(" "));
    }
  }

  private toSummary(
    artifact: ArtifactDto,
    row: DocumentRow,
    workspaceId: string,
  ): DocumentSummaryDto {
    return {
      id: row.id,
      artifactId: artifact.id,
      projectId: artifact.projectId,
      workspaceId,
      documentType: row.documentType as DocumentType,
      title: artifact.title,
      status: row.status as DocumentStatus,
      currentRevision: artifact.currentVersion,
      createdBy: artifact.createdBy,
      updatedBy: artifact.updatedBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toDto(artifact: ArtifactDto, row: DocumentRow, workspaceId: string): DocumentDto {
    return {
      ...this.toSummary(artifact, row, workspaceId),
      contentFormat: "JSON",
      content: artifact.content,
    };
  }

  private async workspaceIdForProject(projectId: string): Promise<string> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    return project?.workspaceId ?? "";
  }

  private async loadDocumentRow(artifactId: string): Promise<DocumentRow> {
    const row = await prisma.document.findUnique({ where: { artifactId } });
    if (!row) throw new NotFoundException("Document not found");
    return row;
  }

  async createDocument(
    userId: string,
    projectId: string,
    input: CreateDocumentInput,
  ): Promise<DocumentDto> {
    const content = input.content ?? emptyProseMirrorDocString(randomUUID());
    this.validateContent(content);
    const artifact = await this.artifacts.createArtifact(userId, projectId, {
      type: "DOCUMENT",
      title: input.title,
      contentFormat: "JSON",
      content,
      status: "DRAFT",
    });
    const row = await prisma.document.create({
      data: {
        artifactId: artifact.id,
        documentType: input.documentType ?? "CUSTOM",
        status: "DRAFT",
      },
    });
    return this.toDto(artifact, row, await this.workspaceIdForProject(projectId));
  }

  async getDocument(userId: string, artifactId: string): Promise<DocumentDto> {
    const artifact = await this.artifacts.getArtifact(userId, artifactId);
    const row = await this.loadDocumentRow(artifactId);
    return this.toDto(artifact, row, await this.workspaceIdForProject(artifact.projectId));
  }

  async listDocuments(userId: string, projectId: string): Promise<DocumentSummaryDto[]> {
    const { project } = await this.authz.assertProjectAccess(userId, projectId);
    const [artifacts, rows] = await Promise.all([
      this.artifacts.listArtifacts(userId, projectId),
      prisma.document.findMany({
        where: { artifact: { projectId, type: "DOCUMENT" } },
      }),
    ]);
    const byArtifactId = new Map(rows.map((r) => [r.artifactId, r]));
    return artifacts
      .filter((a) => a.type === "DOCUMENT" && byArtifactId.has(a.id))
      .map((a) =>
        this.toSummary(
          { ...a, content: "", contentFormat: "JSON" },
          byArtifactId.get(a.id) as DocumentRow,
          project.workspaceId,
        ),
      );
  }

  async updateDocument(
    userId: string,
    artifactId: string,
    input: UpdateDocumentInput,
  ): Promise<DocumentDto> {
    const row = await this.loadDocumentRow(artifactId);
    if (input.content !== undefined) this.validateContent(input.content);
    const updated = await this.artifacts.updateArtifact(userId, artifactId, {
      title: input.title,
      status: input.status ? artifactStatusForDocument(input.status) : undefined,
      content: input.content,
      contentFormat: input.content !== undefined ? "JSON" : undefined,
      expectedVersion: input.expectedVersion,
      reason: input.reason,
    });
    let nextRow = row;
    if (input.status && input.status !== row.status) {
      nextRow = await prisma.document.update({
        where: { id: row.id },
        data: { status: input.status },
      });
    }
    return this.toDto(updated, nextRow, await this.workspaceIdForProject(updated.projectId));
  }

  async duplicateDocument(
    userId: string,
    artifactId: string,
    input: DuplicateDocumentInput,
  ): Promise<DocumentDto> {
    const source = await this.loadDocumentRow(artifactId);
    const copy = await this.artifacts.duplicateArtifact(userId, artifactId, {
      title: input.title,
    });
    const row = await prisma.document.create({
      data: {
        artifactId: copy.id,
        documentType: source.documentType,
        status: "DRAFT",
      },
    });
    return this.toDto(copy, row, await this.workspaceIdForProject(copy.projectId));
  }

  // -------------------------------------------------------------------------
  // 3.4.9: Product Brain reference resolution. Entities are scoped to the
  // document's project; missing or cross-project ids resolve found:false
  // (no cross-project leak).
  // -------------------------------------------------------------------------

  private async loadDoc(userId: string, artifactId: string): Promise<ArtifactDto> {
    const artifact = await this.artifacts.getArtifact(userId, artifactId);
    await this.loadDocumentRow(artifactId);
    return artifact;
  }

  async getReferenceResolutions(
    userId: string,
    artifactId: string,
  ): Promise<DocumentReferenceResolutionDto[]> {
    const artifact = await this.loadDoc(userId, artifactId);
    const doc = parseProseMirrorDoc(artifact.content) as ProseMirrorNodeLike;
    const refs = collectReferences(doc);
    const ids = [...new Set(refs.map((r) => r.entityId).filter(Boolean))];
    const entities = ids.length
      ? await prisma.productEntity.findMany({
          where: { id: { in: ids }, projectId: artifact.projectId },
        })
      : [];
    const byId = new Map(entities.map((e) => [e.id, e]));
    return refs.map((r) => {
      const entity = byId.get(r.entityId);
      return {
        blockId: r.blockId,
        entityId: r.entityId,
        label: r.label,
        found: Boolean(entity),
        entityType: entity?.type ?? r.entityType,
        title: entity?.title ?? null,
        status: entity?.status ?? null,
        version: entity?.version ?? null,
      };
    });
  }

  // -------------------------------------------------------------------------
  // 3.4.10: citation validity. Deterministic excerpt matching (not semantic
  // entailment). Precedence: missing > stale-version > supported/unsupported.
  // -------------------------------------------------------------------------

  private normalize(value: string): string {
    return value.toLowerCase().replace(/\s+/g, " ").trim();
  }

  async getCitationResolutions(
    userId: string,
    artifactId: string,
  ): Promise<CitationResolutionDto[]> {
    const artifact = await this.loadDoc(userId, artifactId);
    const doc = parseProseMirrorDoc(artifact.content) as ProseMirrorNodeLike;
    const citations = collectCitations(doc);
    const ids = [...new Set(citations.map((c) => c.entityId).filter(Boolean))];
    const entities = ids.length
      ? await prisma.productEntity.findMany({
          where: { id: { in: ids }, projectId: artifact.projectId },
        })
      : [];
    const entityById = new Map(entities.map((e) => [e.id, e]));
    // Citations inserted from knowledge hits quote chunk text, so chunk
    // text for the cited source counts as supporting evidence too.
    const chunks = ids.length
      ? await prisma.knowledgeChunk.findMany({
          where: { sourceId: { in: ids } },
          select: { sourceId: true, text: true },
        })
      : [];
    const chunkTextBySource = new Map<string, string>();
    for (const chunk of chunks) {
      if (!chunk.sourceId) continue;
      const prev = chunkTextBySource.get(chunk.sourceId) ?? "";
      chunkTextBySource.set(chunk.sourceId, `${prev} ${chunk.text}`);
    }
    const artifactIds = ids.filter((id) => !entityById.has(id));
    const sourceArtifacts = artifactIds.length
      ? await prisma.artifact.findMany({
          where: { id: { in: artifactIds }, projectId: artifact.projectId },
          include: { revisions: { orderBy: { version: "desc" }, take: 1 } },
        })
      : [];
    const artById = new Map(sourceArtifacts.map((a) => [a.id, a]));

    return citations.map((c) => {
      const base = {
        blockId: c.blockId,
        label: c.label,
        sourceId: c.entityId,
        sourceVersion: c.sourceVersion,
        sourceLocation: c.sourceLocation,
        excerpt: c.excerpt,
      };
      const entity = entityById.get(c.entityId);
      if (entity) {
        if (entity.status === "ARCHIVED") {
          return {
            ...base,
            currentVersion: entity.version,
            status: "missing" as const,
            sourceTitle: entity.title,
          };
        }
        if (c.sourceVersion !== null && c.sourceVersion !== entity.version) {
          return {
            ...base,
            currentVersion: entity.version,
            status: "stale-version" as const,
            sourceTitle: entity.title,
          };
        }
        const sourceText = this.normalize(
          `${entity.title} ${entity.payloadJson} ${chunkTextBySource.get(entity.id) ?? ""}`,
        );
        const supported = c.excerpt ? sourceText.includes(this.normalize(c.excerpt)) : true;
        return {
          ...base,
          currentVersion: entity.version,
          status: supported ? ("supported" as const) : ("unsupported" as const),
          sourceTitle: entity.title,
        };
      }
      const source = artById.get(c.entityId);
      if (!source) {
        return {
          ...base,
          currentVersion: null,
          status: "missing" as const,
          sourceTitle: null,
        };
      }
      const revision = source.revisions[0];
      const currentVersion = revision?.version ?? source.currentVersion;
      if (c.sourceVersion !== null && c.sourceVersion !== currentVersion) {
        return {
          ...base,
          currentVersion,
          status: "stale-version" as const,
          sourceTitle: source.title,
        };
      }
      let contentText = revision?.content ?? "";
      if (revision?.contentFormat === "JSON") {
        const parsed = parseProseMirrorDoc(contentText) as ProseMirrorNodeLike | null;
        if (parsed) contentText = proseMirrorNodeText(parsed);
      }
      const sourceText = this.normalize(
        `${source.title} ${contentText} ${chunkTextBySource.get(source.id) ?? ""}`,
      );
      const supported = c.excerpt ? sourceText.includes(this.normalize(c.excerpt)) : true;
      return {
        ...base,
        currentVersion,
        status: supported ? ("supported" as const) : ("unsupported" as const),
        sourceTitle: source.title,
      };
    });
  }

  // -------------------------------------------------------------------------
  // 3.4.11: embedded artifacts. Artifact embeds only (entity embeds are not
  // resolved here). Cross-project artifacts surface as forbidden.
  // -------------------------------------------------------------------------

  async getEmbedResolutions(userId: string, artifactId: string): Promise<EmbedResolutionDto[]> {
    const artifact = await this.loadDoc(userId, artifactId);
    const doc = parseProseMirrorDoc(artifact.content) as ProseMirrorNodeLike;
    const embeds = collectEmbeds(doc);
    const ids = [...new Set(embeds.map((e) => e.artifactId).filter(Boolean))];
    const sources = ids.length
      ? await prisma.artifact.findMany({ where: { id: { in: ids } } })
      : [];
    const byId = new Map(sources.map((a) => [a.id, a]));
    return embeds.map((e) => {
      const base = {
        blockId: e.blockId,
        artifactId: e.artifactId,
        pinnedVersion: e.pinnedVersion,
      };
      const source = byId.get(e.artifactId);
      if (!source) {
        return {
          ...base,
          currentVersion: null,
          title: null,
          artifactType: null,
          status: null,
          state: "missing" as const,
        };
      }
      if (source.projectId !== artifact.projectId) {
        return {
          ...base,
          currentVersion: null,
          title: null,
          artifactType: null,
          status: null,
          state: "forbidden" as const,
        };
      }
      const state =
        e.pinnedVersion === null
          ? ("live" as const)
          : e.pinnedVersion < source.currentVersion
            ? ("outdated" as const)
            : ("pinned-current" as const);
      return {
        ...base,
        currentVersion: source.currentVersion,
        title: source.title,
        artifactType: source.type,
        status: source.status,
        state,
      };
    });
  }

  // -------------------------------------------------------------------------
  // 3.4.12: name/note a revision. Member+ only (labels are annotations,
  // not content writes); history rows themselves are never deleted and
  // restore stays copy-forward.
  // -------------------------------------------------------------------------

  async labelVersion(
    userId: string,
    artifactId: string,
    version: number,
    input: LabelVersionRequestInput,
  ): Promise<LabelVersionResultDto> {
    const artifact = await this.artifacts.getArtifact(userId, artifactId);
    await this.loadDocumentRow(artifactId);
    const { role } = await this.authz.assertProjectAccess(userId, artifact.projectId);
    this.authz.assertRole(role, "member", "label document versions");
    const existing = await prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId, version } },
    });
    if (!existing) throw new NotFoundException("Version not found");
    const updated = await prisma.artifactRevision.update({
      where: { artifactId_version: { artifactId, version } },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
    });
    return { version: updated.version, label: updated.label, note: updated.note };
  }
}
