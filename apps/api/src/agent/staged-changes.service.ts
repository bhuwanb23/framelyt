import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  ApproveStagedChangeInput,
  StagedChangeDto,
  StagedChangeKind,
  StagedChangeState,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ApprovalsService } from "./approvals.service.js";

/**
 * Phase 2.7 staged changes, now backed by Phase 2.11 approvals.
 * Proposals create both rows. Decisions go through ApprovalsService,
 * which enforces owner/admin approval and the self-approval setting.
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

@Injectable()
export class StagedChangesService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ApprovalsService) private readonly approvals: ApprovalsService,
  ) {}

  async proposeEdit(params: {
    userId: string;
    projectId: string;
    artifactId: string;
    baseVersion: number;
    proposedContent: string;
    /** 3.4.13: structured ops, stored so reviewers can apply a subset. */
    ops?: unknown;
  }): Promise<StagedChangeDto> {
    const approval = await this.approvals.createDraft(params.userId, params.projectId, {
      artifactId: params.artifactId,
      baseVersion: params.baseVersion,
      proposedContent: params.proposedContent,
    });
    if (params.ops !== undefined) {
      await prisma.stagedChange.update({
        where: { id: approval.stagedChangeId },
        data: { opsJson: JSON.stringify(params.ops) },
      });
    }
    const row = await prisma.stagedChange.findUniqueOrThrow({
      where: { id: approval.stagedChangeId },
    });
    return toDto(row);
  }

  /** 3.4.13: per-document review history (most recent first). */
  async listForArtifact(userId: string, artifactId: string): Promise<StagedChangeDto[]> {
    const artifact = await prisma.artifact.findUnique({ where: { id: artifactId } });
    if (!artifact) throw new NotFoundException("Artifact not found");
    await this.authz.assertProjectAccess(userId, artifact.projectId);
    const rows = await prisma.stagedChange.findMany({
      where: { artifactId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map(toDto);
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
    await this.loadChange(userId, changeId);
    await this.approvals.approveByStaged(userId, changeId, {
      expectedBaseVersion: input.expectedBaseVersion,
    });
    return this.getChange(userId, changeId);
  }

  async reject(userId: string, changeId: string): Promise<StagedChangeDto> {
    await this.loadChange(userId, changeId);
    await this.approvals.rejectByStaged(userId, changeId, {});
    return this.getChange(userId, changeId);
  }

  /** 3.4.7: requester withdraws their own pending suggestion. */
  async cancel(userId: string, changeId: string): Promise<StagedChangeDto> {
    await this.loadChange(userId, changeId);
    await this.approvals.cancelByStaged(userId, changeId, {});
    return this.getChange(userId, changeId);
  }
}
