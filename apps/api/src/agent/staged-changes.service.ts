import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  ApproveStagedChangeInput,
  StagedChangeDto,
  StagedChangeKind,
  StagedChangeState,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ArtifactsService } from "../artifacts/artifacts.service.js";

/**
 * Phase 2.7 staged changes.
 * Agents propose. People approve. A stale base version never applies.
 * The proposed content is stored here, not written to the artifact.
 */

function toDto(row: {
  id: string;
  projectId: string;
  artifactId: string;
  kind: string;
  state: string;
  baseVersion: number;
  preview: string;
  proposedContent: string;
  proposedBy: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): StagedChangeDto {
  return {
    id: row.id,
    projectId: row.projectId,
    artifactId: row.artifactId,
    kind: row.kind as StagedChangeKind,
    state: row.state as StagedChangeState,
    baseVersion: row.baseVersion,
    preview: row.preview,
    proposedContent: row.proposedContent,
    approvalRequired: true,
    proposedBy: row.proposedBy,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function writeAudit(
  actorId: string,
  action: string,
  changeId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "staged_change",
      entityId: changeId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class StagedChangesService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ArtifactsService) private readonly artifacts: ArtifactsService,
  ) {}

  async proposeEdit(params: {
    userId: string;
    projectId: string;
    artifactId: string;
    baseVersion: number;
    proposedContent: string;
  }): Promise<StagedChangeDto> {
    await this.authz.assertProjectAccess(params.userId, params.projectId);
    const current = await prisma.artifact.findUnique({ where: { id: params.artifactId } });
    if (!current || current.projectId !== params.projectId) {
      throw new NotFoundException("Artifact not found in this project");
    }
    const preview = params.proposedContent.slice(0, 500);
    const row = await prisma.stagedChange.create({
      data: {
        projectId: params.projectId,
        artifactId: params.artifactId,
        kind: "EDIT_ARTIFACT",
        state: "PENDING",
        baseVersion: params.baseVersion,
        preview,
        proposedContent: params.proposedContent,
        proposedBy: params.userId,
      },
    });
    await writeAudit(params.userId, "change.staged", row.id, {
      artifactId: params.artifactId,
      baseVersion: params.baseVersion,
    });
    return toDto(row);
  }

  async listForProject(userId: string, projectId: string): Promise<StagedChangeDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.stagedChange.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toDto);
  }

  private async loadChange(userId: string, changeId: string) {
    const row = await prisma.stagedChange.findUnique({ where: { id: changeId } });
    if (!row) throw new NotFoundException("Staged change not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    return row;
  }

  async getChange(userId: string, changeId: string): Promise<StagedChangeDto> {
    return toDto(await this.loadChange(userId, changeId));
  }

  async approve(
    userId: string,
    changeId: string,
    input: ApproveStagedChangeInput,
  ): Promise<StagedChangeDto> {
    const { role } = await this.authz.assertProjectAccess(
      userId,
      await this.loadProjectOf(changeId),
    );
    this.authz.assertRole(role, "member", "approve staged changes");
    const row = await this.loadChange(userId, changeId);
    if (row.state !== "PENDING") {
      throw new BadRequestException("Only PENDING changes can be approved.");
    }
    if (input.expectedBaseVersion !== row.baseVersion) {
      throw new ConflictException("Stale approval base. Reload the change and try again.");
    }
    const artifact = await this.artifacts.getArtifact(userId, row.artifactId);
    if (artifact.currentVersion !== row.baseVersion) {
      throw new ConflictException(
        "Target artifact moved since this change was staged. Stale change.",
      );
    }
    await this.artifacts.updateArtifact(userId, row.artifactId, {
      content: row.proposedContent,
      expectedVersion: row.baseVersion,
    });
    const updated = await prisma.stagedChange.update({
      where: { id: changeId },
      data: { state: "APPLIED", decidedBy: userId, decidedAt: new Date() },
    });
    await writeAudit(userId, "change.approved", changeId, { artifactId: row.artifactId });
    return toDto(updated);
  }

  async reject(userId: string, changeId: string): Promise<StagedChangeDto> {
    const row = await this.loadChange(userId, changeId);
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.authz.assertRole(role, "member", "reject staged changes");
    if (row.state === "APPLIED") {
      throw new BadRequestException("An applied change cannot be rejected.");
    }
    const updated = await prisma.stagedChange.update({
      where: { id: changeId },
      data: { state: "REJECTED", decidedBy: userId, decidedAt: new Date() },
    });
    await writeAudit(userId, "change.rejected", changeId, { artifactId: row.artifactId });
    return toDto(updated);
  }

  private async loadProjectOf(changeId: string): Promise<string> {
    const row = await prisma.stagedChange.findUnique({ where: { id: changeId } });
    if (!row) throw new NotFoundException("Staged change not found");
    return row.projectId;
  }
}
