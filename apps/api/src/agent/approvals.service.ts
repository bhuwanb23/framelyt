import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  parseJsonSafe,
  type ApprovalDto,
  type ApprovalHistoryEventDto,
  type ApproveApprovalInput,
  type CreateApprovalInput,
  type DecisionNoteInput,
  type WorkflowState,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ArtifactsService } from "../artifacts/artifacts.service.js";
import { diffText } from "../changes/diff.engine.js";

/**
 * Phase 2.11 workflow and approval engine.
 * Agents and members propose. Owners/admins decide. Application re-checks
 * permission and base version, writes through ArtifactsService (new revision,
 * change record, outbox event), and keeps a full audit trail.
 * Self-approval: workspace setting approval.selfApproval = allow | restrict.
 */

type ApprovalRow = {
  id: string;
  projectId: string;
  artifactId: string;
  stagedChangeId: string;
  proposedAction: string;
  state: string;
  baseVersion: number;
  preview: string;
  proposedContent: string;
  requesterId: string;
  reviewerId: string | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
};

async function writeAudit(
  actorId: string,
  action: string,
  approvalId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  // Stage 2 final check: link audit rows to the workspace for the read route.
  const row = await prisma.approvalRequest.findUnique({
    where: { id: approvalId },
    select: { project: { select: { workspaceId: true } } },
  });
  const staged = row
    ? undefined
    : await prisma.stagedChange.findUnique({
        where: { id: approvalId },
        select: { artifact: { select: { project: { select: { workspaceId: true } } } } },
      });
  await prisma.auditEvent.create({
    data: {
      actorId,
      action,
      entity: "approval_request",
      entityId: approvalId,
      workspaceId: row?.project.workspaceId ?? staged?.artifact.project.workspaceId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class ApprovalsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ArtifactsService) private readonly artifacts: ArtifactsService,
  ) {}

  private async settingsOf(projectId: string): Promise<Record<string, unknown>> {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    if (!project) throw new NotFoundException("Project not found");
    const workspace = await prisma.workspace.findUnique({
      where: { id: project.workspaceId },
      select: { settingsJson: true },
    });
    return parseJsonSafe<Record<string, unknown>>(workspace?.settingsJson, {});
  }

  private async selfApprovalRestricted(projectId: string): Promise<boolean> {
    const settings = await this.settingsOf(projectId);
    const approval = settings.approval as Record<string, unknown> | undefined;
    return approval?.selfApproval === "restrict";
  }

  /** Owner/admin only. Plain members and viewers get 403. */
  private assertApprover(role: string, action: string): void {
    if (role !== "owner" && role !== "admin") {
      throw new ForbiddenException(`You do not have permission to ${action}`);
    }
  }

  private async assertSelfApproval(
    userId: string,
    row: ApprovalRow,
    action: string,
  ): Promise<void> {
    if (row.requesterId === userId && (await this.selfApprovalRestricted(row.projectId))) {
      throw new ForbiddenException(
        `Self-approval is restricted in this workspace. Another approver must ${action}.`,
      );
    }
  }

  private async toDto(row: ApprovalRow): Promise<ApprovalDto> {
    let beforeContent = "";
    let targetTitle = "";
    try {
      const artifact = await this.artifacts.getArtifact(row.requesterId, row.artifactId);
      beforeContent = artifact.content;
      targetTitle = artifact.title;
    } catch {
      beforeContent = "";
    }
    return {
      id: row.id,
      projectId: row.projectId,
      stagedChangeId: row.stagedChangeId,
      targetArtifactId: row.artifactId,
      targetTitle,
      proposedAction: row.proposedAction,
      baseVersion: row.baseVersion,
      preview: row.preview,
      proposedContent: row.proposedContent,
      beforeContent,
      afterContent: row.proposedContent,
      textDiff: diffText(beforeContent, row.proposedContent),
      state: row.state as WorkflowState,
      requesterId: row.requesterId,
      reviewerId: row.reviewerId,
      note: row.note,
      approvalRequired: true,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private stagedStateFor(state: string): string {
    if (state === "APPLIED") return "APPLIED";
    if (state === "REJECTED") return "REJECTED";
    if (state === "CANCELLED") return "CANCELLED";
    return "PENDING";
  }

  private async setState(
    row: ApprovalRow,
    state: WorkflowState,
    extra: { reviewerId?: string; note?: string | null } = {},
  ): Promise<ApprovalRow> {
    const updated = await prisma.approvalRequest.update({
      where: { id: row.id },
      data: {
        state,
        ...(extra.reviewerId !== undefined ? { reviewerId: extra.reviewerId } : {}),
        ...(extra.note !== undefined ? { note: extra.note } : {}),
      },
    });
    await prisma.stagedChange.update({
      where: { id: row.stagedChangeId },
      data: {
        state: this.stagedStateFor(state),
        ...(state === "APPLIED" || state === "REJECTED"
          ? { decidedBy: extra.reviewerId ?? row.reviewerId, decidedAt: new Date() }
          : {}),
      },
    });
    return updated;
  }

  private async loadApproval(userId: string, approvalId: string): Promise<ApprovalRow> {
    const row = await prisma.approvalRequest.findUnique({ where: { id: approvalId } });
    if (!row) throw new NotFoundException("Approval request not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    return row;
  }

  private async loadByStaged(stagedChangeId: string): Promise<ApprovalRow | null> {
    return prisma.approvalRequest.findUnique({ where: { stagedChangeId } });
  }

  /** Create DRAFT. Also creates the linked 2.7 staged change. Used by the agent tool too. */
  async createDraft(
    userId: string,
    projectId: string,
    input: CreateApprovalInput,
  ): Promise<ApprovalDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "propose changes");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before proposing changes.");
    }
    const artifact = await this.artifacts.getArtifact(userId, input.artifactId);
    if (artifact.projectId !== projectId) {
      throw new NotFoundException("Artifact not found in this project");
    }
    const preview = input.proposedContent.slice(0, 500);
    const created = await prisma.$transaction(async (tx) => {
      const staged = await tx.stagedChange.create({
        data: {
          projectId,
          artifactId: input.artifactId,
          kind: "EDIT_ARTIFACT",
          state: "PENDING",
          baseVersion: input.baseVersion,
          preview,
          proposedContent: input.proposedContent,
          proposedBy: userId,
        },
      });
      const approval = await tx.approvalRequest.create({
        data: {
          projectId,
          artifactId: input.artifactId,
          stagedChangeId: staged.id,
          proposedAction: "EDIT_ARTIFACT",
          state: "DRAFT",
          baseVersion: input.baseVersion,
          preview,
          proposedContent: input.proposedContent,
          requesterId: userId,
          note: input.reason ?? null,
        },
      });
      return approval;
    });
    await writeAudit(userId, "approval.created", created.id, {
      artifactId: input.artifactId,
      baseVersion: input.baseVersion,
      stagedChangeId: created.stagedChangeId,
    });
    await writeAudit(userId, "change.staged", created.stagedChangeId, {
      artifactId: input.artifactId,
      baseVersion: input.baseVersion,
      approvalId: created.id,
    });
    return this.toDto(created);
  }

  /**
   * 3.2.11: audit-trail timeline for one request (approval.* events on the
   * approval id plus change.staged on the linked staged change).
   */
  async approvalHistory(userId: string, approvalId: string): Promise<ApprovalHistoryEventDto[]> {
    const row = await this.loadApproval(userId, approvalId);
    const rows = await prisma.auditEvent.findMany({
      where: { OR: [{ entityId: row.id }, { entityId: row.stagedChangeId }] },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      actorId: r.actorId,
      at: r.createdAt.toISOString(),
      metadata: parseJsonSafe<Record<string, unknown> | null>(r.metadata, null),
    }));
  }

  async listForProject(userId: string, projectId: string): Promise<ApprovalDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.approvalRequest.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const out: ApprovalDto[] = [];
    for (const row of rows) out.push(await this.toDto(row));
    return out;
  }

  async getApproval(userId: string, approvalId: string): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    // Opening a submitted request as an approver moves it to UNDER_REVIEW.
    if (row.state === "SUBMITTED" && (role === "owner" || role === "admin")) {
      const updated = await this.setState(row, "UNDER_REVIEW");
      await writeAudit(userId, "approval.under_review", row.id, { artifactId: row.artifactId });
      return this.toDto(updated);
    }
    return this.toDto(row);
  }

  async submit(userId: string, approvalId: string): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    const isApprover = role === "owner" || role === "admin";
    if (row.requesterId !== userId && !isApprover) {
      throw new ForbiddenException("Only the requester or an approver can submit this request.");
    }
    if (row.state !== "DRAFT") {
      throw new BadRequestException(
        `Only DRAFT requests can be submitted. This one is ${row.state}.`,
      );
    }
    const updated = await this.setState(row, "SUBMITTED");
    await writeAudit(userId, "approval.submitted", row.id, { artifactId: row.artifactId });
    return this.toDto(updated);
  }

  private async applyApproved(userId: string, row: ApprovalRow): Promise<ApprovalRow> {
    // Revalidate at application time: role, self-approval, project state.
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.assertApprover(role, "apply approved changes");
    await this.assertSelfApproval(userId, row, "apply this change");
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. The change cannot be applied.");
    }
    try {
      await this.artifacts.updateArtifact(userId, row.artifactId, {
        content: row.proposedContent,
        expectedVersion: row.baseVersion,
      });
    } catch (err) {
      await writeAudit(userId, "approval.application_failed", row.id, {
        artifactId: row.artifactId,
        baseVersion: row.baseVersion,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
    const updated = await this.setState(row, "APPLIED", { reviewerId: userId });
    await writeAudit(userId, "approval.applied", row.id, {
      artifactId: row.artifactId,
      baseVersion: row.baseVersion,
    });
    return updated;
  }

  async approve(
    userId: string,
    approvalId: string,
    input: ApproveApprovalInput,
  ): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.assertApprover(role, "approve changes");
    await this.assertSelfApproval(userId, row, "approve this change");
    if (input.expectedBaseVersion !== row.baseVersion) {
      throw new ConflictException("Stale approval base. Reload the request and try again.");
    }
    if (["APPLIED", "REJECTED", "CANCELLED"].includes(row.state)) {
      throw new BadRequestException(`This request is already decided (${row.state}).`);
    }
    if (row.state === "DRAFT") {
      throw new BadRequestException("Submit the request before approving it.");
    }
    // Record APPROVED first. If application fails, the request stays APPROVED
    // and can be retried with the apply endpoint after the base is fixed by a new proposal.
    let current = row;
    if (row.state !== "APPROVED") {
      current = await this.setState(row, "APPROVED", {
        reviewerId: userId,
        note: input.note ?? row.note,
      });
      await writeAudit(userId, "approval.approved", row.id, {
        artifactId: row.artifactId,
        baseVersion: row.baseVersion,
      });
    }
    const applied = await this.applyApproved(userId, current);
    return this.toDto(applied);
  }

  async apply(userId: string, approvalId: string): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    if (row.state !== "APPROVED") {
      throw new BadRequestException(
        `Only APPROVED requests can be applied. This one is ${row.state}.`,
      );
    }
    const applied = await this.applyApproved(userId, row);
    return this.toDto(applied);
  }

  async reject(userId: string, approvalId: string, input: DecisionNoteInput): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.assertApprover(role, "reject changes");
    await this.assertSelfApproval(userId, row, "reject this change");
    if (row.state === "DRAFT") {
      throw new BadRequestException("Submit the request before rejecting it.");
    }
    if (["APPLIED", "REJECTED", "CANCELLED"].includes(row.state)) {
      throw new BadRequestException(`This request is already decided (${row.state}).`);
    }
    const updated = await this.setState(row, "REJECTED", {
      reviewerId: userId,
      note: input.note ?? null,
    });
    await writeAudit(userId, "approval.rejected", row.id, {
      artifactId: row.artifactId,
      note: input.note ?? null,
    });
    return this.toDto(updated);
  }

  async requestRevision(
    userId: string,
    approvalId: string,
    input: DecisionNoteInput,
  ): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.assertApprover(role, "request revisions");
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(row.state)) {
      throw new BadRequestException(
        `Revision can only be requested for a submitted request. This one is ${row.state}.`,
      );
    }
    const updated = await this.setState(row, "DRAFT", {
      reviewerId: userId,
      note: input.note ?? null,
    });
    await writeAudit(userId, "approval.revision_requested", row.id, {
      artifactId: row.artifactId,
      note: input.note ?? null,
    });
    return this.toDto(updated);
  }

  async cancel(userId: string, approvalId: string, input: DecisionNoteInput): Promise<ApprovalDto> {
    const row = await this.loadApproval(userId, approvalId);
    if (row.requesterId !== userId) {
      throw new ForbiddenException("Only the requester can cancel this request.");
    }
    if (!["DRAFT", "SUBMITTED", "UNDER_REVIEW"].includes(row.state)) {
      throw new BadRequestException(`This request can no longer be cancelled (${row.state}).`);
    }
    const updated = await this.setState(row, "CANCELLED", { note: input.note ?? null });
    await writeAudit(userId, "approval.cancelled", row.id, {
      artifactId: row.artifactId,
      note: input.note ?? null,
    });
    return this.toDto(updated);
  }

  /** 2.7 compatibility: approve by staged change id. */
  async approveByStaged(
    userId: string,
    stagedChangeId: string,
    input: ApproveApprovalInput,
  ): Promise<ApprovalDto> {
    const row = await this.loadByStaged(stagedChangeId);
    if (!row) {
      // Old staged rows from before 2.11 have no approval. Fail honestly.
      throw new BadRequestException(
        "This staged change predates approval requests. Create a new proposal.",
      );
    }
    // Old path had no submit step. Auto-submit a DRAFT so 2.7 clients keep working.
    let current = row;
    if (row.state === "DRAFT") {
      current = await this.setState(row, "SUBMITTED");
      await writeAudit(userId, "approval.submitted", row.id, { artifactId: row.artifactId });
    }
    return this.approve(userId, current.id, input);
  }

  async rejectByStaged(
    userId: string,
    stagedChangeId: string,
    input: DecisionNoteInput,
  ): Promise<ApprovalDto> {
    const row = await this.loadByStaged(stagedChangeId);
    if (!row) {
      throw new BadRequestException(
        "This staged change predates approval requests. Create a new proposal.",
      );
    }
    let current = row;
    if (row.state === "DRAFT") {
      current = await this.setState(row, "SUBMITTED");
    }
    return this.reject(userId, current.id, input);
  }

  /** 3.4.7: requester withdraws their own staged suggestion (supersede/discard). */
  async cancelByStaged(
    userId: string,
    stagedChangeId: string,
    input: DecisionNoteInput,
  ): Promise<ApprovalDto> {
    const row = await this.loadByStaged(stagedChangeId);
    if (!row) {
      throw new BadRequestException(
        "This staged change predates approval requests. Create a new proposal.",
      );
    }
    return this.cancel(userId, row.id, input);
  }

  /**
   * 3.4.13: approver gate for partial application of a staged change.
   * Same rules as approve/apply: owner/admin role, plus the workspace
   * self-approval restriction. Returns the linked approval row.
   */
  async assertApproverForStaged(userId: string, stagedChangeId: string): Promise<ApprovalRow> {
    const row = await this.loadByStaged(stagedChangeId);
    if (!row) {
      throw new BadRequestException(
        "This staged change predates approval requests. Create a new proposal.",
      );
    }
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.assertApprover(role, "apply partial changes");
    await this.assertSelfApproval(userId, row, "apply this change");
    return row;
  }

  /**
   * 3.4.13: record a partial application performed by DocumentEditService
   * (content write stays there; this owns approval/staged state + audit).
   */
  async recordStagedApplied(userId: string, stagedChangeId: string, note: string): Promise<void> {
    const row = await this.loadByStaged(stagedChangeId);
    if (!row) {
      throw new BadRequestException(
        "This staged change predates approval requests. Create a new proposal.",
      );
    }
    await this.setState(row, "APPLIED", { reviewerId: userId, note });
    await writeAudit(userId, "approval.partially_applied", row.id, {
      artifactId: row.artifactId,
      stagedChangeId,
      note,
    });
  }
}
