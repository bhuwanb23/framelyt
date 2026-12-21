import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  IDEATION_EVENT,
  type Assumption,
  type BulkCreateAssumptionsInput,
  type BulkCreateExperimentsInput,
  type CreateAssumptionInput,
  type CreateExperimentInput,
  type CreateHypothesisInput,
  type Experiment,
  type Hypothesis,
  type UpdateAssumptionInput,
  type UpdateExperimentInput,
  type UpdateHypothesisInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  toAssumptionDto,
  toConceptDto,
  toExperimentDto,
  toHypothesisDto,
} from "./ideation.mappers.js";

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
 * Stage 3.7.12–3.7.13: assumptions, hypotheses, validation experiments.
 * Humans own every status transition and every learning note; AI surfaces
 * only propose (extraction/plan previews applied explicitly).
 */
@Injectable()
export class UncertaintyService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify concepts");
    return { row, project, concept: toConceptDto(row as never) };
  }

  private async loadIdea(userId: string, ideaId: string, write: boolean) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    if (write) this.authz.assertRole(role, "member", "modify concepts");
    return { idea, project };
  }

  // ── Assumptions ──────────────────────────────────────────────────────────

  async createAssumption(userId: string, input: CreateAssumptionInput): Promise<Assumption> {
    if (!input.conceptId && !input.ideaId) {
      throw new BadRequestException("Assumption needs a conceptId or ideaId");
    }
    let workspaceId = "";
    if (input.conceptId) {
      const loaded = await this.loadConcept(userId, input.conceptId, true);
      workspaceId = loaded.project.workspaceId;
    } else {
      const loaded = await this.loadIdea(userId, input.ideaId!, true);
      workspaceId = loaded.project.workspaceId;
    }
    const row = await prisma.assumption.create({
      data: {
        conceptId: input.conceptId ?? null,
        ideaId: input.ideaId ?? null,
        statement: input.statement,
        category: input.category ?? null,
      },
    });
    await writeAudit(userId, "assumption.created", "assumption", row.id, workspaceId, {
      conceptId: row.conceptId,
      ideaId: row.ideaId,
    });
    return toAssumptionDto(row as never);
  }

  async bulkCreateAssumptions(
    userId: string,
    conceptId: string,
    input: BulkCreateAssumptionsInput,
  ): Promise<Assumption[]> {
    const { project } = await this.loadConcept(userId, conceptId, true);
    const created: Assumption[] = [];
    for (const item of input.items) {
      const row = await prisma.assumption.create({
        data: {
          conceptId,
          statement: item.statement,
          category: item.category || null,
        },
      });
      created.push(toAssumptionDto(row as never));
      await writeAudit(userId, "assumption.created", "assumption", row.id, project.workspaceId, {
        conceptId,
        source: "bulk",
      });
    }
    return created;
  }

  async listAssumptionsForConcept(userId: string, conceptId: string): Promise<Assumption[]> {
    await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.assumption.findMany({
      where: { conceptId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toAssumptionDto(r as never));
  }

  async listAssumptionsForIdea(userId: string, ideaId: string): Promise<Assumption[]> {
    await this.loadIdea(userId, ideaId, false);
    const rows = await prisma.assumption.findMany({
      where: { ideaId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toAssumptionDto(r as never));
  }

  async updateAssumption(
    userId: string,
    assumptionId: string,
    input: UpdateAssumptionInput,
  ): Promise<Assumption> {
    const row = await prisma.assumption.findUnique({ where: { id: assumptionId } });
    if (!row) throw new NotFoundException("Assumption not found");
    if (input.expectedVersion !== row.version) {
      throw new ConflictException("Assumption was changed by someone else; reload before saving");
    }
    if (row.conceptId) await this.loadConcept(userId, row.conceptId, true);
    else if (row.ideaId) await this.loadIdea(userId, row.ideaId, true);
    const updated = await prisma.assumption.update({
      where: { id: row.id },
      data: {
        ...(input.statement !== undefined ? { statement: input.statement } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        version: { increment: 1 },
      },
    });
    return toAssumptionDto(updated as never);
  }

  // ── Hypotheses ───────────────────────────────────────────────────────────

  async createHypothesis(
    userId: string,
    conceptId: string,
    input: CreateHypothesisInput,
  ): Promise<Hypothesis> {
    const { project } = await this.loadConcept(userId, conceptId, true);
    const row = await prisma.hypothesis.create({
      data: {
        conceptId,
        statement: input.statement,
        successMetric: input.successMetric ?? null,
      },
    });
    await writeAudit(
      userId,
      IDEATION_EVENT.hypothesisCreated,
      "hypothesis",
      row.id,
      project.workspaceId,
      {
        conceptId,
      },
    );
    return toHypothesisDto(row as never);
  }

  async listHypotheses(userId: string, conceptId: string): Promise<Hypothesis[]> {
    await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.hypothesis.findMany({
      where: { conceptId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toHypothesisDto(r as never));
  }

  async updateHypothesis(
    userId: string,
    hypothesisId: string,
    input: UpdateHypothesisInput,
  ): Promise<Hypothesis> {
    const row = await prisma.hypothesis.findUnique({ where: { id: hypothesisId } });
    if (!row) throw new NotFoundException("Hypothesis not found");
    if (input.expectedVersion !== row.version) {
      throw new ConflictException("Hypothesis was changed by someone else; reload before saving");
    }
    await this.loadConcept(userId, row.conceptId, true);
    const updated = await prisma.hypothesis.update({
      where: { id: row.id },
      data: {
        ...(input.statement !== undefined ? { statement: input.statement } : {}),
        ...(input.successMetric !== undefined ? { successMetric: input.successMetric } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        version: { increment: 1 },
      },
    });
    return toHypothesisDto(updated as never);
  }

  // ── Experiments ──────────────────────────────────────────────────────────

  private async assertHypothesisBelongs(conceptId: string, hypothesisId?: string): Promise<void> {
    if (!hypothesisId) return;
    const hypothesis = await prisma.hypothesis.findUnique({ where: { id: hypothesisId } });
    if (!hypothesis || hypothesis.conceptId !== conceptId) {
      throw new BadRequestException("Hypothesis does not belong to this concept");
    }
  }

  async createExperiment(
    userId: string,
    conceptId: string,
    input: CreateExperimentInput,
  ): Promise<Experiment> {
    const { project } = await this.loadConcept(userId, conceptId, true);
    await this.assertHypothesisBelongs(conceptId, input.hypothesisId);
    const row = await prisma.experiment.create({
      data: {
        conceptId,
        hypothesisId: input.hypothesisId ?? null,
        title: input.title,
        method: input.method,
        successMetric: input.successMetric,
        effort: input.effort,
        risk: input.risk,
      },
    });
    await writeAudit(
      userId,
      IDEATION_EVENT.experimentProposed,
      "experiment",
      row.id,
      project.workspaceId,
      {
        conceptId,
        hypothesisId: row.hypothesisId,
      },
    );
    return toExperimentDto(row as never);
  }

  async bulkCreateExperiments(
    userId: string,
    conceptId: string,
    input: BulkCreateExperimentsInput,
  ): Promise<Experiment[]> {
    const { project } = await this.loadConcept(userId, conceptId, true);
    await this.assertHypothesisBelongs(conceptId, input.hypothesisId);
    const created: Experiment[] = [];
    for (const item of input.items) {
      const row = await prisma.experiment.create({
        data: {
          conceptId,
          hypothesisId: input.hypothesisId ?? null,
          title: item.title,
          method: item.method,
          successMetric: item.successMetric,
          effort: item.effort,
          risk: item.risk,
        },
      });
      created.push(toExperimentDto(row as never));
      await writeAudit(
        userId,
        IDEATION_EVENT.experimentProposed,
        "experiment",
        row.id,
        project.workspaceId,
        {
          conceptId,
          source: "bulk",
        },
      );
    }
    return created;
  }

  async listExperiments(userId: string, conceptId: string): Promise<Experiment[]> {
    await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.experiment.findMany({
      where: { conceptId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => toExperimentDto(r as never));
  }

  async updateExperiment(
    userId: string,
    experimentId: string,
    input: UpdateExperimentInput,
  ): Promise<Experiment> {
    const row = await prisma.experiment.findUnique({ where: { id: experimentId } });
    if (!row) throw new NotFoundException("Experiment not found");
    if (input.expectedVersion !== row.version) {
      throw new ConflictException("Experiment was changed by someone else; reload before saving");
    }
    await this.loadConcept(userId, row.conceptId, true);
    const updated = await prisma.experiment.update({
      where: { id: row.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.method !== undefined ? { method: input.method } : {}),
        ...(input.successMetric !== undefined ? { successMetric: input.successMetric } : {}),
        ...(input.effort !== undefined ? { effort: input.effort } : {}),
        ...(input.risk !== undefined ? { risk: input.risk } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.learning !== undefined ? { learning: input.learning } : {}),
        version: { increment: 1 },
      },
    });
    return toExperimentDto(updated as never);
  }
}
