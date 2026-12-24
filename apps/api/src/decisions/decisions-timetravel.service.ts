import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  detectChange,
  resolveVersion,
  type ChangeRequestDto,
  type DecisionReconstruction,
  type DecisionTimelineEntry,
  type RestoreDecisionInput,
  type TimeTravelDiff,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ChangeRequestsService } from "./decisions-changes.service.js";

/**
 * Stage 3.11.18 product time travel: reconstruction strictly from
 * recorded DecisionRevision snapshots. Missing versions surface as
 * explicit gaps — history is never synthesized. Restore never
 * writes canonical state: it drafts a change request carrying the
 * historical content as a CREATE_DECISION operation.
 */

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Same effective form as detection: payload lifted, version dropped. */
function effectiveSnapshot(raw: Record<string, unknown>): Record<string, unknown> {
  const payload = parseJsonObject(JSON.stringify(raw.payload ?? {}));
  const effective: Record<string, unknown> = { ...payload };
  if (typeof raw.title === "string") effective.title = raw.title;
  delete effective.version;
  return effective;
}

@Injectable()
export class DecisionsTimeTravelService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(ChangeRequestsService) private readonly changes: ChangeRequestsService,
  ) {}

  private async loadDecision(decisionId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: decisionId } });
    if (!row || row.type !== "DECISION") throw new NotFoundException("Decision not found");
    const { role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "restore historical decisions");
    return row;
  }

  private async revisionsOf(decisionId: string) {
    return prisma.decisionRevision.findMany({
      where: { decisionId },
      orderBy: { version: "asc" },
    });
  }

  async timeline(userId: string, projectId: string): Promise<DecisionTimelineEntry[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const decisions = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION" },
      select: { id: true, title: true, version: true, payloadJson: true },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    const entries: DecisionTimelineEntry[] = [];
    for (const d of decisions) {
      const revisions = await this.revisionsOf(d.id);
      const payload = parseJsonObject(d.payloadJson);
      entries.push({
        decisionId: d.id,
        decisionKey: typeof payload.decisionKey === "string" ? payload.decisionKey : null,
        title: d.title,
        currentVersion: d.version,
        versions: revisions.map((r) => r.version),
        revisionCount: revisions.length,
        firstRevisionAt: revisions[0]?.createdAt.toISOString() ?? null,
        lastRevisionAt: revisions[revisions.length - 1]?.createdAt.toISOString() ?? null,
      });
    }
    return entries;
  }

  async reconstruct(
    userId: string,
    decisionId: string,
    requested: number | null,
  ): Promise<DecisionReconstruction> {
    const row = await this.loadDecision(decisionId, userId, false);
    void row;
    const revisions = await this.revisionsOf(decisionId);
    if (revisions.length === 0) {
      throw new NotFoundException("No recorded revisions for this decision");
    }
    const available = revisions.map((r) => r.version);
    const { resolvedVersion, exact, gaps } = resolveVersion(available, requested);
    const match = revisions.find((r) => r.version === resolvedVersion);
    return {
      decisionId,
      requestedVersion: requested,
      resolvedVersion,
      exact,
      snapshot: effectiveSnapshot(parseJsonObject(match!.snapshotJson)),
      gaps,
      availableVersions: available,
      recordedAt: match!.createdAt.toISOString(),
    };
  }

  async diff(
    userId: string,
    decisionId: string,
    from: number | null,
    to: number | null,
  ): Promise<TimeTravelDiff> {
    await this.loadDecision(decisionId, userId, false);
    const revisions = await this.revisionsOf(decisionId);
    if (revisions.length === 0) {
      throw new NotFoundException("No recorded revisions for this decision");
    }
    const available = revisions.map((r) => r.version);
    const toResolved = resolveVersion(available, to).resolvedVersion;
    const fromRequested = from ?? available[available.length - 2] ?? available[0]!;
    const fromResolved = resolveVersion(available, fromRequested).resolvedVersion;
    const pick = (v: number) => revisions.find((r) => r.version === v)!;
    const before = effectiveSnapshot(parseJsonObject(pick(fromResolved).snapshotJson));
    const after = effectiveSnapshot(parseJsonObject(pick(toResolved).snapshotJson));
    return detectChange({
      entityType: "DECISION",
      entityId: decisionId,
      before,
      after,
    });
  }

  /** Restore = draft change proposal carrying the historical content. */
  async restore(
    userId: string,
    projectId: string,
    input: RestoreDecisionInput,
  ): Promise<ChangeRequestDto> {
    const decision = await this.loadDecision(input.decisionId, userId, true);
    if (decision.projectId !== projectId) {
      throw new NotFoundException("Decision not found in this project");
    }
    const reconstruction = await this.reconstruct(userId, input.decisionId, input.version);
    const snap = reconstruction.snapshot;
    const str = (k: string) => (typeof snap[k] === "string" ? (snap[k] as string) : "");
    const key =
      typeof parseJsonObject(decision.payloadJson).decisionKey === "string"
        ? (parseJsonObject(decision.payloadJson).decisionKey as string)
        : "decision";
    return this.changes.createChangeRequest(userId, projectId, {
      title: `Restore ${key} to v${reconstruction.resolvedVersion}`,
      reason: `Time-travel restore proposal from recorded v${reconstruction.resolvedVersion} (exact=${reconstruction.exact})`,
      targetEntityIds: [input.decisionId],
      operations: [
        {
          kind: "CREATE_DECISION",
          targetEntityId: null,
          summary: `Recreate ${key} with its v${reconstruction.resolvedVersion} content`,
          payload: {
            title: str("title") || decision.title,
            question: str("question") || "Restored question",
            choice: str("choice") || "Restored choice",
            restoreFromVersion: reconstruction.resolvedVersion,
          },
        },
        {
          kind: "REVIEW_FLAG",
          targetEntityId: input.decisionId,
          summary: `Source decision ${key} flagged as restore origin (v${reconstruction.resolvedVersion})`,
        },
      ],
    });
  }
}
