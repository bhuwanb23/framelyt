import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  artifactStatusForDocument,
  emptyProseMirrorDocString,
  parseProseMirrorDoc,
  validateBlockIds,
  type ArtifactDto,
  type CreateDocumentInput,
  type DocumentDto,
  type DocumentStatus,
  type DocumentSummaryDto,
  type DocumentType,
  type DuplicateDocumentInput,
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
}
