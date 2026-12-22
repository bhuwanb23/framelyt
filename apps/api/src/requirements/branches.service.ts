import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  AddRequirementBranchItemInput,
  CreateRequirementBranchInput,
  MergeRequirementBranchInput,
  MergeRequirementBranchResult,
  RequirementBranchCompare,
  RequirementBranchDetail,
  RequirementBranchItemDto,
  RequirementBranchSummary,
  RequirementDto,
  UpdateRequirementInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { parsePayload } from "./requirements.mappers.js";
import { RequirementsService } from "./requirements.service.js";

type BranchRow = {
  id: string;
  projectId: string;
  workspaceId: string;
  name: string;
  description: string;
  status: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  _count?: { items: number };
};

const SCOPES = ["IN_SCOPE", "OUT_OF_SCOPE", "CANDIDATE", "DEFERRED", "UNDER_REVIEW"] as const;
const PRIORITIES = ["MUST", "SHOULD", "COULD", "WONT"] as const;

function toSummary(row: BranchRow): RequirementBranchSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    status: (row.status as RequirementBranchSummary["status"]) ?? "ACTIVE",
    itemCount: row._count?.items ?? 0,
    createdBy: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface CanonicalRef {
  key: string;
  title: string;
  scope: string | null;
  priority: string | null;
  exists: boolean;
}

/**
 * Stage 3.8.20 requirement branches: named alternative scope sets over the
 * canonical requirements (items reference requirement ids with optional
 * scope/priority overrides — no copies, no second version system, mirroring
 * the IdeaBranch pattern). Compare is read-only; merge applies selected
 * overrides through the normal versioned update path.
 */
@Injectable()
export class BranchesService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  private async loadBranch(userId: string, branchId: string) {
    const branch = await prisma.requirementBranch.findUnique({
      where: { id: branchId },
      include: { _count: { select: { items: true } } },
    });
    if (!branch) throw new NotFoundException("Branch not found");
    const { role } = await this.authz.assertProjectAccess(userId, branch.projectId);
    return { branch, role };
  }

  private async assertMember(userId: string, projectId: string): Promise<void> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "modify requirement branches");
  }

  private async canonicalRefs(ids: string[]): Promise<Map<string, CanonicalRef>> {
    const map = new Map<string, CanonicalRef>();
    if (ids.length === 0) return map;
    const rows = await prisma.productEntity.findMany({
      where: { id: { in: ids } },
      take: 2000,
    });
    for (const row of rows) {
      const payload = parsePayload(row.payloadJson);
      const scope =
        typeof payload.scope === "string" && (SCOPES as readonly string[]).includes(payload.scope)
          ? payload.scope
          : null;
      const priority =
        typeof payload.priority === "string" &&
        (PRIORITIES as readonly string[]).includes(payload.priority)
          ? payload.priority
          : null;
      map.set(row.id, {
        key: typeof payload.key === "string" ? payload.key : "REQ-?",
        title: row.title,
        scope,
        priority,
        exists: true,
      });
    }
    return map;
  }

  private itemDto(
    item: {
      id: string;
      branchId: string;
      requirementId: string;
      scopeOverride: string | null;
      priorityOverride: string | null;
      note: string | null;
    },
    canonical: Map<string, CanonicalRef>,
  ): RequirementBranchItemDto {
    const ref = canonical.get(item.requirementId);
    return {
      id: item.id,
      branchId: item.branchId,
      requirementId: item.requirementId,
      reqKey: ref?.key ?? "REQ-?",
      title: ref?.title ?? "(missing requirement)",
      scopeOverride: (item.scopeOverride as RequirementBranchItemDto["scopeOverride"]) ?? null,
      priorityOverride:
        (item.priorityOverride as RequirementBranchItemDto["priorityOverride"]) ?? null,
      note: item.note,
      canonicalScope: (ref?.scope as RequirementBranchItemDto["canonicalScope"]) ?? null,
      canonicalPriority: (ref?.priority as RequirementBranchItemDto["canonicalPriority"]) ?? null,
      hasOverride: item.scopeOverride !== null || item.priorityOverride !== null,
    };
  }

  async createBranch(
    userId: string,
    projectId: string,
    input: CreateRequirementBranchInput,
  ): Promise<RequirementBranchSummary> {
    await this.assertMember(userId, projectId);
    const project = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: { workspaceId: true },
    });
    const row = await prisma.requirementBranch.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        name: input.name,
        description: input.description ?? "",
        createdById: userId,
      },
      include: { _count: { select: { items: true } } },
    });
    return toSummary(row);
  }

  async listBranches(userId: string, projectId: string): Promise<RequirementBranchSummary[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.requirementBranch.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { items: true } } },
      take: 100,
    });
    return rows.map(toSummary);
  }

  async getBranch(userId: string, branchId: string): Promise<RequirementBranchDetail> {
    const { branch } = await this.loadBranch(userId, branchId);
    const items = await prisma.requirementBranchItem.findMany({
      where: { branchId },
      orderBy: { createdAt: "asc" },
      take: 2000,
    });
    const canonical = await this.canonicalRefs(items.map((i) => i.requirementId));
    return {
      ...toSummary(branch),
      items: items.map((i) => this.itemDto(i, canonical)),
    };
  }

  async addItem(
    userId: string,
    branchId: string,
    input: AddRequirementBranchItemInput,
  ): Promise<RequirementBranchItemDto> {
    const { branch, role } = await this.loadBranch(userId, branchId);
    this.authz.assertRole(role, "member", "modify requirement branches");
    const target = await prisma.productEntity.findUnique({
      where: { id: input.requirementId },
    });
    if (!target || target.type !== "REQUIREMENT" || target.projectId !== branch.projectId) {
      throw new NotFoundException("Requirement not found in this project");
    }
    try {
      const item = await prisma.requirementBranchItem.create({
        data: {
          branchId,
          requirementId: input.requirementId,
          scopeOverride: input.scopeOverride ?? null,
          priorityOverride: input.priorityOverride ?? null,
          note: input.note ?? null,
          createdById: userId,
        },
      });
      const canonical = await this.canonicalRefs([item.requirementId]);
      return this.itemDto(item, canonical);
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        throw new ConflictException("Requirement is already in this branch");
      }
      throw e;
    }
  }

  async removeItem(userId: string, branchId: string, itemId: string): Promise<void> {
    const { role } = await this.loadBranch(userId, branchId);
    this.authz.assertRole(role, "member", "modify requirement branches");
    const item = await prisma.requirementBranchItem.findUnique({ where: { id: itemId } });
    if (!item || item.branchId !== branchId) {
      throw new NotFoundException("Branch item not found");
    }
    await prisma.requirementBranchItem.delete({ where: { id: itemId } });
  }

  private effective(
    item: { requirementId: string; scopeOverride: string | null; priorityOverride: string | null },
    canonical: Map<string, CanonicalRef>,
  ): { scope: string | null; priority: string | null } {
    const ref = canonical.get(item.requirementId);
    return {
      scope: item.scopeOverride ?? ref?.scope ?? null,
      priority: item.priorityOverride ?? ref?.priority ?? null,
    };
  }

  async compare(
    userId: string,
    branchId: string,
    againstBranchId: string | null,
  ): Promise<RequirementBranchCompare> {
    const { branch } = await this.loadBranch(userId, branchId);
    const items = await prisma.requirementBranchItem.findMany({
      where: { branchId },
      take: 2000,
    });
    const canonical = await this.canonicalRefs(items.map((i) => i.requirementId));
    const mine = new Map(items.map((i) => [i.requirementId, i]));

    if (!againstBranchId) {
      const differing: RequirementBranchCompare["differing"] = [];
      const onlyInBranch: RequirementBranchCompare["onlyInBranch"] = [];
      for (const item of items) {
        const ref = canonical.get(item.requirementId);
        const eff = this.effective(item, canonical);
        if (!ref) {
          onlyInBranch.push({ key: "REQ-?", title: "(missing requirement)" });
          continue;
        }
        if (eff.scope !== ref.scope || eff.priority !== ref.priority) {
          differing.push({
            key: ref.key,
            title: ref.title,
            branchScope: eff.scope as RequirementBranchCompare["differing"][number]["branchScope"],
            branchPriority:
              eff.priority as RequirementBranchCompare["differing"][number]["branchPriority"],
            againstScope:
              ref.scope as RequirementBranchCompare["differing"][number]["againstScope"],
            againstPriority:
              ref.priority as RequirementBranchCompare["differing"][number]["againstPriority"],
          });
        }
      }
      return {
        branchId,
        branchName: branch.name,
        againstBranchId: null,
        againstName: "Canonical (current)",
        onlyInBranch,
        onlyInAgainst: [],
        differing,
      };
    }

    const { branch: against } = await this.loadBranch(userId, againstBranchId);
    if (against.projectId !== branch.projectId) {
      throw new NotFoundException("Comparison branch not found in this project");
    }
    const againstItems = await prisma.requirementBranchItem.findMany({
      where: { branchId: againstBranchId },
      take: 2000,
    });
    const allIds = [...new Set([...items, ...againstItems].map((i) => i.requirementId))];
    const refs = await this.canonicalRefs(allIds);
    const theirs = new Map(againstItems.map((i) => [i.requirementId, i]));
    const label = (id: string) => ({
      key: refs.get(id)?.key ?? "REQ-?",
      title: refs.get(id)?.title ?? "(missing requirement)",
    });
    const onlyInBranch = items
      .filter((i) => !theirs.has(i.requirementId))
      .map((i) => label(i.requirementId));
    const onlyInAgainst = againstItems
      .filter((i) => !mine.has(i.requirementId))
      .map((i) => label(i.requirementId));
    const differing: RequirementBranchCompare["differing"] = [];
    for (const item of items) {
      const other = theirs.get(item.requirementId);
      if (!other) continue;
      const a = this.effective(item, refs);
      const b = this.effective(other, refs);
      if (a.scope !== b.scope || a.priority !== b.priority) {
        differing.push({
          ...label(item.requirementId),
          branchScope: a.scope as RequirementBranchCompare["differing"][number]["branchScope"],
          branchPriority:
            a.priority as RequirementBranchCompare["differing"][number]["branchPriority"],
          againstScope: b.scope as RequirementBranchCompare["differing"][number]["againstScope"],
          againstPriority:
            b.priority as RequirementBranchCompare["differing"][number]["againstPriority"],
        });
      }
    }
    return {
      branchId,
      branchName: branch.name,
      againstBranchId,
      againstName: against.name,
      onlyInBranch,
      onlyInAgainst,
      differing,
    };
  }

  async merge(
    userId: string,
    branchId: string,
    input: MergeRequirementBranchInput,
  ): Promise<MergeRequirementBranchResult> {
    const { branch, role } = await this.loadBranch(userId, branchId);
    this.authz.assertRole(role, "member", "merge requirement branches");
    const updated: RequirementDto[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const itemId of input.itemIds) {
      const item = await prisma.requirementBranchItem.findUnique({ where: { id: itemId } });
      if (!item || item.branchId !== branchId) {
        skipped.push({ id: itemId, reason: "Item not in this branch" });
        continue;
      }
      try {
        const current = await this.requirements.getRequirement(userId, item.requirementId);
        const dto = await this.requirements.updateRequirement(userId, item.requirementId, {
          ...(item.scopeOverride
            ? { scope: item.scopeOverride as NonNullable<UpdateRequirementInput["scope"]> }
            : {}),
          ...(item.priorityOverride
            ? { priority: item.priorityOverride as NonNullable<UpdateRequirementInput["priority"]> }
            : {}),
          expectedVersion: current.version,
          changeReason: `Branch merge: ${branch.name}`,
        });
        updated.push(dto);
      } catch (e) {
        skipped.push({
          id: itemId,
          reason: e instanceof Error ? e.message : "Merge failed for this item",
        });
      }
    }
    const merged = await prisma.requirementBranch.update({
      where: { id: branchId },
      data: { status: "MERGED" },
      include: { _count: { select: { items: true } } },
    });
    await prisma.auditEvent.create({
      data: {
        action: "requirement.branch_merged",
        entity: "requirement",
        entityId: branchId,
        workspaceId: branch.workspaceId,
        actorId: userId,
        metadata: JSON.stringify({ updated: updated.length, skipped: skipped.length }),
      },
    });
    return { updated, skipped, branch: toSummary(merged) };
  }
}
