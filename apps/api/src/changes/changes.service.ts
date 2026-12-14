import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type { ChangeRecordDto, FieldDiff, TextDiff } from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Phase 2.10 change history service.
 * Other services call record() after a successful write. Failed writes record nothing.
 * Reads go through project access, so outsiders get 404.
 */

type ChangeRow = {
  id: string;
  subject: string;
  subjectId: string;
  projectId: string;
  versionFrom: number | null;
  versionTo: number | null;
  fieldsJson: string;
  textDiffJson: string | null;
  actorId: string;
  reason: string | null;
  createdAt: Date;
};

function toDto(row: ChangeRow): ChangeRecordDto {
  return {
    id: row.id,
    subject: row.subject as ChangeRecordDto["subject"],
    subjectId: row.subjectId,
    projectId: row.projectId,
    versionFrom: row.versionFrom,
    versionTo: row.versionTo,
    fields: JSON.parse(row.fieldsJson) as FieldDiff[],
    textDiff: row.textDiffJson ? (JSON.parse(row.textDiffJson) as TextDiff) : null,
    actorId: row.actorId,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ChangesService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  /** Write one change record. Call only after the domain write succeeded. */
  async record(params: {
    subject: "ENTITY" | "ARTIFACT" | "RELATIONSHIP";
    subjectId: string;
    projectId: string;
    versionFrom: number | null;
    versionTo: number | null;
    fields: FieldDiff[];
    textDiff?: TextDiff | null;
    actorId: string;
    reason?: string | null;
  }): Promise<void> {
    await prisma.changeRecord.create({
      data: {
        subject: params.subject,
        subjectId: params.subjectId,
        projectId: params.projectId,
        versionFrom: params.versionFrom,
        versionTo: params.versionTo,
        fieldsJson: JSON.stringify(params.fields),
        textDiffJson: params.textDiff ? JSON.stringify(params.textDiff) : null,
        actorId: params.actorId,
        reason: params.reason ?? null,
      },
    });
  }

  private async listWhere(
    userId: string,
    where: { subject: string; subjectId: string },
    projectId: string,
  ): Promise<ChangeRecordDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.changeRecord.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toDto);
  }

  async listForEntity(userId: string, entityId: string): Promise<ChangeRecordDto[]> {
    const entity = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!entity) throw new NotFoundException("Entity not found");
    await this.authz.assertEntityAccess(userId, entity);
    return this.listWhere(userId, { subject: "ENTITY", subjectId: entityId }, entity.projectId);
  }

  async listForArtifact(userId: string, artifactId: string): Promise<ChangeRecordDto[]> {
    const artifact = await prisma.artifact.findUnique({ where: { id: artifactId } });
    if (!artifact) throw new NotFoundException("Artifact not found");
    return this.listWhere(
      userId,
      { subject: "ARTIFACT", subjectId: artifactId },
      artifact.projectId,
    );
  }

  async listForProject(userId: string, projectId: string): Promise<ChangeRecordDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.changeRecord.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toDto);
  }
}
