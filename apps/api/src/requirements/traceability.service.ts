import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  AttachRequirementEvidenceInput,
  RequirementEvidenceItem,
  TraceabilityRow,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsService } from "./requirements.service.js";

function toEvidenceDto(row: {
  id: string;
  entityId: string;
  sourceId: string | null;
  sourceLocation: string;
  excerpt: string | null;
  verificationStatus: string;
  createdBy: string;
  createdAt: Date;
}): RequirementEvidenceItem {
  return {
    id: row.id,
    requirementId: row.entityId,
    sourceId: row.sourceId,
    sourceLocation: row.sourceLocation,
    excerpt: row.excerpt,
    verificationStatus:
      row.verificationStatus === "SUPPORTED" ||
      row.verificationStatus === "CONTRADICTED" ||
      row.verificationStatus === "STALE"
        ? row.verificationStatus
        : "UNVERIFIED",
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Stage 3.8.12 evidence & traceability. Evidence rows are the existing
 * Product Brain SourceReference records; the matrix derives link counts
 * from SourceReference + Relationship rows — missing links are reported,
 * never fabricated.
 */
@Injectable()
export class TraceabilityService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  async attachEvidence(
    userId: string,
    entityId: string,
    input: AttachRequirementEvidenceInput,
  ): Promise<RequirementEvidenceItem> {
    const req = await this.requirements.getRequirement(userId, entityId);
    const { role } = await this.authz.assertProjectAccess(userId, req.projectId);
    this.authz.assertRole(role, "member", "attach evidence to requirements");
    if (req.entityStatus === "ARCHIVED") {
      throw new ConflictException(
        "This requirement is archived. Restore it before adding evidence.",
      );
    }
    const verificationStatus = input.verificationStatus ?? "UNVERIFIED";
    if (verificationStatus === "SUPPORTED" && !(input.excerpt ?? "").trim()) {
      throw new BadRequestException("SUPPORTED requires an evidence excerpt.");
    }
    let sourceId: string | null = null;
    if (input.sourceId) {
      const source = await prisma.productEntity.findUnique({ where: { id: input.sourceId } });
      if (!source || source.type !== "SOURCE" || source.projectId !== req.projectId) {
        throw new NotFoundException("Source entity not found in this project");
      }
      sourceId = source.id;
    }
    const row = await prisma.sourceReference.create({
      data: {
        entityId,
        sourceId,
        sourceLocation: input.sourceLocation,
        excerpt: input.excerpt ?? null,
        verificationStatus,
        createdBy: userId,
      },
    });
    return toEvidenceDto(row);
  }

  async listEvidence(userId: string, entityId: string): Promise<RequirementEvidenceItem[]> {
    await this.requirements.getRequirement(userId, entityId);
    const rows = await prisma.sourceReference.findMany({
      where: { entityId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(toEvidenceDto);
  }

  async removeEvidence(
    userId: string,
    entityId: string,
    refId: string,
  ): Promise<RequirementEvidenceItem> {
    const req = await this.requirements.getRequirement(userId, entityId);
    const { role } = await this.authz.assertProjectAccess(userId, req.projectId);
    this.authz.assertRole(role, "member", "attach evidence to requirements");
    const row = await prisma.sourceReference.findUnique({ where: { id: refId } });
    if (!row || row.entityId !== entityId) {
      throw new NotFoundException("Evidence reference not found");
    }
    const deleted = await prisma.sourceReference.delete({ where: { id: refId } });
    return toEvidenceDto(deleted);
  }

  async getTraceabilityMatrix(userId: string, projectId: string): Promise<TraceabilityRow[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const reqs = await this.requirements.listRequirements(userId, projectId, {});
    const reqIds = reqs.map((r) => r.id);
    const [evidenceGroups, relationships] = await Promise.all([
      prisma.sourceReference.groupBy({
        by: ["entityId"],
        where: { entityId: { in: reqIds } },
        _count: { _all: true },
      }),
      prisma.relationship.findMany({
        where: { OR: [{ sourceId: { in: reqIds } }, { targetId: { in: reqIds } }] },
        select: { sourceId: true, targetId: true },
      }),
    ]);
    const evidenceCount = new Map(evidenceGroups.map((g) => [g.entityId, g._count._all]));
    const counterpartIds = [...new Set(relationships.flatMap((r) => [r.sourceId, r.targetId]))];
    const counterparts = await prisma.productEntity.findMany({
      where: { id: { in: counterpartIds } },
      select: { id: true, type: true },
    });
    const typeById = new Map(counterparts.map((c) => [c.id, c.type]));
    const decisionLinks = new Map<string, number>();
    const taskLinks = new Map<string, number>();
    const bump = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1);
    for (const rel of relationships) {
      const sourceType = typeById.get(rel.sourceId);
      const targetType = typeById.get(rel.targetId);
      if (targetType === "DECISION" && reqIds.includes(rel.sourceId))
        bump(decisionLinks, rel.sourceId);
      if (sourceType === "DECISION" && reqIds.includes(rel.targetId))
        bump(decisionLinks, rel.targetId);
      if (targetType === "TASK" && reqIds.includes(rel.sourceId)) bump(taskLinks, rel.sourceId);
      if (sourceType === "TASK" && reqIds.includes(rel.targetId)) bump(taskLinks, rel.targetId);
    }
    return reqs.map((r) => {
      const missingLinks: TraceabilityRow["missingLinks"] = [];
      const evidence = evidenceCount.get(r.id) ?? 0;
      if (evidence === 0) missingLinks.push("EVIDENCE");
      if (r.acceptanceCriteria.length === 0 && !r.criteriaException) missingLinks.push("CRITERIA");
      if (!r.verificationMethod) missingLinks.push("VERIFICATION_METHOD");
      const allMet =
        r.acceptanceCriteria.length > 0 && r.acceptanceCriteria.every((c) => c.status === "MET");
      return {
        requirementId: r.id,
        key: r.key,
        title: r.title,
        lifecycle: r.lifecycle,
        evidenceCount: evidence,
        decisionLinks: decisionLinks.get(r.id) ?? 0,
        taskLinks: taskLinks.get(r.id) ?? 0,
        hasCriteria: r.acceptanceCriteria.length > 0,
        verification: allMet
          ? "VERIFIED"
          : r.criteriaException
            ? "EXCEPTED"
            : r.acceptanceCriteria.length > 0
              ? "PENDING"
              : "MISSING",
        missingLinks,
      };
    });
  }
}
