import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  IDEA_STATUS_TRANSITIONS,
  IDEATION_EVENT,
  type CreateIdeaInput,
  type Idea,
  type IdeaDetail,
  type UpdateIdeaInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { toBranchDto, toConceptDto, toIdeaDto } from "./ideation.mappers.js";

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
 * Stage 3.7.1/3.7.4: idea persistence. The studio helps users decide better;
 * nothing here auto-declares an idea good or bad. Optimistic `version`
 * guards every update; status moves follow IDEA_STATUS_TRANSITIONS.
 */
@Injectable()
export class IdeationService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  /** 3.7.17: immutable revision snapshot (full DTO JSON at this version). */
  async recordRevision(
    subjectKind: "IDEA" | "CONCEPT",
    subjectId: string,
    ideaId: string | null,
    version: number,
    snapshot: unknown,
    actorId: string,
  ): Promise<void> {
    await prisma.ideationRevision.create({
      data: {
        subjectKind,
        subjectId,
        ideaId,
        version,
        snapshot: JSON.stringify(snapshot),
        createdById: actorId,
      },
    });
  }

  private async loadIdeaForRead(userId: string, ideaId: string) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    if (project.workspaceId !== idea.workspaceId) throw new NotFoundException("Idea not found");
    return { idea, role, project };
  }

  private async loadIdeaForWrite(userId: string, ideaId: string) {
    const loaded = await this.loadIdeaForRead(userId, ideaId);
    this.authz.assertRole(loaded.role, "member", "modify ideas");
    return loaded;
  }

  async createIdea(userId: string, projectId: string, input: CreateIdeaInput): Promise<Idea> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create ideas");
    const row = await prisma.idea.create({
      data: {
        projectId: project.id,
        workspaceId: project.workspaceId,
        title: input.title,
        rawDescription: input.rawDescription,
        problemArea: input.problemArea ?? null,
        targetAudience: input.targetAudience ?? null,
        constraints: JSON.stringify(input.constraints),
        clarifications: JSON.stringify([]),
        createdById: userId,
      },
    });
    await writeAudit(userId, IDEATION_EVENT.ideaCreated, "idea", row.id, project.workspaceId, {
      title: row.title,
    });
    const dto = toIdeaDto(row as never) as Idea;
    await this.recordRevision("IDEA", row.id, row.id, row.version, dto, userId);
    return dto;
  }

  async listIdeas(userId: string, projectId: string): Promise<Idea[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.idea.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
    return rows.map((r) => toIdeaDto(r as never)) as Idea[];
  }

  async getIdeaDetail(userId: string, ideaId: string): Promise<IdeaDetail> {
    const { idea } = await this.loadIdeaForRead(userId, ideaId);
    const [concepts, branches] = await Promise.all([
      prisma.concept.findMany({ where: { ideaId: idea.id }, orderBy: { createdAt: "asc" } }),
      prisma.ideaBranch.findMany({ where: { ideaId: idea.id }, orderBy: { createdAt: "asc" } }),
    ]);
    return {
      idea: toIdeaDto(idea as never) as Idea,
      concepts: concepts.map((c) => toConceptDto(c as never)),
      branches: branches.map((b) => toBranchDto(b as never)),
    };
  }

  async updateIdea(userId: string, ideaId: string, input: UpdateIdeaInput): Promise<Idea> {
    const { idea, project } = await this.loadIdeaForWrite(userId, ideaId);
    if (input.expectedVersion !== idea.version) {
      throw new ConflictException("Idea was changed by someone else; reload before saving");
    }
    if (input.status && input.status !== idea.status) {
      const allowed =
        IDEA_STATUS_TRANSITIONS[idea.status as keyof typeof IDEA_STATUS_TRANSITIONS] ?? [];
      if (!allowed.includes(input.status)) {
        throw new BadRequestException(`Idea cannot move from ${idea.status} to ${input.status}`);
      }
    }
    const row = await prisma.idea.update({
      where: { id: idea.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.rawDescription !== undefined ? { rawDescription: input.rawDescription } : {}),
        ...(input.problemArea !== undefined ? { problemArea: input.problemArea } : {}),
        ...(input.targetAudience !== undefined ? { targetAudience: input.targetAudience } : {}),
        ...(input.constraints !== undefined
          ? { constraints: JSON.stringify(input.constraints) }
          : {}),
        ...(input.clarifications !== undefined
          ? { clarifications: JSON.stringify(input.clarifications) }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        version: { increment: 1 },
      },
    });
    await writeAudit(userId, IDEATION_EVENT.ideaUpdated, "idea", row.id, project.workspaceId, {
      status: row.status,
    });
    const dto = toIdeaDto(row as never) as Idea;
    await this.recordRevision("IDEA", row.id, row.id, row.version, dto, userId);
    return dto;
  }
}
