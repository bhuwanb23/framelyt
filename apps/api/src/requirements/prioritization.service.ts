import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  BulkPrioritizeInput,
  BulkPrioritizeResult,
  BulkTransitionInput,
  BulkTransitionResult,
  RequirementDto,
  ScopeWarning,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsService } from "./requirements.service.js";

/**
 * Stage 3.8.13: bulk prioritization + scope dependency warnings.
 * Bulk writes reuse the version-checked update path (each item becomes its
 * own revision with a change reason — scope history comes free).
 */
@Injectable()
export class PrioritizationService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  async bulkPrioritize(
    userId: string,
    projectId: string,
    input: BulkPrioritizeInput,
  ): Promise<BulkPrioritizeResult> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "bulk-prioritize requirements");
    const updated: RequirementDto[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const item of input.items) {
      try {
        const current = await this.requirements.getRequirement(userId, item.id);
        if (current.projectId !== projectId) {
          skipped.push({ id: item.id, reason: "Requirement is not in this project" });
          continue;
        }
        if (current.lifecycle === "ARCHIVED") {
          skipped.push({ id: item.id, reason: "Requirement is archived" });
          continue;
        }
        const dto = await this.requirements.updateRequirement(userId, item.id, {
          scope: item.scope,
          priority: item.priority,
          prioritization: item.prioritization,
          changeReason: "Bulk prioritization (3.8.13)",
          expectedVersion: current.version,
        });
        updated.push(dto);
      } catch (e) {
        skipped.push({
          id: item.id,
          reason: e instanceof Error ? e.message : "Update failed",
        });
      }
    }
    return { updated, skipped };
  }

  /**
   * Stage 3.8.20 bulk lifecycle transitions: same version-checked pattern as
   * bulk-prioritize. Invalid transitions (e.g. DRAFT→APPROVED), archived
   * requirements, and cross-project ids are skipped with reasons; the
   * operation is safe to re-run (stale items skip, applied items report
   * their transition error rather than double-applying).
   */
  async bulkTransition(
    userId: string,
    projectId: string,
    input: BulkTransitionInput,
  ): Promise<BulkTransitionResult> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "bulk-transition requirements");
    const updated: RequirementDto[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const item of input.items) {
      try {
        const current = await this.requirements.getRequirement(userId, item.id);
        if (current.projectId !== projectId) {
          skipped.push({ id: item.id, reason: "Requirement is not in this project" });
          continue;
        }
        if (current.lifecycle === item.lifecycle) {
          skipped.push({ id: item.id, reason: `Already ${item.lifecycle}` });
          continue;
        }
        const dto = await this.requirements.updateRequirement(userId, item.id, {
          lifecycle: item.lifecycle,
          changeReason: "Bulk lifecycle transition (3.8.20)",
          expectedVersion: current.version,
        });
        updated.push(dto);
      } catch (e) {
        skipped.push({
          id: item.id,
          reason: e instanceof Error ? e.message : "Transition failed",
        });
      }
    }
    return { updated, skipped };
  }

  /**
   * Blueprint 3.8.13 example: an in-scope (or MUST) requirement depending on
   * an out-of-scope feature is flagged before baselining. DEFERRED/CANDIDATE
   * targets warn; UNDER_REVIEW is undecided and does not warn.
   */
  async getScopeWarnings(userId: string, projectId: string): Promise<ScopeWarning[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const reqs = await this.requirements.listRequirements(userId, projectId, {});
    const byId = new Map(reqs.map((r) => [r.id, r]));
    const edges = await prisma.relationship.findMany({
      where: { type: "DEPENDS_ON", sourceId: { in: [...byId.keys()] } },
      select: { sourceId: true, targetId: true },
    });
    const warnings: ScopeWarning[] = [];
    for (const edge of edges) {
      const src = byId.get(edge.sourceId);
      const dst = byId.get(edge.targetId);
      if (!src || !dst) continue;
      const srcFlagged = src.scope === "IN_SCOPE" || src.priority === "MUST";
      if (!srcFlagged) continue;
      let severity: ScopeWarning["severity"] | null = null;
      let why = "";
      if (dst.scope === "OUT_OF_SCOPE") {
        severity = "ERROR";
        why = "is out of scope";
      } else if (dst.scope === "DEFERRED") {
        severity = "WARNING";
        why = "is deferred";
      } else if (dst.scope === "CANDIDATE") {
        severity = "WARNING";
        why = "is only a candidate";
      }
      if (!severity) continue;
      warnings.push({
        requirementId: src.id,
        requirementKey: src.key,
        requirementTitle: src.title,
        requirementScope: src.scope,
        dependsOnId: dst.id,
        dependsOnKey: dst.key,
        dependsOnTitle: dst.title,
        dependsOnScope: dst.scope,
        severity,
        message: `${src.key} (${src.scope === "IN_SCOPE" ? "in scope" : "MUST"}) depends on ${dst.key}, which ${why}.`,
      });
    }
    warnings.sort((a, b) =>
      a.severity === b.severity
        ? a.requirementKey.localeCompare(b.requirementKey)
        : a.severity === "ERROR"
          ? -1
          : 1,
    );
    return warnings;
  }
}
