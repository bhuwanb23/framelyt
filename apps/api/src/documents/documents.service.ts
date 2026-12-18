import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  artifactStatusForDocument,
  collectCitations,
  collectEmbeds,
  collectReferences,
  diffProseMirrorBlocks,
  emptyProseMirrorDocString,
  parseProseMirrorDoc,
  proseMirrorNodeText,
  validateBlockIds,
  type ArtifactDto,
  type CitationResolutionDto,
  type CreateDocumentBranchInput,
  type CreateDocumentInput,
  type DocumentBranchCompareDto,
  type DocumentBranchDto,
  type DocumentDto,
  type DocumentReferenceResolutionDto,
  type DocumentStatus,
  type DocumentSummaryDto,
  type DocumentType,
  type DocumentImpactEntryDto,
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
  branchOfArtifactId: string | null;
  branchName: string | null;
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

  /**
   * 3.4.14: stamp plain reference nodes with the linked entity's current
   * version so later scans can detect drift deterministically. Rides the
   * same write (no extra revision). Citations keep their own
   * sourceVersion; unresolved/missing entities are left unstamped.
   */
  private async stampEntityVersions(content: string, projectId: string): Promise<string> {
    const doc = parseProseMirrorDoc(content) as ProseMirrorNodeLike | null;
    if (!doc) return content;
    const targets: { node: ProseMirrorNodeLike; entityId: string }[] = [];
    const walk = (node: ProseMirrorNodeLike): void => {
      if (
        node.type === "reference" &&
        // Plain references (not citations) carry no sourceVersion; the
        // editor schema materializes it as null on UI-inserted nodes, so
        // accept both null and undefined (3.4.20 CRM scenario exposed
        // UI-linked references otherwise never stamping → impact
        // reported them "unknown" instead of stale/current).
        node.attrs?.sourceVersion == null &&
        typeof node.attrs?.entityId === "string" &&
        node.attrs.entityId
      ) {
        targets.push({ node, entityId: node.attrs.entityId });
      }
      for (const child of node.content ?? []) walk(child);
    };
    walk(doc);
    if (targets.length === 0) return content;
    const ids = [...new Set(targets.map((t) => t.entityId))];
    const entities = await prisma.productEntity.findMany({
      where: { id: { in: ids }, projectId },
      select: { id: true, version: true },
    });
    const versionById = new Map(entities.map((e) => [e.id, e.version]));
    let changed = false;
    for (const target of targets) {
      const version = versionById.get(target.entityId);
      if (version === undefined) continue;
      target.node.attrs = { ...(target.node.attrs ?? {}), entityVersion: version };
      changed = true;
    }
    return changed ? JSON.stringify(doc) : content;
  }

  async createDocument(
    userId: string,
    projectId: string,
    input: CreateDocumentInput,
  ): Promise<DocumentDto> {
    const rawContent = input.content ?? emptyProseMirrorDocString(randomUUID());
    this.validateContent(rawContent);
    const content = await this.stampEntityVersions(rawContent, projectId);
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
    let content = input.content;
    if (input.content !== undefined) {
      this.validateContent(input.content);
      const existing = await this.artifacts.getArtifact(userId, artifactId);
      content = await this.stampEntityVersions(input.content, existing.projectId);
    }
    const updated = await this.artifacts.updateArtifact(userId, artifactId, {
      title: input.title,
      status: input.status ? artifactStatusForDocument(input.status) : undefined,
      content,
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
  // 3.4.18: lean Document Branches. A branch is a duplicate of the source
  // document stamped with branchOfArtifactId/branchName. Compare is a
  // read-only block diff of the two heads; applying changes back goes
  // through the existing suggest-edit pipeline (no automatic merge).
  // -------------------------------------------------------------------------

  private toBranchDto(row: DocumentRow, title: string): DocumentBranchDto {
    return {
      documentId: row.id,
      artifactId: row.artifactId,
      title,
      branchName: row.branchName,
      branchOfArtifactId: row.branchOfArtifactId,
      status: row.status as DocumentStatus,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createBranch(
    userId: string,
    artifactId: string,
    input: CreateDocumentBranchInput,
  ): Promise<DocumentBranchDto> {
    await this.loadDocumentRow(artifactId);
    const artifact = await this.artifacts.getArtifact(userId, artifactId);
    const { role } = await this.authz.assertProjectAccess(userId, artifact.projectId);
    this.authz.assertRole(role, "member", "create a document branch");
    const copy = await this.duplicateDocument(userId, artifactId, {
      title: `${artifact.title} (${input.name})`,
    });
    const row = await prisma.document.update({
      where: { artifactId: copy.artifactId },
      data: { branchOfArtifactId: artifactId, branchName: input.name },
    });
    await prisma.auditEvent.create({
      data: {
        action: "document.branch_created",
        entity: "document",
        entityId: copy.artifactId,
        workspaceId: copy.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({ sourceArtifactId: artifactId, branchName: input.name }),
      },
    });
    return this.toBranchDto(row, copy.title);
  }

  async listBranches(userId: string, artifactId: string): Promise<DocumentBranchDto[]> {
    await this.loadDocumentRow(artifactId);
    await this.artifacts.getArtifact(userId, artifactId);
    const rows = await prisma.document.findMany({
      where: { branchOfArtifactId: artifactId },
      orderBy: { createdAt: "asc" },
    });
    const out: DocumentBranchDto[] = [];
    for (const row of rows) {
      const artifact = await this.artifacts.getArtifact(userId, row.artifactId);
      out.push(this.toBranchDto(row, artifact.title));
    }
    return out;
  }

  async compareBranch(
    userId: string,
    artifactId: string,
    branchArtifactId: string,
  ): Promise<DocumentBranchCompareDto> {
    await this.loadDocumentRow(artifactId);
    const branchRow = await prisma.document.findUnique({
      where: { artifactId: branchArtifactId },
    });
    if (!branchRow || branchRow.branchOfArtifactId !== artifactId) {
      throw new NotFoundException("Document branch not found");
    }
    const source = await this.loadDoc(userId, artifactId);
    const branch = await this.loadDoc(userId, branchArtifactId);
    const before = parseProseMirrorDoc(source.content) as ProseMirrorNodeLike | null;
    const after = parseProseMirrorDoc(branch.content) as ProseMirrorNodeLike | null;
    const diffs = before && after ? diffProseMirrorBlocks(before, after) : [];
    return {
      source: { artifactId, title: source.title },
      branch: {
        artifactId: branchArtifactId,
        title: branch.title,
        branchName: branchRow.branchName,
      },
      diffs,
    };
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
  // 3.4.14: Living Documents impact scan. Deterministic only — compares
  // stamped baselines (entityVersion / citation sourceVersion / embed pin)
  // against current versions. Unstamped baselines report "unknown".
  // -------------------------------------------------------------------------

  async getImpact(userId: string, artifactId: string): Promise<DocumentImpactEntryDto[]> {
    const artifact = await this.loadDoc(userId, artifactId);
    const doc = parseProseMirrorDoc(artifact.content) as ProseMirrorNodeLike;
    const refs = collectReferences(doc);
    const cits = collectCitations(doc);
    const citBlockIds = new Set(cits.map((c) => c.blockId));
    const embeds = collectEmbeds(doc);

    const entityIds = [
      ...new Set([...refs.map((r) => r.entityId), ...cits.map((c) => c.entityId)].filter(Boolean)),
    ];
    const entities = entityIds.length
      ? await prisma.productEntity.findMany({
          where: { id: { in: entityIds }, projectId: artifact.projectId },
        })
      : [];
    const entityById = new Map(entities.map((e) => [e.id, e]));

    const artifactIds = [
      ...new Set([
        ...embeds.map((e) => e.artifactId),
        ...cits.map((c) => c.entityId).filter((id) => id && !entityById.has(id)),
      ]),
    ].filter(Boolean);
    const sources = artifactIds.length
      ? await prisma.artifact.findMany({ where: { id: { in: artifactIds } } })
      : [];
    const artById = new Map(sources.map((a) => [a.id, a]));

    const entries: DocumentImpactEntryDto[] = [];
    const entityState = (
      baseline: number | null,
      entity: { version: number; status: string } | undefined,
    ): { currentVersion: number | null; state: DocumentImpactEntryDto["state"] } => {
      if (!entity) return { currentVersion: null, state: "missing" };
      if (entity.status === "ARCHIVED") {
        return { currentVersion: entity.version, state: "missing" };
      }
      if (baseline === null) return { currentVersion: entity.version, state: "unknown" };
      return {
        currentVersion: entity.version,
        state: baseline === entity.version ? "current" : "stale",
      };
    };

    for (const ref of refs) {
      if (citBlockIds.has(ref.blockId)) continue;
      const entity = entityById.get(ref.entityId);
      const { currentVersion, state } = entityState(ref.entityVersion, entity);
      entries.push({
        blockId: ref.blockId,
        kind: "reference",
        title: entity?.title ?? ref.label ?? null,
        refId: ref.entityId,
        baselineVersion: ref.entityVersion,
        currentVersion,
        state,
      });
    }
    for (const cit of cits) {
      const entity = entityById.get(cit.entityId);
      if (entity) {
        const { currentVersion, state } = entityState(cit.sourceVersion, entity);
        entries.push({
          blockId: cit.blockId,
          kind: "citation",
          title: entity.title,
          refId: cit.entityId,
          baselineVersion: cit.sourceVersion,
          currentVersion,
          state,
        });
        continue;
      }
      const source = artById.get(cit.entityId);
      if (!source || source.projectId !== artifact.projectId) {
        entries.push({
          blockId: cit.blockId,
          kind: "citation",
          title: null,
          refId: cit.entityId,
          baselineVersion: cit.sourceVersion,
          currentVersion: null,
          state: "missing",
        });
        continue;
      }
      entries.push({
        blockId: cit.blockId,
        kind: "citation",
        title: source.title,
        refId: cit.entityId,
        baselineVersion: cit.sourceVersion,
        currentVersion: source.currentVersion,
        state:
          cit.sourceVersion === null
            ? "unknown"
            : cit.sourceVersion === source.currentVersion
              ? "current"
              : "stale",
      });
    }
    for (const embed of embeds) {
      const source = artById.get(embed.artifactId);
      if (!source) {
        entries.push({
          blockId: embed.blockId,
          kind: "embed",
          title: embed.label,
          refId: embed.artifactId,
          baselineVersion: embed.pinnedVersion,
          currentVersion: null,
          state: "missing",
        });
        continue;
      }
      if (source.projectId !== artifact.projectId) {
        entries.push({
          blockId: embed.blockId,
          kind: "embed",
          title: null,
          refId: embed.artifactId,
          baselineVersion: embed.pinnedVersion,
          currentVersion: null,
          state: "unknown",
        });
        continue;
      }
      entries.push({
        blockId: embed.blockId,
        kind: "embed",
        title: source.title,
        refId: embed.artifactId,
        baselineVersion: embed.pinnedVersion,
        currentVersion: source.currentVersion,
        state:
          embed.pinnedVersion === null || embed.pinnedVersion >= source.currentVersion
            ? "current"
            : "stale",
      });
    }
    return entries;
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
