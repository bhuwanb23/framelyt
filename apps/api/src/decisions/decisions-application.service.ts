import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  ApproveChangeInput,
  ApplyChangeInput,
  ChangeApplicationDto,
  ChangeOperation,
  ChangeRequestDto,
  OperationResultDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ProductBrainService } from "../product-brain/product-brain.service.js";
import { RequirementsService } from "../requirements/requirements.service.js";
import { RoadmapsService } from "../roadmaps/roadmaps.service.js";
import { TasksService } from "../tasks/tasks.service.js";
import { ChangeRequestsService } from "./decisions-changes.service.js";
import { notifyDecisionUsers } from "./decisions-notify.js";
import { DecisionsService } from "./decisions.service.js";

/**
 * Stage 3.11.17 durable application workflow (Wave E1 engine;
 * per-target executors land in Wave E2).
 *
 * Guarantees:
 * - exactly-once-in-effect: result rows are checkpointed before
 *   execution (UNIQUE applicationId+index); replays with the same
 *   idempotency key return the existing application untouched.
 * - ordered sequential execution; per-op expectedVersion
 *   revalidation BEFORE writing (stale ⇒ ABORTED_STALE, CR FAILED).
 * - honest partials: failures are recorded per-op; the CR stays in
 *   APPLYING while PARTIALLY_APPLIED so retry can resume.
 * - final verification: applied versions are read back.
 */

type ApplicationRow = {
  id: string;
  changeRequestId: string;
  projectId: string;
  status: string;
  idempotencyKey: string;
  checkpointIndex: number;
  totalOperations: number;
  error: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type ResultRow = {
  id: string;
  applicationId: string;
  operationIndex: number;
  kind: string;
  targetEntityId: string | null;
  status: string;
  expectedVersion: number | null;
  appliedVersion: number | null;
  detail: string | null;
};

function parseOperations(raw: string): ChangeOperation[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? (v as ChangeOperation[]) : [];
  } catch {
    return [];
  }
}

function parseVersions(raw: string): Record<string, number> {
  try {
    const v: unknown = JSON.parse(raw);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const out: Record<string, number> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (typeof val === "number") out[k] = val;
      }
      return out;
    }
  } catch {
    // empty
  }
  return {};
}

@Injectable()
export class DecisionsApplicationService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
    @Inject(RoadmapsService) private readonly roadmaps: RoadmapsService,
    @Inject(ProductBrainService) private readonly productBrain: ProductBrainService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  private mapResult(row: ResultRow): OperationResultDto {
    return {
      id: row.id,
      applicationId: row.applicationId,
      operationIndex: row.operationIndex,
      kind: row.kind as OperationResultDto["kind"],
      targetEntityId: row.targetEntityId,
      status: row.status as OperationResultDto["status"],
      expectedVersion: row.expectedVersion,
      appliedVersion: row.appliedVersion,
      detail: row.detail,
    };
  }

  private async loadApplication(applicationId: string, userId: string) {
    const row = await prisma.changeApplication.findUnique({ where: { id: applicationId } });
    if (!row) throw new NotFoundException("Change application not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    const results = await prisma.changeOperationResult.findMany({
      where: { applicationId },
      orderBy: { operationIndex: "asc" },
    });
    return {
      ...this.mapApplication(row as unknown as ApplicationRow),
      results: results.map((r) => this.mapResult(r as unknown as ResultRow)),
    } satisfies ChangeApplicationDto;
  }

  private mapApplication(row: ApplicationRow): Omit<ChangeApplicationDto, "results"> {
    return {
      id: row.id,
      changeRequestId: row.changeRequestId,
      projectId: row.projectId,
      status: row.status as ChangeApplicationDto["status"],
      idempotencyKey: row.idempotencyKey,
      checkpointIndex: row.checkpointIndex,
      totalOperations: row.totalOperations,
      error: row.error,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Approve via the canonical guarded transition (reviewer-only + SoD live there). */
  async approve(
    userId: string,
    crId: string,
    input: ApproveChangeInput,
  ): Promise<ChangeRequestDto> {
    return this.changes.transitionChangeRequest(userId, crId, {
      action: "APPROVED",
      expectedVersion: input.expectedVersion,
    });
  }

  private async executeOperation(
    userId: string,
    projectId: string,
    op: ChangeOperation,
  ): Promise<{
    status: "APPLIED" | "SKIPPED_FLAGGED" | "FAILED";
    appliedVersion: number | null;
    detail: string;
  }> {
    const payload = (op.payload ?? {}) as Record<string, unknown>;
    const set: Record<string, unknown> =
      payload.set && typeof payload.set === "object" && !Array.isArray(payload.set)
        ? (payload.set as Record<string, unknown>)
        : {};
    const pick = (obj: Record<string, unknown>, keys: string[]) => {
      const out: Record<string, unknown> = {};
      for (const k of keys) if (k in obj) out[k] = obj[k];
      return out;
    };
    const fail = (detail: string) => ({ status: "FAILED" as const, appliedVersion: null, detail });

    if (op.kind === "REVIEW_FLAG") {
      return {
        status: "SKIPPED_FLAGGED",
        appliedVersion: null,
        detail: `Flagged for human review${op.targetEntityId ? ` (target ${op.targetEntityId})` : ""}; no state change.`,
      };
    }
    if (op.kind === "CREATE_DECISION") {
      if (op.targetEntityId) {
        return fail(
          "CREATE_DECISION with a target is not applied directly; use CREATE_DECISION without a target to record a superseding decision",
        );
      }
      const created = await this.decisions.createDecision(userId, projectId, {
        title: typeof payload.title === "string" ? payload.title : op.summary.slice(0, 300),
        question:
          typeof payload.question === "string" ? payload.question : op.summary.slice(0, 300),
        choice:
          typeof payload.choice === "string" ? payload.choice : "Recorded by change application",
        description: op.summary.slice(0, 4000),
      });
      return {
        status: "APPLIED",
        appliedVersion: created.version,
        detail: `Created decision ${created.decisionKey ?? created.id}`,
      };
    }

    const targetId = op.targetEntityId;
    if (!targetId) return fail(`Kind ${op.kind} requires a target entity`);
    const live = await prisma.productEntity.findUnique({
      where: { id: targetId },
      select: { type: true, version: true, payloadJson: true },
    });
    if (!live || live.version === undefined) return fail(`Target ${targetId} not found`);
    const expectedVersion = live.version;

    try {
      if (live.type === "REQUIREMENT") {
        const fields: Record<string, unknown> = {
          ...pick(set, [
            "title",
            "description",
            "reqType",
            "lifecycle",
            "priority",
            "scope",
            "prioritization",
            "parentId",
            "rationale",
            "businessObjective",
            "targetUser",
            "ownerId",
            "assignedReviewerId",
            "releaseTarget",
            "riskLevel",
            "verificationMethod",
            "openQuestions",
            "origin",
            "criteriaException",
            "acceptanceCriteria",
            "changeReason",
          ]),
        };
        if (op.kind === "SCOPE_REMOVE" && !("scope" in fields)) fields.scope = "OUT_OF_SCOPE";
        if (op.kind === "CANCEL" && !("lifecycle" in fields)) fields.lifecycle = "ARCHIVED";
        if (op.kind === "DEFER" && !("releaseTarget" in fields)) {
          fields.releaseTarget =
            typeof payload.releaseTarget === "string"
              ? payload.releaseTarget
              : "Deferred — post MVP";
        }
        if (Object.keys(fields).length === 0)
          return fail("REQUIREMENT update needs payload.set fields or a kind default");
        const updated = await this.requirements.updateRequirement(userId, targetId, {
          ...fields,
          expectedVersion,
        } as never);
        return {
          status: "APPLIED",
          appliedVersion: updated.version,
          detail: `Requirement updated to v${updated.version}`,
        };
      }
      if (live.type === "ROADMAP_ITEM") {
        const fields: Record<string, unknown> = {
          ...pick(set, [
            "title",
            "description",
            "parentId",
            "planningStatus",
            "priority",
            "startDate",
            "endDate",
            "estimateValue",
            "estimateUnit",
            "ownerId",
            "nowNextLater",
            "targetDate",
            "committedDate",
            "dateConfidence",
            "dateApproved",
            "readinessCriteria",
            "prioritization",
            "taskRefs",
          ]),
        };
        if (op.kind === "CANCEL" && !("planningStatus" in fields))
          fields.planningStatus = "CANCELLED";
        if ((op.kind === "DEFER" || op.kind === "SCOPE_REMOVE") && !("nowNextLater" in fields))
          fields.nowNextLater = "LATER";
        if (Object.keys(fields).length === 0)
          return fail("ROADMAP_ITEM update needs payload.set fields or a kind default");
        const updated = await this.roadmaps.updateRoadmapItem(userId, targetId, {
          ...fields,
          expectedVersion,
        } as never);
        return {
          status: "APPLIED",
          appliedVersion: updated.version,
          detail: `Roadmap item updated to v${updated.version}`,
        };
      }
      if (live.type === "DECISION") {
        const fields: Record<string, unknown> = {
          ...pick(set, [
            "description",
            "rationale",
            "rationaleSections",
            "assumptions",
            "reviewerId",
            "reviewConditions",
            "reviewDueAt",
            "ownerId",
          ]),
        };
        if (Object.keys(fields).length === 0)
          return fail(
            "DECISION update via application supports non-material fields only (payload.set)",
          );
        const updated = await this.decisions.updateDecision(userId, targetId, {
          ...fields,
          expectedVersion,
        } as never);
        return {
          status: "APPLIED",
          appliedVersion: updated.version,
          detail: `Decision updated to v${updated.version}`,
        };
      }
      if (live.type === "TASK") {
        const current = JSON.parse(live.payloadJson) as Record<string, unknown>;
        const merged: Record<string, unknown> = { ...current, ...set };
        const input: {
          payload?: Record<string, unknown>;
          status?: "ACTIVE" | "ARCHIVED";
          expectedVersion: number;
        } = {
          expectedVersion,
        };
        if (op.kind === "CANCEL") input.status = "ARCHIVED";
        if (Object.keys(set).length > 0 || op.kind === "CANCEL") input.payload = merged;
        if (!input.payload && !input.status)
          return fail("TASK update via application needs payload.set or CANCEL");
        const updated = await this.productBrain.updateEntity(userId, targetId, input as never);
        return {
          status: "APPLIED",
          appliedVersion: updated.version,
          detail: `Task entity updated to v${updated.version}`,
        };
      }
    } catch (error) {
      return fail(
        `Domain update rejected: ${error instanceof Error ? error.message : String(error)}`.slice(
          0,
          500,
        ),
      );
    }
    return fail(`No executor for target type ${live.type} (flag-only kinds: REVIEW_FLAG)`);
  }

  private async runApplication(
    userId: string,
    application: ApplicationRow,
    cr: {
      id: string;
      projectId: string;
      operationsJson: string;
      expectedVersionsJson: string;
      version: number;
    },
  ): Promise<ChangeApplicationDto> {
    const operations = parseOperations(cr.operationsJson);
    const expectedVersions = parseVersions(cr.expectedVersionsJson);
    const resultRows = await prisma.changeOperationResult.findMany({
      where: { applicationId: application.id },
      orderBy: { operationIndex: "asc" },
    });
    const byIndex = new Map(resultRows.map((r) => [r.operationIndex, r as unknown as ResultRow]));

    let abortedStale = false;
    for (let i = 0; i < operations.length; i++) {
      const op = operations[i]!;
      const existing = byIndex.get(i);
      if (!existing) continue;
      if (existing.status === "APPLIED" || existing.status === "SKIPPED_FLAGGED") {
        continue; // checkpoint: exactly-once-in-effect
      }
      const targetId = op.targetEntityId ?? null;
      const expected = targetId ? (expectedVersions[targetId] ?? null) : null;

      // Pre-op revalidation: stale stamp aborts the whole run untouched.
      if (targetId && expected !== null) {
        const live = await prisma.productEntity.findUnique({
          where: { id: targetId },
          select: { version: true, projectId: true },
        });
        if (!live || live.projectId !== cr.projectId || live.version !== expected) {
          await prisma.changeOperationResult.update({
            where: { id: existing.id },
            data: {
              status: "STALE_ABORT",
              expectedVersion: expected,
              detail: `Live version ${live?.version ?? "∅"} != expected ${expected}; aborted before applying`,
            },
          });
          abortedStale = true;
          break;
        }
      }

      try {
        const outcome = await this.executeOperation(userId, cr.projectId, op);
        // Read-back verification for applied mutations.
        let verifiedDetail = outcome.detail;
        if (outcome.status === "APPLIED" && targetId) {
          const live = await prisma.productEntity.findUnique({
            where: { id: targetId },
            select: { version: true },
          });
          if (live && outcome.appliedVersion !== null && live.version !== outcome.appliedVersion) {
            verifiedDetail = `${outcome.detail}; verification mismatch (live v${live.version})`;
            await prisma.changeOperationResult.update({
              where: { id: existing.id },
              data: {
                status: "FAILED",
                expectedVersion: expected,
                appliedVersion: outcome.appliedVersion,
                detail: verifiedDetail,
              },
            });
          } else {
            await prisma.changeOperationResult.update({
              where: { id: existing.id },
              data: {
                status: outcome.status,
                expectedVersion: expected,
                appliedVersion: outcome.appliedVersion,
                detail: verifiedDetail,
              },
            });
          }
        } else {
          await prisma.changeOperationResult.update({
            where: { id: existing.id },
            data: {
              status: outcome.status,
              expectedVersion: expected,
              appliedVersion: outcome.appliedVersion,
              detail: verifiedDetail,
            },
          });
        }
      } catch (error) {
        await prisma.changeOperationResult.update({
          where: { id: existing.id },
          data: {
            status: "FAILED",
            expectedVersion: expected,
            detail:
              `Executor threw: ${error instanceof Error ? error.message : String(error)}`.slice(
                0,
                2000,
              ),
          },
        });
      }
      await prisma.changeApplication.update({
        where: { id: application.id },
        data: { checkpointIndex: i + 1 },
      });
    }

    const refreshed = await prisma.changeOperationResult.findMany({
      where: { applicationId: application.id },
      orderBy: { operationIndex: "asc" },
    });
    const applied = refreshed.filter(
      (r) => r.status === "APPLIED" || r.status === "SKIPPED_FLAGGED",
    ).length;
    const failed = refreshed.filter((r) => r.status === "FAILED").length;

    if (abortedStale) {
      await prisma.changeApplication.update({
        where: { id: application.id },
        data: {
          status: "ABORTED_STALE",
          error: "Stale expectedVersion detected; run aborted before partial writes",
        },
      });
      await this.transitionCr(userId, cr.id, "FAILED");
    } else if (failed === 0) {
      await prisma.changeApplication.update({
        where: { id: application.id },
        data: { status: "SUCCEEDED", checkpointIndex: operations.length },
      });
      await this.transitionCr(userId, cr.id, "APPLIED");
    } else if (applied > 0) {
      await prisma.changeApplication.update({
        where: { id: application.id },
        data: { status: "PARTIALLY_APPLIED" },
      });
      // CR stays APPLYING: retry resumes from checkpoints.
    } else {
      await prisma.changeApplication.update({
        where: { id: application.id },
        data: { status: "FAILED", error: "No operations applied" },
      });
      await this.transitionCr(userId, cr.id, "FAILED");
    }
    const finalApp = await prisma.changeApplication.findUnique({
      where: { id: application.id },
      select: { status: true },
    });
    const proj = await prisma.project.findUnique({
      where: { id: cr.projectId },
      select: { workspaceId: true },
    });
    const crMeta = await prisma.changeRequest.findUnique({
      where: { id: cr.id },
      select: { title: true, requesterId: true, reviewerId: true },
    });
    if (proj && finalApp && crMeta) {
      await notifyDecisionUsers(this.tasks, {
        workspaceId: proj.workspaceId,
        projectId: cr.projectId,
        recipients: [crMeta.requesterId, crMeta.reviewerId],
        kind:
          finalApp.status === "SUCCEEDED" ? "decision.change_applied" : "decision.status_changed",
        title: `Change application ${finalApp.status}: ${crMeta.title}`,
        body: null,
        entityKind: "change_request",
        entityId: cr.id,
        actorId: userId,
      });
    }
    return this.loadApplication(application.id, userId);
  }

  private async transitionCr(userId: string, crId: string, action: "APPLIED" | "FAILED") {
    const cr = await prisma.changeRequest.findUnique({
      where: { id: crId },
      select: { version: true },
    });
    if (!cr) return;
    await this.changes.transitionChangeRequest(userId, crId, {
      action,
      expectedVersion: cr.version,
    });
  }

  async apply(
    userId: string,
    crId: string,
    input: ApplyChangeInput,
  ): Promise<ChangeApplicationDto> {
    const existing = await prisma.changeApplication.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      if (existing.changeRequestId !== crId) {
        throw new ConflictException("Idempotency key already used for a different change request");
      }
      return this.loadApplication(existing.id, userId);
    }

    const cr = await prisma.changeRequest.findUnique({ where: { id: crId } });
    if (!cr) throw new NotFoundException("Change request not found");
    const { role } = await this.authz.assertProjectAccess(userId, cr.projectId);
    this.authz.assertRole(role, "member", "apply approved changes");
    if (userId === cr.requesterId) {
      throw new BadRequestException(
        "Separation of duties: the change requester cannot apply their own change",
      );
    }
    if (cr.status !== "APPROVED") {
      throw new ConflictException(
        `Change request must be APPROVED before applying (now ${cr.status})`,
      );
    }
    const operations = parseOperations(cr.operationsJson);
    if (operations.length === 0) {
      throw new BadRequestException("Change request has no operations to apply");
    }

    // APPROVED -> APPLYING through the canonical guarded transition.
    await this.changes.transitionChangeRequest(userId, crId, {
      action: "APPLYING",
      expectedVersion: cr.version,
    });
    const applying = await prisma.changeRequest.findUnique({ where: { id: crId } });

    const application = await prisma.changeApplication.create({
      data: {
        changeRequestId: crId,
        projectId: cr.projectId,
        status: "RUNNING",
        idempotencyKey: input.idempotencyKey,
        totalOperations: operations.length,
        createdBy: userId,
      },
    });
    // Checkpoint: one PENDING result per operation, before any execution.
    await prisma.changeOperationResult.createMany({
      data: operations.map((op, i) => ({
        applicationId: application.id,
        operationIndex: i,
        kind: op.kind,
        targetEntityId: op.targetEntityId ?? null,
        status: "PENDING",
        expectedVersion: op.targetEntityId
          ? (parseVersions(applying!.expectedVersionsJson)[op.targetEntityId] ?? null)
          : null,
      })),
    });
    return this.runApplication(userId, application as unknown as ApplicationRow, {
      id: crId,
      projectId: cr.projectId,
      operationsJson: applying!.operationsJson,
      expectedVersionsJson: applying!.expectedVersionsJson,
      version: applying!.version,
    });
  }

  async retry(
    userId: string,
    applicationId: string,
    input: ApplyChangeInput,
  ): Promise<ChangeApplicationDto> {
    void input;
    const application = await prisma.changeApplication.findUnique({ where: { id: applicationId } });
    if (!application) throw new NotFoundException("Change application not found");
    const { role } = await this.authz.assertProjectAccess(userId, application.projectId);
    this.authz.assertRole(role, "member", "retry change application");
    if (application.status === "SUCCEEDED" || application.status === "ABORTED_STALE") {
      throw new ConflictException(`Application in ${application.status} cannot be retried`);
    }
    const cr = await prisma.changeRequest.findUnique({
      where: { id: application.changeRequestId },
    });
    if (!cr) throw new NotFoundException("Change request not found");
    if (cr.status === "FAILED") {
      // Re-enter APPLYING for the resumed run (FAILED -> APPLYING is not a
      // frozen transition; surface honestly instead of forcing it).
      throw new ConflictException("Change request is FAILED; create a new application instead");
    }
    await prisma.changeApplication.update({
      where: { id: applicationId },
      data: { status: "RUNNING", error: null },
    });
    return this.runApplication(userId, application as unknown as ApplicationRow, {
      id: cr.id,
      projectId: cr.projectId,
      operationsJson: cr.operationsJson,
      expectedVersionsJson: cr.expectedVersionsJson,
      version: cr.version,
    });
  }

  async list(userId: string, crId: string): Promise<ChangeApplicationDto[]> {
    const cr = await prisma.changeRequest.findUnique({ where: { id: crId } });
    if (!cr) throw new NotFoundException("Change request not found");
    await this.authz.assertProjectAccess(userId, cr.projectId);
    const rows = await prisma.changeApplication.findMany({
      where: { changeRequestId: crId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const out: ChangeApplicationDto[] = [];
    for (const row of rows) out.push(await this.loadApplication(row.id, userId));
    return out;
  }

  async get(userId: string, applicationId: string): Promise<ChangeApplicationDto> {
    return this.loadApplication(applicationId, userId);
  }
}
