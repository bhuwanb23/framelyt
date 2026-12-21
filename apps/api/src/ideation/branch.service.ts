import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  IDEATION_EVENT,
  type Concept,
  type ConceptVariant,
  type CreateBranchInput,
  type CreateVariantInput,
  type IdeaBranch,
  type UpdateBranchInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { IdeationService } from "./ideation.service.js";
import { toBranchDto, toConceptDto, toVariantDto } from "./ideation.mappers.js";

/** Prisma Json columns may hand back a parsed array or a JSON string; normalize both. */
function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: { action, entity, entityId, workspaceId, actorId, metadata: JSON.stringify(metadata) },
  });
}

/**
 * Stage 3.7.8: idea branching + concept variants (signature capability).
 * A branch is a named line of exploration under one idea; a variant is an
 * alternate positioning of one concept. Promoting a variant creates a real
 * concept (copy-forward) and stamps the variant — nothing is overwritten.
 */
@Injectable()
export class BranchService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(IdeationService) private readonly revisions: IdeationService,
  ) {}

  private async loadIdea(userId: string, ideaId: string, write: boolean) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    if (write) this.authz.assertRole(role, "member", "modify branches and variants");
    return { idea, project };
  }

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const concept = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!concept) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, concept.projectId);
    if (write) this.authz.assertRole(role, "member", "modify branches and variants");
    return { concept, project };
  }

  async createBranch(
    userId: string,
    ideaId: string,
    input: CreateBranchInput,
  ): Promise<IdeaBranch> {
    const { idea, project } = await this.loadIdea(userId, ideaId, true);
    const row = await prisma.ideaBranch.create({
      data: {
        ideaId: idea.id,
        title: input.title,
        summary: input.summary,
        createdById: userId,
      },
    });
    await writeAudit(userId, "branch.created", "idea_branch", row.id, project.workspaceId, {
      title: row.title,
      ideaId: idea.id,
    });
    return toBranchDto(row as never);
  }

  async listBranches(userId: string, ideaId: string): Promise<IdeaBranch[]> {
    const { idea } = await this.loadIdea(userId, ideaId, false);
    const rows = await prisma.ideaBranch.findMany({
      where: { ideaId: idea.id },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toBranchDto(r as never));
  }

  async updateBranch(
    userId: string,
    branchId: string,
    input: UpdateBranchInput,
  ): Promise<IdeaBranch> {
    const branch = await prisma.ideaBranch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException("Branch not found");
    const { project } = await this.loadIdea(userId, branch.ideaId, true);
    const row = await prisma.ideaBranch.update({
      where: { id: branch.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    await writeAudit(userId, "branch.updated", "idea_branch", row.id, project.workspaceId, {
      status: row.status,
    });
    return toBranchDto(row as never);
  }

  async createVariant(
    userId: string,
    conceptId: string,
    input: CreateVariantInput,
  ): Promise<ConceptVariant> {
    const { concept, project } = await this.loadConcept(userId, conceptId, true);
    const row = await prisma.conceptVariant.create({
      data: {
        conceptId: concept.id,
        title: input.title,
        positioning: input.positioning,
        description: input.description,
        createdById: userId,
      },
    });
    await writeAudit(userId, "variant.created", "concept_variant", row.id, project.workspaceId, {
      title: row.title,
      conceptId: concept.id,
    });
    return toVariantDto(row as never);
  }

  async listVariants(userId: string, conceptId: string): Promise<ConceptVariant[]> {
    const { concept } = await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.conceptVariant.findMany({
      where: { conceptId: concept.id },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toVariantDto(r as never));
  }

  /** Promote: create a new concept from the variant (in the parent concept's branch), stamp variant PROMOTED. */
  async promoteVariant(userId: string, variantId: string): Promise<Concept> {
    const variant = await prisma.conceptVariant.findUnique({ where: { id: variantId } });
    if (!variant) throw new NotFoundException("Variant not found");
    if (variant.status === "PROMOTED") {
      throw new BadRequestException("Variant was already promoted");
    }
    const { concept, project } = await this.loadConcept(userId, variant.conceptId, true);
    const created = await prisma.concept.create({
      data: {
        ideaId: concept.ideaId,
        projectId: concept.projectId,
        branchId: concept.branchId,
        title: variant.title,
        problem: concept.problem,
        targetUsers: concept.targetUsers,
        solution: variant.description,
        valueProposition: concept.valueProposition,
        capabilities: JSON.stringify(asArray(concept.capabilities)),
        differentiation: variant.positioning || concept.differentiation,
        evidence: JSON.stringify([]),
        risks: JSON.stringify(asArray(concept.risks)),
        openQuestions: JSON.stringify(asArray(concept.openQuestions)),
        createdById: userId,
      },
    });
    await prisma.conceptVariant.update({
      where: { id: variant.id },
      data: { status: "PROMOTED", promotedConceptId: created.id },
    });
    await writeAudit(
      userId,
      IDEATION_EVENT.conceptGenerated,
      "concept",
      created.id,
      project.workspaceId,
      {
        title: created.title,
        source: "variant-promote",
        variantId: variant.id,
      },
    );
    const dto = toConceptDto(created as never);
    await this.revisions.recordRevision(
      "CONCEPT",
      created.id,
      created.ideaId,
      created.version,
      dto,
      userId,
    );
    return dto;
  }
}
