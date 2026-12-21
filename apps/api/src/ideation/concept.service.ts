import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  CONCEPT_STATUS_TRANSITIONS,
  IDEATION_EVENT,
  type BulkCreateConceptsInput,
  type Concept,
  type ConceptDraft,
  type CreateConceptInput,
  type UpdateConceptInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { IdeationService } from "./ideation.service.js";
import { toConceptDto } from "./ideation.mappers.js";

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

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Stage 3.7.7: structured concept development. Concepts are human-owned
 * records: AI brainstorm/explore output lands here only through an explicit
 * create (single or bulk), edits are version-checked, and status moves
 * follow CONCEPT_STATUS_TRANSITIONS.
 */
@Injectable()
export class ConceptService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(IdeationService) private readonly revisions: IdeationService,
  ) {}

  private async loadConceptForRead(userId: string, conceptId: string) {
    const concept = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!concept) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, concept.projectId);
    return { concept, role, project };
  }

  private async loadConceptForWrite(userId: string, conceptId: string) {
    const loaded = await this.loadConceptForRead(userId, conceptId);
    this.authz.assertRole(loaded.role, "member", "modify concepts");
    return loaded;
  }

  private async loadIdeaForWrite(userId: string, ideaId: string) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    this.authz.assertRole(role, "member", "modify concepts");
    return { idea, project };
  }

  private async assertBranchBelongs(ideaId: string, branchId?: string): Promise<void> {
    if (!branchId) return;
    const branch = await prisma.ideaBranch.findUnique({ where: { id: branchId } });
    if (!branch || branch.ideaId !== ideaId) {
      throw new BadRequestException("Branch does not belong to this idea");
    }
  }

  private draftData(draft: ConceptDraft) {
    return {
      title: draft.title,
      problem: draft.problem,
      targetUsers: draft.targetUsers,
      solution: draft.solution,
      valueProposition: draft.valueProposition,
      capabilities: JSON.stringify(draft.capabilities),
      differentiation: draft.differentiation,
      risks: JSON.stringify(draft.risks),
      openQuestions: JSON.stringify(draft.openQuestions),
    };
  }

  async createConcept(userId: string, ideaId: string, input: CreateConceptInput): Promise<Concept> {
    const { idea, project } = await this.loadIdeaForWrite(userId, ideaId);
    await this.assertBranchBelongs(idea.id, input.branchId);
    const existing = await prisma.concept.findMany({
      where: { ideaId: idea.id },
      select: { title: true },
    });
    if (existing.some((c) => normalizeTitle(c.title) === normalizeTitle(input.draft.title))) {
      throw new ConflictException("A concept with this title already exists for the idea");
    }
    const row = await prisma.concept.create({
      data: {
        ideaId: idea.id,
        projectId: idea.projectId,
        branchId: input.branchId ?? null,
        ...this.draftData(input.draft),
        createdById: userId,
      },
    });
    await writeAudit(
      userId,
      IDEATION_EVENT.conceptGenerated,
      "concept",
      row.id,
      project.workspaceId,
      {
        title: row.title,
        source: "manual",
      },
    );
    const dto = toConceptDto(row as never);
    await this.revisions.recordRevision("CONCEPT", row.id, row.ideaId, row.version, dto, userId);
    return dto;
  }

  /** Bulk apply (3.7.6): dedupes against existing titles and within the batch; returns created + skipped titles. */
  async bulkCreateConcepts(
    userId: string,
    ideaId: string,
    input: BulkCreateConceptsInput,
  ): Promise<{ created: Concept[]; skippedTitles: string[] }> {
    const { idea, project } = await this.loadIdeaForWrite(userId, ideaId);
    await this.assertBranchBelongs(idea.id, input.branchId);
    const existing = await prisma.concept.findMany({
      where: { ideaId: idea.id },
      select: { title: true },
    });
    const taken = new Set(existing.map((c) => normalizeTitle(c.title)));
    const created: Concept[] = [];
    const skippedTitles: string[] = [];
    for (const draft of input.drafts) {
      const key = normalizeTitle(draft.title);
      if (taken.has(key)) {
        skippedTitles.push(draft.title);
        continue;
      }
      taken.add(key);
      const row = await prisma.concept.create({
        data: {
          ideaId: idea.id,
          projectId: idea.projectId,
          branchId: input.branchId ?? null,
          ...this.draftData(draft),
          createdById: userId,
        },
      });
      const dto = toConceptDto(row as never);
      created.push(dto);
      await this.revisions.recordRevision("CONCEPT", row.id, row.ideaId, row.version, dto, userId);
      await writeAudit(
        userId,
        IDEATION_EVENT.conceptGenerated,
        "concept",
        row.id,
        project.workspaceId,
        {
          title: row.title,
          source: "bulk",
        },
      );
    }
    return { created, skippedTitles };
  }

  async listConcepts(userId: string, ideaId: string): Promise<Concept[]> {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    await this.authz.assertProjectAccess(userId, idea.projectId);
    const rows = await prisma.concept.findMany({
      where: { ideaId: idea.id },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toConceptDto(r as never));
  }

  async getConcept(userId: string, conceptId: string): Promise<Concept> {
    const { concept } = await this.loadConceptForRead(userId, conceptId);
    return toConceptDto(concept as never);
  }

  async updateConcept(
    userId: string,
    conceptId: string,
    input: UpdateConceptInput,
  ): Promise<Concept> {
    const { concept, project } = await this.loadConceptForWrite(userId, conceptId);
    if (input.expectedVersion !== concept.version) {
      throw new ConflictException("Concept was changed by someone else; reload before saving");
    }
    if (input.status && input.status !== concept.status) {
      const allowed =
        CONCEPT_STATUS_TRANSITIONS[concept.status as keyof typeof CONCEPT_STATUS_TRANSITIONS] ?? [];
      if (!allowed.includes(input.status)) {
        throw new BadRequestException(
          `Concept cannot move from ${concept.status} to ${input.status}`,
        );
      }
    }
    const row = await prisma.concept.update({
      where: { id: concept.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.problem !== undefined ? { problem: input.problem } : {}),
        ...(input.targetUsers !== undefined ? { targetUsers: input.targetUsers } : {}),
        ...(input.solution !== undefined ? { solution: input.solution } : {}),
        ...(input.valueProposition !== undefined
          ? { valueProposition: input.valueProposition }
          : {}),
        ...(input.capabilities !== undefined
          ? { capabilities: JSON.stringify(input.capabilities) }
          : {}),
        ...(input.differentiation !== undefined ? { differentiation: input.differentiation } : {}),
        ...(input.risks !== undefined ? { risks: JSON.stringify(input.risks) } : {}),
        ...(input.openQuestions !== undefined
          ? { openQuestions: JSON.stringify(input.openQuestions) }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        version: { increment: 1 },
      },
    });
    await writeAudit(userId, "concept.updated", "concept", row.id, project.workspaceId, {
      title: row.title,
      status: row.status,
    });
    const dto = toConceptDto(row as never);
    await this.revisions.recordRevision("CONCEPT", row.id, row.ideaId, row.version, dto, userId);
    return dto;
  }
}
