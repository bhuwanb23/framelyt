import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  type ArtifactDto,
  type ArtifactRevisionDto,
  type ArtifactStatus,
  type ArtifactSummaryDto,
  type ArtifactType,
  type ContentFormat,
  type ArtifactActionInput,
  type CreateArtifactInput,
  type DuplicateArtifactInput,
  type RestoreArtifactInput,
  type UpdateArtifactInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ChangesService } from "../changes/changes.service.js";
import { diffArtifactFields, diffText } from "../changes/diff.engine.js";
import {
  ARTIFACT_STORE,
  type ArtifactRow,
  type ArtifactStore,
  type RevisionRow,
} from "./artifacts.store.js";

function toSummary(row: ArtifactRow): ArtifactSummaryDto {
  return {
    id: row.id,
    projectId: row.projectId,
    type: row.type as ArtifactType,
    title: row.title,
    contentFormat: "TEXT",
    status: row.status as ArtifactStatus,
    currentVersion: row.currentVersion,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDto(row: ArtifactRow, revision: RevisionRow): ArtifactDto {
  return {
    ...toSummary(row),
    contentFormat: revision.contentFormat as ContentFormat,
    content: revision.content,
  };
}

function toRevisionDto(row: RevisionRow): ArtifactRevisionDto {
  return {
    id: row.id,
    artifactId: row.artifactId,
    version: row.version,
    contentFormat: row.contentFormat as ContentFormat,
    content: row.content,
    label: row.label ?? null,
    note: row.note ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  artifactId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  // Stage 2 final check: link audit rows to the workspace for the read route.
  const artifact = await prisma.artifact.findUnique({
    where: { id: artifactId },
    select: { project: { select: { workspaceId: true } } },
  });
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "artifact",
      entityId: artifactId,
      workspaceId: artifact?.project.workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

/**
 * Phase 2.3 artifact engine.
 * Every content edit makes a new immutable revision. Restore copies forward.
 * Title-only edits do not make a revision and do not grow the version.
 * Access goes through the project. Viewer reads. Member and up writes.
 */
@Injectable()
export class ArtifactsService {
  constructor(
    @Inject(ARTIFACT_STORE) private readonly store: ArtifactStore,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ChangesService) private readonly changes: ChangesService,
  ) {}

  private async loadProjectForWrite(userId: string, projectId: string) {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "modify artifacts");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing artifacts.");
    }
    return project;
  }

  private async loadArtifact(userId: string, artifactId: string) {
    const row = await this.store.findArtifact(artifactId);
    if (!row) throw new NotFoundException("Artifact not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    return row;
  }

  private async loadArtifactForWrite(userId: string, artifactId: string) {
    const row = await this.loadArtifact(userId, artifactId);
    await this.loadProjectForWrite(userId, row.projectId);
    return row;
  }

  async createArtifact(
    userId: string,
    projectId: string,
    input: CreateArtifactInput,
  ): Promise<ArtifactDto> {
    const project = await this.loadProjectForWrite(userId, projectId);
    const { artifact, revision } = await this.store.createArtifactWithRevision({
      projectId: project.id,
      type: input.type,
      title: input.title,
      status: input.status ?? "DRAFT",
      contentFormat: input.contentFormat ?? "TEXT",
      content: input.content ?? "",
      createdBy: userId,
    });
    await writeAudit(userId, "artifact.created", artifact.id, { type: artifact.type, version: 1 });
    return toDto(artifact, revision);
  }

  async listArtifacts(userId: string, projectId: string): Promise<ArtifactSummaryDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await this.store.listArtifacts(projectId);
    return rows.map(toSummary);
  }

  async getArtifact(userId: string, artifactId: string): Promise<ArtifactDto> {
    const row = await this.loadArtifact(userId, artifactId);
    const revision = await this.store.findCurrentRevision(artifactId, row.currentVersion);
    if (!revision) throw new NotFoundException("Current revision not found");
    return toDto(row, revision);
  }

  async updateArtifact(
    userId: string,
    artifactId: string,
    input: UpdateArtifactInput,
  ): Promise<ArtifactDto> {
    const row = await this.loadArtifactForWrite(userId, artifactId);
    if (row.status === "ARCHIVED") {
      throw new ConflictException("This artifact is archived and cannot be edited.");
    }
    const current = await this.store.findCurrentRevision(artifactId, row.currentVersion);
    if (!current) throw new NotFoundException("Current revision not found");

    const hasContentEdit = input.content !== undefined || input.contentFormat !== undefined;
    if (!hasContentEdit) {
      const updated = await this.store.updateTitleAndStatus({
        artifactId,
        expectedVersion: input.expectedVersion,
        title: input.title,
        status: input.status,
        updatedBy: userId,
      });
      if (!updated) {
        throw new ConflictException("Artifact changed since you loaded it. Reload and try again.");
      }
      const headerFields = diffArtifactFields(
        { title: row.title, status: row.status, contentFormat: current.contentFormat },
        { title: updated.title, status: updated.status, contentFormat: current.contentFormat },
      );
      if (headerFields.length > 0) {
        await this.changes.record({
          subject: "ARTIFACT",
          subjectId: artifactId,
          projectId: row.projectId,
          versionFrom: row.currentVersion,
          versionTo: updated.currentVersion,
          fields: headerFields,
          actorId: userId,
          reason: input.reason ?? null,
        });
      }
      await writeAudit(userId, "artifact.updated", artifactId, { metadataOnly: true });
      return toDto(updated, current);
    }

    const nextContent = input.content ?? current.content;
    const nextFormat = input.contentFormat ?? current.contentFormat;
    const appended = await this.store.appendRevision({
      artifactId,
      expectedVersion: input.expectedVersion,
      title: input.title,
      status: input.status,
      contentFormat: nextFormat,
      content: nextContent,
      createdBy: userId,
    });
    if (!appended) {
      throw new ConflictException("Artifact changed since you loaded it. Reload and try again.");
    }
    await this.changes.record({
      subject: "ARTIFACT",
      subjectId: artifactId,
      projectId: row.projectId,
      versionFrom: row.currentVersion,
      versionTo: appended.artifact.currentVersion,
      fields: diffArtifactFields(
        { title: row.title, status: row.status, contentFormat: current.contentFormat },
        {
          title: appended.artifact.title,
          status: appended.artifact.status,
          contentFormat: nextFormat,
        },
      ),
      textDiff: diffText(current.content, nextContent),
      actorId: userId,
      reason: input.reason ?? null,
    });
    await writeAudit(userId, "artifact.edited", artifactId, {
      version: appended.artifact.currentVersion,
    });
    return toDto(appended.artifact, appended.revision);
  }

  async listVersions(userId: string, artifactId: string): Promise<ArtifactRevisionDto[]> {
    await this.loadArtifact(userId, artifactId);
    const rows = await this.store.listRevisions(artifactId);
    return rows.map(toRevisionDto);
  }

  async getVersion(
    userId: string,
    artifactId: string,
    version: number,
  ): Promise<ArtifactRevisionDto> {
    await this.loadArtifact(userId, artifactId);
    const revision = await this.store.findRevision(artifactId, version);
    if (!revision) throw new NotFoundException("Version not found");
    return toRevisionDto(revision);
  }

  async restoreArtifact(
    userId: string,
    artifactId: string,
    input: RestoreArtifactInput,
  ): Promise<ArtifactDto> {
    const row = await this.loadArtifactForWrite(userId, artifactId);
    if (row.status === "ARCHIVED") {
      throw new ConflictException("This artifact is archived and cannot be restored.");
    }
    const target = await this.store.findRevision(artifactId, input.version);
    if (!target) throw new BadRequestException("Version not found for this artifact");
    const appended = await this.store.appendRevision({
      artifactId,
      expectedVersion: input.expectedVersion,
      contentFormat: target.contentFormat,
      content: target.content,
      createdBy: userId,
    });
    if (!appended) {
      throw new ConflictException("Artifact changed since you loaded it. Reload and try again.");
    }
    const currentRevision = await this.store.findRevision(artifactId, row.currentVersion);
    await this.changes.record({
      subject: "ARTIFACT",
      subjectId: artifactId,
      projectId: row.projectId,
      versionFrom: row.currentVersion,
      versionTo: appended.artifact.currentVersion,
      fields: diffArtifactFields(
        {
          title: row.title,
          status: row.status,
          contentFormat: currentRevision?.contentFormat ?? target.contentFormat,
        },
        {
          title: appended.artifact.title,
          status: appended.artifact.status,
          contentFormat: target.contentFormat,
        },
      ),
      textDiff: diffText(currentRevision?.content ?? "", target.content),
      actorId: userId,
      reason: input.reason ?? null,
    });
    await writeAudit(userId, "artifact.restored", artifactId, {
      fromVersion: input.version,
      newVersion: appended.artifact.currentVersion,
    });
    return toDto(appended.artifact, appended.revision);
  }

  /**
   * 3.1.3: explorer actions.
   * Duplicate reads the current revision and creates a new DRAFT artifact with
   * the same type and content. The original record is not touched.
   * Archive and restore change only the status. No new revision is made.
   */
  async duplicateArtifact(
    userId: string,
    artifactId: string,
    input: DuplicateArtifactInput,
  ): Promise<ArtifactDto> {
    const row = await this.loadArtifactForWrite(userId, artifactId);
    if (row.status === "ARCHIVED") {
      throw new ConflictException("This artifact is archived. Restore it before duplicating.");
    }
    const current = await this.store.findCurrentRevision(artifactId, row.currentVersion);
    if (!current) throw new NotFoundException("Current revision not found");
    const copyTitle = input.title ?? `${row.title} (copy)`;
    const { artifact, revision } = await this.store.createArtifactWithRevision({
      projectId: row.projectId,
      type: row.type,
      title: copyTitle,
      status: "DRAFT",
      contentFormat: current.contentFormat,
      content: current.content,
      createdBy: userId,
    });
    await writeAudit(userId, "artifact.duplicated", artifact.id, {
      sourceId: artifactId,
      sourceVersion: row.currentVersion,
    });
    return toDto(artifact, revision);
  }

  async archiveArtifact(
    userId: string,
    artifactId: string,
    _input: ArtifactActionInput,
  ): Promise<ArtifactDto> {
    const row = await this.loadArtifactForWrite(userId, artifactId);
    const current = await this.store.findCurrentRevision(artifactId, row.currentVersion);
    if (!current) throw new NotFoundException("Current revision not found");
    if (row.status === "ARCHIVED") return toDto(row, current);
    const updated = await this.store.updateTitleAndStatus({
      artifactId,
      expectedVersion: row.currentVersion,
      status: "ARCHIVED",
      updatedBy: userId,
    });
    if (!updated) {
      throw new ConflictException("Artifact changed since you loaded it. Reload and try again.");
    }
    await this.changes.record({
      subject: "ARTIFACT",
      subjectId: artifactId,
      projectId: row.projectId,
      versionFrom: row.currentVersion,
      versionTo: updated.currentVersion,
      fields: diffArtifactFields(
        { title: row.title, status: row.status, contentFormat: current.contentFormat },
        { title: updated.title, status: updated.status, contentFormat: current.contentFormat },
      ),
      actorId: userId,
    });
    // 3.4.4: keep a 1:1 Document row in sync (no-op for plain artifacts).
    await prisma.document.updateMany({
      where: { artifactId },
      data: { status: "ARCHIVED" },
    });
    await writeAudit(userId, "artifact.archived", artifactId, {});
    return toDto(updated, current);
  }

  async restoreArtifactStatus(
    userId: string,
    artifactId: string,
    _input: ArtifactActionInput,
  ): Promise<ArtifactDto> {
    const row = await this.loadArtifactForWrite(userId, artifactId);
    if (row.status !== "ARCHIVED") {
      throw new BadRequestException("Only archived artifacts can be restored.");
    }
    const current = await this.store.findCurrentRevision(artifactId, row.currentVersion);
    if (!current) throw new NotFoundException("Current revision not found");
    const updated = await this.store.updateTitleAndStatus({
      artifactId,
      expectedVersion: row.currentVersion,
      status: "ACTIVE",
      updatedBy: userId,
    });
    if (!updated) {
      throw new ConflictException("Artifact changed since you loaded it. Reload and try again.");
    }
    await this.changes.record({
      subject: "ARTIFACT",
      subjectId: artifactId,
      projectId: row.projectId,
      versionFrom: row.currentVersion,
      versionTo: updated.currentVersion,
      fields: diffArtifactFields(
        { title: row.title, status: row.status, contentFormat: current.contentFormat },
        { title: updated.title, status: updated.status, contentFormat: current.contentFormat },
      ),
      actorId: userId,
    });
    // 3.4.4: mirror the Document row back (ACTIVE artifact = DRAFT document).
    await prisma.document.updateMany({
      where: { artifactId },
      data: { status: "DRAFT" },
    });
    await writeAudit(userId, "artifact.restored_status", artifactId, {});
    return toDto(updated, current);
  }
}
