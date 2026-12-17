import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import { EventsService } from "../events/events.service.js";

/**
 * Phase 2.3.3: storage boundary.
 * Small content lives in revision rows today (SQLite).
 * Large files will use object storage behind this same interface later.
 */
export interface ArtifactStore {
  createArtifactWithRevision(data: {
    projectId: string;
    type: string;
    title: string;
    status: string;
    contentFormat: string;
    content: string;
    createdBy: string;
  }): Promise<{ artifact: ArtifactRow; revision: RevisionRow }>;
  findArtifact(id: string): Promise<ArtifactRow | null>;
  listArtifacts(projectId: string): Promise<ArtifactRow[]>;
  findRevision(artifactId: string, version: number): Promise<RevisionRow | null>;
  listRevisions(artifactId: string): Promise<RevisionRow[]>;
  findCurrentRevision(artifactId: string, currentVersion: number): Promise<RevisionRow | null>;
  appendRevision(params: {
    artifactId: string;
    expectedVersion: number;
    title?: string;
    status?: string;
    contentFormat: string;
    content: string;
    createdBy: string;
  }): Promise<{ artifact: ArtifactRow; revision: RevisionRow } | null>;
  updateTitleAndStatus(params: {
    artifactId: string;
    expectedVersion: number;
    title?: string;
    status?: string;
    updatedBy: string;
    newVersion?: number;
  }): Promise<ArtifactRow | null>;
}

export interface ArtifactRow {
  id: string;
  projectId: string;
  type: string;
  title: string;
  status: string;
  currentVersion: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RevisionRow {
  id: string;
  artifactId: string;
  version: number;
  contentFormat: string;
  content: string;
  label: string | null;
  note: string | null;
  createdBy: string;
  createdAt: Date;
}

@Injectable()
export class DatabaseArtifactStore implements ArtifactStore {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}
  async createArtifactWithRevision(
    data: Parameters<ArtifactStore["createArtifactWithRevision"]>[0],
  ): Promise<{ artifact: ArtifactRow; revision: RevisionRow }> {
    return prisma.$transaction(async (tx) => {
      const artifact = await tx.artifact.create({
        data: {
          projectId: data.projectId,
          type: data.type,
          title: data.title,
          status: data.status,
          currentVersion: 1,
          createdBy: data.createdBy,
          updatedBy: data.createdBy,
        },
      });
      const revision = await tx.artifactRevision.create({
        data: {
          artifactId: artifact.id,
          version: 1,
          contentFormat: data.contentFormat,
          content: data.content,
          createdBy: data.createdBy,
        },
      });
      const project = await tx.project.findUnique({
        where: { id: artifact.projectId },
        select: { workspaceId: true },
      });
      await this.events.emit(tx, {
        type: "artifact.created",
        workspaceId: project?.workspaceId ?? null,
        projectId: artifact.projectId,
        actorId: data.createdBy,
        entityId: artifact.id,
        entityVersion: 1,
        payload: { title: artifact.title, type: artifact.type },
      });
      return { artifact, revision };
    });
  }

  async findArtifact(id: string): Promise<ArtifactRow | null> {
    return prisma.artifact.findUnique({ where: { id } });
  }

  async listArtifacts(projectId: string): Promise<ArtifactRow[]> {
    return prisma.artifact.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
  }

  async findRevision(artifactId: string, version: number): Promise<RevisionRow | null> {
    return prisma.artifactRevision.findUnique({
      where: { artifactId_version: { artifactId, version } },
    });
  }

  async listRevisions(artifactId: string): Promise<RevisionRow[]> {
    return prisma.artifactRevision.findMany({
      where: { artifactId },
      orderBy: { version: "asc" },
    });
  }

  async findCurrentRevision(
    artifactId: string,
    currentVersion: number,
  ): Promise<RevisionRow | null> {
    return this.findRevision(artifactId, currentVersion);
  }

  async appendRevision(
    params: Parameters<ArtifactStore["appendRevision"]>[0],
  ): Promise<{ artifact: ArtifactRow; revision: RevisionRow } | null> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.artifact.updateMany({
        where: { id: params.artifactId, currentVersion: params.expectedVersion },
        data: {
          currentVersion: { increment: 1 },
          ...(params.title !== undefined ? { title: params.title } : {}),
          ...(params.status !== undefined ? { status: params.status } : {}),
          updatedBy: params.createdBy,
        },
      });
      if (updated.count === 0) return null;
      const artifact = await tx.artifact.findUniqueOrThrow({ where: { id: params.artifactId } });
      const revision = await tx.artifactRevision.create({
        data: {
          artifactId: params.artifactId,
          version: artifact.currentVersion,
          contentFormat: params.contentFormat,
          content: params.content,
          createdBy: params.createdBy,
        },
      });
      const project = await tx.project.findUnique({
        where: { id: artifact.projectId },
        select: { workspaceId: true },
      });
      await this.events.emit(tx, {
        type: "artifact.updated",
        workspaceId: project?.workspaceId ?? null,
        projectId: artifact.projectId,
        actorId: params.createdBy,
        entityId: artifact.id,
        entityVersion: artifact.currentVersion,
        payload: { version: artifact.currentVersion },
      });
      return { artifact, revision };
    });
  }

  async updateTitleAndStatus(
    params: Parameters<ArtifactStore["updateTitleAndStatus"]>[0],
  ): Promise<ArtifactRow | null> {
    const updated = await prisma.artifact.updateMany({
      where: { id: params.artifactId, currentVersion: params.expectedVersion },
      data: {
        ...(params.title !== undefined ? { title: params.title } : {}),
        ...(params.status !== undefined ? { status: params.status } : {}),
        ...(params.newVersion !== undefined ? { currentVersion: params.newVersion } : {}),
        updatedBy: params.updatedBy,
      },
    });
    if (updated.count === 0) return null;
    return prisma.artifact.findUnique({ where: { id: params.artifactId } });
  }
}

export const ARTIFACT_STORE = "ARTIFACT_STORE";

export function artifactStoreProvider() {
  return { provide: ARTIFACT_STORE, useClass: DatabaseArtifactStore };
}

export function injectStore(target: object, key: string | symbol): void {
  Inject(ARTIFACT_STORE)(target, key);
}
