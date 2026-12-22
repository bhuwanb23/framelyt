import { BadRequestException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  canvasDocumentSchema,
  collectLinkedEntityIds,
  emptyCanvasDocument,
  parseJsonSafe,
  validateCanvasDocument,
  type CanvasDocument,
  type CanvasDto,
  type CanvasSummaryDto,
} from "@onesource/shared";

/**
 * 3.6.2 (extracted in 3.6.7): canvas row types, DTO mapping, audit
 * writes, and document validation helpers for CanvasService.
 */

const MAX_DOCUMENT_BYTES = 262144; // artifactContentSchema cap (256 KB)

export type CanvasRow = {
  id: string;
  artifactId: string;
  canvasType: string;
  rendererType: string;
  // 3.6.15: optional so pre-branch fixtures/rows stay valid.
  branchOfArtifactId?: string | null;
  branchName?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ArtifactRow = {
  id: string;
  type: string;
  projectId: string;
  title: string;
  status: string;
  currentVersion: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
};

export async function writeAudit(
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

export function parseDocument(content: string): CanvasDocument {
  const parsed = canvasDocumentSchema.safeParse(
    parseJsonSafe<Record<string, unknown>>(content, {}),
  );
  return parsed.success ? parsed.data : emptyCanvasDocument();
}

export function assertValidDocument(document: CanvasDocument): void {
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

/**
 * 3.6.11: linked entities must exist in the canvas's project — a link
 * can never point cross-project or at a fabricated id. Archived
 * entities are allowed to link (they render as broken references,
 * which is the honest state), missing ones are a 400.
 */
export async function assertLinkedEntitiesExist(
  document: CanvasDocument,
  projectId: string,
): Promise<void> {
  const ids = collectLinkedEntityIds(document);
  if (ids.length === 0) return;
  const found = await prisma.productEntity.findMany({
    where: { id: { in: ids }, projectId },
    select: { id: true },
  });
  const foundIds = new Set(found.map((f: { id: string }) => f.id));
  const missing = ids.filter((id) => !foundIds.has(id));
  if (missing.length > 0) {
    throw new BadRequestException(
      `Linked Product Brain entit${missing.length === 1 ? "y" : "ies"} not found in this project: ${missing.join(", ")}.`,
    );
  }
}

export function toDto(
  canvas: CanvasRow,
  artifact: ArtifactRow,
  document: CanvasDocument,
): CanvasDto {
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

export function toSummary(canvas: CanvasRow, artifact: ArtifactRow): CanvasSummaryDto {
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
