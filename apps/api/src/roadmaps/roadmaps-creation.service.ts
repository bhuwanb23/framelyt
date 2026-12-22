import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  roadmapTemplateDefinitionSchema,
  type ApplyRoadmapPreviewInput,
  type ApplyRoadmapTemplateInput,
  type CreateRoadmapFromRequirementsInput,
  type CreateRoadmapTemplateInput,
  type DuplicateRoadmapInput,
  type ImportRoadmapItemsInput,
  type RoadmapDto,
  type RoadmapItemDto,
  type RoadmapTemplateDefinition,
  type RoadmapTemplateDto,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { RequirementsService } from "../requirements/requirements.service.js";
import { BUILTIN_ROADMAP_TEMPLATES } from "./roadmaps-templates.js";
import { RoadmapsService } from "./roadmaps.service.js";

/**
 * Stage 3.9.4/3.9.5 creation paths built on RoadmapsService primitives:
 * template apply, create-from-approved-requirements, duplicate, import,
 * custom templates, and AI preview apply. Member role on all writes
 * (enforced inside RoadmapsService); custom-template reads follow the
 * same project-access rule.
 */
@Injectable()
export class RoadmapsCreationService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(RoadmapsService) private readonly roadmaps: RoadmapsService,
    @Inject(RequirementsService) private readonly requirements: RequirementsService,
  ) {}

  private async applyDefinition(
    userId: string,
    projectId: string,
    title: string,
    description: string | undefined,
    definition: RoadmapTemplateDefinition,
    templateKey: string,
  ): Promise<RoadmapDto> {
    const roadmap = await this.roadmaps.createRoadmap(userId, projectId, {
      title,
      description,
      planningHorizon: definition.planningHorizon,
    });
    // Stamp the applied template key on the roadmap payload (best effort:
    // a fresh roadmap is at version 1, so the checked update cannot race).
    try {
      const row = await prisma.productEntity.findUnique({
        where: { id: roadmap.id },
        select: { payloadJson: true, version: true },
      });
      if (row) {
        const payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
        payload.templateKey = templateKey;
        await prisma.productEntity.update({
          where: { id: roadmap.id },
          data: { payloadJson: JSON.stringify(payload) },
        });
      }
    } catch {
      // Non-fatal provenance stamp.
    }
    const createdIds: string[] = [];
    for (const [index, item] of definition.items.entries()) {
      const parentId =
        item.parentIndex === undefined || item.parentIndex === null
          ? null
          : (createdIds[item.parentIndex] ?? null);
      if (item.parentIndex !== undefined && item.parentIndex !== null && !parentId) {
        throw new BadRequestException(
          `Template item "${item.title}" references missing parent index ${item.parentIndex}.`,
        );
      }
      const created = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: roadmap.id,
        title: item.title,
        description: item.description,
        itemType: item.itemType,
        parentId,
        nowNextLater: item.nowNextLater,
      });
      createdIds[index] = created.id;
    }
    return this.roadmaps.getRoadmap(userId, roadmap.id);
  }

  async applyTemplate(
    userId: string,
    projectId: string,
    input: ApplyRoadmapTemplateInput,
  ): Promise<RoadmapDto> {
    if (input.templateKey) {
      const definition = BUILTIN_ROADMAP_TEMPLATES[input.templateKey];
      return this.applyDefinition(
        userId,
        projectId,
        input.title,
        input.description,
        definition,
        input.templateKey,
      );
    }
    const row = await prisma.roadmapTemplate.findUnique({
      where: { id: input.templateId ?? "" },
    });
    if (!row || row.projectId !== projectId) {
      throw new NotFoundException("Roadmap template not found");
    }
    const parsed = roadmapTemplateDefinitionSchema.safeParse(
      JSON.parse(row.definitionJson) as unknown,
    );
    if (!parsed.success) {
      throw new BadRequestException("Stored template definition is invalid.");
    }
    return this.applyDefinition(
      userId,
      projectId,
      input.title,
      input.description,
      parsed.data,
      `custom:${row.id}`,
    );
  }

  async createCustomTemplate(
    userId: string,
    projectId: string,
    input: CreateRoadmapTemplateInput,
  ): Promise<RoadmapTemplateDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create roadmap templates");
    const row = await prisma.roadmapTemplate.create({
      data: {
        projectId,
        workspaceId: project.workspaceId,
        name: input.name,
        definitionJson: JSON.stringify(input.definition),
        createdById: userId,
      },
    });
    return {
      id: row.id,
      projectId: row.projectId,
      workspaceId: row.workspaceId,
      name: row.name,
      definition: input.definition,
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listCustomTemplates(userId: string, projectId: string): Promise<RoadmapTemplateDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.roadmapTemplate.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    const out: RoadmapTemplateDto[] = [];
    for (const row of rows) {
      const parsed = roadmapTemplateDefinitionSchema.safeParse(
        JSON.parse(row.definitionJson) as unknown,
      );
      if (!parsed.success) continue;
      out.push({
        id: row.id,
        projectId: row.projectId,
        workspaceId: row.workspaceId,
        name: row.name,
        definition: parsed.data,
        createdById: row.createdById,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
    }
    return out;
  }

  async createFromRequirements(
    userId: string,
    projectId: string,
    input: CreateRoadmapFromRequirementsInput,
  ): Promise<RoadmapDto> {
    const all = await this.requirements.listRequirements(userId, projectId, {});
    let candidates = all.filter((r) => r.lifecycle === "APPROVED");
    if (input.requirementIds && input.requirementIds.length > 0) {
      const wanted = new Set(input.requirementIds);
      candidates = candidates.filter((r) => wanted.has(r.id));
    }
    if (candidates.length === 0) {
      throw new BadRequestException(
        "No approved requirements to build the roadmap from. Approve requirements first (or pass explicit approved requirementIds).",
      );
    }
    const groupBy = input.groupBy ?? "SINGLE";
    const roadmap = await this.roadmaps.createRoadmap(userId, projectId, {
      title: input.title,
    });
    const priorityByReq = (p: string): number =>
      p === "MUST" ? 900 : p === "SHOULD" ? 600 : p === "COULD" ? 300 : 100;
    const groups = new Map<string, typeof candidates>();
    for (const req of candidates) {
      const key = groupBy === "REQTYPE" ? req.reqType : "Approved requirements";
      groups.set(key, [...(groups.get(key) ?? []), req]);
    }
    for (const [groupTitle, reqs] of groups) {
      const initiative = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: roadmap.id,
        title: groupTitle,
        itemType: "INITIATIVE",
      });
      for (const req of reqs) {
        const feature = await this.roadmaps.createRoadmapItem(userId, {
          roadmapId: roadmap.id,
          title: req.title,
          description: req.description,
          itemType: "FEATURE",
          parentId: initiative.id,
          priority: priorityByReq(req.priority ?? "SHOULD"),
        });
        await prisma.relationship
          .create({
            data: {
              sourceId: feature.id,
              targetId: req.id,
              type: "IMPLEMENTS",
              explanation: `Roadmap feature created from approved requirement ${req.key}`,
              createdBy: userId,
            },
          })
          .catch(() => undefined);
      }
    }
    return this.roadmaps.getRoadmap(userId, roadmap.id);
  }

  async duplicateRoadmap(
    userId: string,
    roadmapId: string,
    input: DuplicateRoadmapInput,
  ): Promise<RoadmapDto> {
    const source = await this.roadmaps.getRoadmap(userId, roadmapId);
    const sourceItems = await this.roadmaps.listRoadmapItems(userId, roadmapId);
    const copy = await this.roadmaps.createRoadmap(userId, source.projectId, {
      title: input.title ?? `${source.title} (copy)`,
      description: source.description ?? undefined,
      planningHorizon: source.planningHorizon ?? undefined,
      ownerId: source.ownerId,
    });
    const idMap = new Map<string, string>();
    for (const item of sourceItems) {
      const created = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: copy.id,
        title: item.title,
        description: item.description ?? undefined,
        itemType: item.itemType,
        parentId: item.parentId ? (idMap.get(item.parentId) ?? null) : null,
        priority: item.priority ?? undefined,
        startDate: item.startDate ?? undefined,
        endDate: item.endDate ?? undefined,
        estimateValue: item.estimateValue ?? undefined,
        estimateUnit: item.estimateUnit ?? undefined,
        ownerId: item.ownerId,
        nowNextLater: item.nowNextLater ?? undefined,
        targetDate: item.targetDate ?? undefined,
        committedDate: item.committedDate ?? undefined,
        dateConfidence: item.dateConfidence ?? undefined,
      });
      idMap.set(item.id, created.id);
    }
    const oldIds = sourceItems.map((i) => i.id);
    if (oldIds.length > 0) {
      const deps = await prisma.relationship.findMany({
        where: { sourceId: { in: oldIds }, type: "DEPENDS_ON" },
        select: { sourceId: true, targetId: true },
      });
      for (const dep of deps) {
        const from = idMap.get(dep.sourceId);
        const to = idMap.get(dep.targetId);
        if (!from || !to) continue;
        await prisma.relationship
          .create({
            data: {
              sourceId: from,
              targetId: to,
              type: "DEPENDS_ON",
              explanation: "Copied dependency (roadmap duplicate)",
              createdBy: userId,
            },
          })
          .catch(() => undefined);
      }
    }
    return this.roadmaps.getRoadmap(userId, copy.id);
  }

  async importItems(
    userId: string,
    roadmapId: string,
    input: ImportRoadmapItemsInput,
  ): Promise<RoadmapItemDto[]> {
    const existing = await this.roadmaps.listRoadmapItems(userId, roadmapId);
    const byTitle = new Map(existing.map((i) => [i.title, i.id]));
    const created: RoadmapItemDto[] = [];
    for (const item of input.items) {
      let parentId: string | null = null;
      if (item.parentTitle) {
        parentId = byTitle.get(item.parentTitle) ?? null;
        if (!parentId) {
          throw new BadRequestException(
            `Import item "${item.title}" references unknown parent "${item.parentTitle}".`,
          );
        }
      }
      const made = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId,
        title: item.title,
        description: item.description,
        itemType: item.itemType ?? "FEATURE",
        parentId,
        estimateValue: item.estimateValue,
        estimateUnit: item.estimateUnit,
        nowNextLater: item.nowNextLater,
        startDate: item.startDate,
        endDate: item.endDate,
      });
      byTitle.set(item.title, made.id);
      created.push(made);
    }
    return created;
  }

  /** 3.9.5 apply: persist an approved AI preview as a draft roadmap (honesty fields stored on the roadmap payload). */
  async applyPreview(
    userId: string,
    projectId: string,
    input: ApplyRoadmapPreviewInput,
  ): Promise<RoadmapDto> {
    const preview = input.preview;
    const roadmap = await this.roadmaps.createRoadmap(userId, projectId, {
      title: preview.title,
      assumptions: preview.assumptions,
      risks: preview.risks,
      missingInputs: preview.missingInputs,
      hypothetical: preview.hypothetical,
    });
    const allRequirements = await this.requirements.listRequirements(userId, projectId, {});
    const idByKey = new Map(allRequirements.map((r) => [r.key, r.id]));
    const idByTitle = new Map<string, string>();
    for (const item of preview.items) {
      const parentId = item.parentTitle ? (idByTitle.get(item.parentTitle) ?? null) : null;
      const created = await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: roadmap.id,
        title: item.title,
        description: item.description,
        itemType: item.itemType,
        parentId,
        estimateValue: item.estimateValue ?? undefined,
        estimateUnit: item.estimateUnit ?? undefined,
        nowNextLater: item.nowNextLater ?? undefined,
      });
      idByTitle.set(item.title, created.id);
      for (const key of item.requirementKeys ?? []) {
        const reqId = idByKey.get(key);
        if (!reqId) continue;
        await prisma.relationship
          .create({
            data: {
              sourceId: created.id,
              targetId: reqId,
              type: "IMPLEMENTS",
              explanation: `AI-generated feature linked to requirement ${key}`,
              createdBy: userId,
            },
          })
          .catch(() => undefined);
      }
    }
    for (const milestone of preview.milestones) {
      // Honesty rule (§9): speculative (hypothetical) previews never persist dates.
      await this.roadmaps.createRoadmapItem(userId, {
        roadmapId: roadmap.id,
        title: milestone.title,
        itemType: "MILESTONE",
        targetDate:
          preview.scheduled && !preview.hypothetical
            ? (milestone.targetDate ?? undefined)
            : undefined,
      });
    }
    return this.roadmaps.getRoadmap(userId, roadmap.id);
  }
}
