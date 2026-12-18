import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  canvasDocumentSchema,
  defaultRendererForCanvasType,
  emptyCanvasDocument,
  parseJsonSafe,
  validateCanvasDocument,
  STRUCTURED_CANVAS_TYPES,
  type CanvasDocument,
  type CanvasDto,
  type CanvasRevisionDetail,
  type CanvasRevisionSummary,
  type CanvasSummaryDto,
  type CreateCanvasRequestInput,
  type DuplicateCanvasRequestInput,
  type SaveCanvasRevisionRequestInput,
  type UpdateCanvasRequestInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * 3.6.2 canvas domain service.
 *
 * A canvas is an Artifact (type CANVAS for freeform/custom, DIAGRAM for
 * structured types) plus a 1:1 Canvas metadata row; the element graph is
 * JSON in immutable ArtifactRevision rows, mirroring the Artifact
 * Engine's optimistic-concurrency model (`expectedRevision` → 409).
 * Every save re-validates the whole document server-side with the shared
 * `validateCanvasDocument` — the client store can never persist a graph
 * the API would reject. Authz follows the platform pattern: outsider
 * 404, viewer 403 on writes.
 */
const MAX_DOCUMENT_BYTES = 262144; // artifactContentSchema cap (256 KB)

type CanvasRow = {
  id: string;
  artifactId: string;
  canvasType: string;
  rendererType: string;
  createdAt: Date;
  updatedAt: Date;
};

type ArtifactRow = {
  id: string;
  projectId: string;
  title: string;
  status: string;
  currentVersion: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
};

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "canvas",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function parseDocument(content: string): CanvasDocument {
  const parsed = canvasDocumentSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(content, {}),
  );
  return parsed.success ? parsed.data : emptyCanvasDocument();
}

function assertValidDocument(document: CanvasDocument): void {
  const errors = validateCanvasDocument(document);
  if (errors.length > 0) {
    throw new BadRequestException(`Invalid canvas document: ${errors.join(" ")}`);
  }
  const bytes = JSON.stringify(document).length;
  if (bytes > MAX_DOCUMENT_BYTES) {
    throw new BadRequestException(
      `Canvas document is too large (${bytes} bytes; limit ${MAX_DOCUMENT_BYTES}). Split large diagrams across canvases.`,
    );
  }
}

function toDto(canvas: CanvasRow, artifact: ArtifactRow, document: CanvasDocument): CanvasDto {
  return {
    id: canvas.id,
    artifactId: artifact.id,
    projectId: artifact.projectId,
    title: artifact.title,
    canvasType: canvas.canvasType as CanvasDto["canvasType"],
    rendererType: canvas.rendererType as CanvasDto["rendererType"],
    status: artifact.status as CanvasDto["status"],
    currentRevision: artifact.currentVersion,
    document,
    createdBy: artifact.createdBy,
    updatedBy: artifact.updatedBy,
    createdAt: artifact.createdAt.toISOString(),
    updatedAt: artifact.updatedAt.toISOString(),
  };
}

function toSummary(canvas: CanvasRow, artifact: ArtifactRow): CanvasSummaryDto {
  const dto = toDto(canvas, artifact, emptyCanvasDocument());
  return {
    id: dto.id,
    artifactId: dto.artifactId,
    projectId: dto.projectId,
    title: dto.title,
    canvasType: dto.canvasType,
    rendererType: dto.rendererType,
    status: dto.status,
    currentRevision: dto.currentRevision,
    updatedAt: dto.updatedAt,
  };
}

@Injectable()
export class CanvasService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadProject(userId: string, projectId: string, write: boolean) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    if (write) {
      this.authz.assertRole(role, "member", "modify canvases");
      if (project.status === "ARCHIVED") {
        throw new ConflictException(
          "This project is archived. Restore it before editing canvases.",
        );
      }
    }
    return project;
  }

  private async loadCanvas(userId: string, canvasId: string, write: boolean) {
    const canvas = (await prisma.canvas.findUnique({
      where: { id: canvasId },
      include: { artifact: true },
    })) as (CanvasRow & { artifact: ArtifactRow }) | null;
    if (!canvas) throw new NotFoundException("Canvas not found");
    const project = await this.loadProject(userId, canvas.artifact.projectId, write);
    return { canvas, artifact: canvas.artifact, project };
  }

  private async currentDocument(artifactId: string, version: number): Promise<CanvasDocument> {
    const revision = await prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId, version } },
    });
    if (!revision) throw new NotFoundException("Current revision not found");
    return parseDocument(revision.content);
  }

  private artifactTypeFor(canvasType: string): string {
    return STRUCTURED_CANVAS_TYPES.has(canvasType as never) ? "DIAGRAM" : "CANVAS";
  }

  async createCanvas(
    userId: string,
    projectId: string,
    input: CreateCanvasRequestInput,
  ): Promise<CanvasDto> {
    const project = await this.loadProject(userId, projectId, true);
    const document = input.document ?? emptyCanvasDocument();
    assertValidDocument(document);
    const rendererType = input.rendererType ?? defaultRendererForCanvasType(input.canvasType);
    const content = JSON.stringify(document);

    const created = await prisma.$transaction(async (tx) => {
      const artifact = await tx.artifact.create({
        data: {
          projectId: project.id,
          type: this.artifactTypeFor(input.canvasType),
          title: input.title,
          status: "DRAFT",
          contentFormat: "JSON",
          currentVersion: 1,
          createdBy: userId,
          updatedBy: userId,
        },
      });
      await tx.artifactRevision.create({
        data: {
          artifactId: artifact.id,
          version: 1,
          contentFormat: "JSON",
          content,
          createdBy: userId,
        },
      });
      const canvas = await tx.canvas.create({
        data: {
          artifactId: artifact.id,
          canvasType: input.canvasType,
          rendererType,
        },
      });
      return { canvas: canvas as CanvasRow, artifact: artifact as ArtifactRow };
    });
    await writeAudit(userId, "canvas.created", created.canvas.id, project.workspaceId, {
      artifactId: created.artifact.id,
      canvasType: input.canvasType,
      rendererType,
    });
    return toDto(created.canvas, created.artifact, document);
  }

  async listCanvases(userId: string, projectId: string): Promise<CanvasSummaryDto[]> {
    await this.loadProject(userId, projectId, false);
    const rows = (await prisma.canvas.findMany({
      where: { artifact: { projectId } },
      include: { artifact: true },
      orderBy: { updatedAt: "desc" },
    })) as Array<CanvasRow & { artifact: ArtifactRow }>;
    return rows.map((row) => toSummary(row, row.artifact));
  }

  async getCanvas(userId: string, canvasId: string): Promise<CanvasDto> {
    const { canvas, artifact } = await this.loadCanvas(userId, canvasId, false);
    const document = await this.currentDocument(artifact.id, artifact.currentVersion);
    return toDto(canvas, artifact, document);
  }

  async updateCanvas(
    userId: string,
    canvasId: string,
    input: UpdateCanvasRequestInput,
  ): Promise<CanvasDto> {
    const { canvas, artifact, project } = await this.loadCanvas(userId, canvasId, true);
    if (
      artifact.status === "ARCHIVED" &&
      input.status !== undefined &&
      input.status !== "ARCHIVED"
    ) {
      throw new ConflictException("This canvas is archived and cannot be edited.");
    }
    const updated = await prisma.$transaction(async (tx) => {
      const updatedArtifact = await tx.artifact.update({
        where: { id: artifact.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          updatedBy: userId,
        },
      });
      const updatedCanvas = await tx.canvas.update({
        where: { id: canvas.id },
        data: {
          ...(input.canvasType !== undefined ? { canvasType: input.canvasType } : {}),
          ...(input.rendererType !== undefined ? { rendererType: input.rendererType } : {}),
        },
      });
      return { canvas: updatedCanvas as CanvasRow, artifact: updatedArtifact as ArtifactRow };
    });
    await writeAudit(userId, "canvas.updated", canvas.id, project.workspaceId, {
      artifactId: artifact.id,
    });
    const document = await this.currentDocument(artifact.id, artifact.currentVersion);
    return toDto(updated.canvas, updated.artifact, document);
  }

  async saveRevision(
    userId: string,
    canvasId: string,
    input: SaveCanvasRevisionRequestInput,
  ): Promise<CanvasDto> {
    const { canvas, artifact, project } = await this.loadCanvas(userId, canvasId, true);
    if (artifact.status === "ARCHIVED") {
      throw new ConflictException("This canvas is archived and cannot be edited.");
    }
    assertValidDocument(input.document);
    if (input.expectedRevision !== artifact.currentVersion) {
      throw new ConflictException("Canvas changed since you loaded it. Reload and try again.");
    }
    const nextVersion = artifact.currentVersion + 1;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.artifactRevision.create({
        data: {
          artifactId: artifact.id,
          version: nextVersion,
          contentFormat: "JSON",
          content: JSON.stringify(input.document),
          label: input.label ?? null,
          createdBy: userId,
        },
      });
      const updatedArtifact = await tx.artifact.update({
        where: { id: artifact.id },
        data: { currentVersion: nextVersion, updatedBy: userId },
      });
      return updatedArtifact as ArtifactRow;
    });
    await writeAudit(userId, "canvas.saved", canvas.id, project.workspaceId, {
      artifactId: artifact.id,
      version: nextVersion,
    });
    return toDto(canvas, updated, input.document);
  }

  async listRevisions(userId: string, canvasId: string): Promise<CanvasRevisionSummary[]> {
    const { artifact } = await this.loadCanvas(userId, canvasId, false);
    const rows = await prisma.artifactRevision.findMany({
      where: { artifactId: artifact.id },
      orderBy: { version: "asc" },
    });
    return rows.map((row) => ({
      version: row.version,
      label: row.label,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      sizeBytes: row.content.length,
    }));
  }

  async getRevision(
    userId: string,
    canvasId: string,
    version: number,
  ): Promise<CanvasRevisionDetail> {
    const { artifact } = await this.loadCanvas(userId, canvasId, false);
    const revision = await prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId: artifact.id, version } },
    });
    if (!revision) throw new NotFoundException("Revision not found");
    return {
      version: revision.version,
      label: revision.label,
      document: parseDocument(revision.content),
      createdBy: revision.createdBy,
      createdAt: revision.createdAt.toISOString(),
    };
  }

  async duplicateCanvas(
    userId: string,
    canvasId: string,
    input: DuplicateCanvasRequestInput,
  ): Promise<CanvasDto> {
    const { canvas, artifact, project } = await this.loadCanvas(userId, canvasId, true);
    const document = await this.currentDocument(artifact.id, artifact.currentVersion);
    const title = input.title ?? `${artifact.title} (copy)`;
    const duplicated = await prisma.$transaction(async (tx) => {
      const copy = await tx.artifact.create({
        data: {
          projectId: artifact.projectId,
          type: artifact.type,
          title,
          status: "DRAFT",
          contentFormat: "JSON",
          currentVersion: 1,
          createdBy: userId,
          updatedBy: userId,
        },
      });
      await tx.artifactRevision.create({
        data: {
          artifactId: copy.id,
          version: 1,
          contentFormat: "JSON",
          content: JSON.stringify(document),
          createdBy: userId,
        },
      });
      const copyCanvas = await tx.canvas.create({
        data: {
          artifactId: copy.id,
          canvasType: canvas.canvasType,
          rendererType: canvas.rendererType,
        },
      });
      return { canvas: copyCanvas as CanvasRow, artifact: copy as ArtifactRow };
    });
    await writeAudit(userId, "canvas.duplicated", duplicated.canvas.id, project.workspaceId, {
      artifactId: duplicated.artifact.id,
      sourceCanvasId: canvas.id,
    });
    return toDto(duplicated.canvas, duplicated.artifact, document);
  }
}
